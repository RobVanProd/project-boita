// Preload with --import on the Windows native workstation. Only this Playwright
// launch is owned by the watcher. A failed readback or low headroom closes it.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {writeFileSync} from 'node:fs';

const output=process.env.BIOTA_COMMIT_RECEIPT;
const recordSamples=process.env.BIOTA_HOLDOUT_STARTUP_TRACE==='1';
if(!output || process.platform!=='win32')throw Error('Set BIOTA_COMMIT_RECEIPT to a writable file on Windows');
const original=chromium.launch;
chromium.launch=async function(...args){
  const monitor=spawn('typeperf.exe',['\\Memory\\Commit Limit','\\Memory\\Committed Bytes','-si','1'],
    {windowsHide:true,stdio:['ignore','pipe','pipe']});
  const lines=createInterface({input:monitor.stdout});
  const receipt={start:new Date().toISOString(),samples:0,thresholdBytes:2**30,minimumFree:null,aborted:false};
  if(recordSamples)receipt.timeline=[];
  let browser,resolveFirst,rejectFirst,lastSample=Date.now(),finished=false;
  const first=new Promise((resolve,reject)=>{resolveFirst=resolve;rejectFirst=reject;});
  const abort=reason=>{
    if(receipt.aborted || finished)return;
    receipt.aborted=true;receipt.reason=reason;
    console.error(reason);rejectFirst(Error(reason));
    if(browser)void browser.close().catch(()=>{});
  };
  const watchdog=setInterval(()=>{
    if(Date.now()-lastSample>6000)abort('Windows commit counter stopped reporting');
  },1000);
  monitor.once('error',error=>abort(error.message));
  monitor.once('exit',()=>abort('Windows commit counter exited unexpectedly'));
  monitor.stderr.on('data',chunk=>process.stderr.write(chunk));
  lines.on('line',text=>{
    const row=/^"[^"]+","([\d.]+)","([\d.]+)"$/.exec(text.trim());
    if(!row)return;
    const limit=Number(row[1]), committed=Number(row[2]), free=limit-committed;
    if(!Number.isSafeInteger(limit)||!Number.isSafeInteger(committed)||committed<0||free<0){abort('Invalid Windows commit sample');return;}
    lastSample=Date.now();
    receipt.timeline?.push({observedAtMs:lastSample,limitBytes:limit,committedBytes:committed});
    if(!receipt.samples){
      receipt.initialFree=free;
      console.log('System commit headroom before launch',(free/2**30).toFixed(2),'GiB');
    }
    receipt.samples++;
    receipt.minimumFree=receipt.minimumFree===null?free:Math.min(receipt.minimumFree,free);
    if(free<receipt.thresholdBytes){abort('Below 1 GiB; closing this capture browser');return;}
    resolveFirst();
  });
  const finish=()=>{
    if(finished)return;
    finished=true;clearInterval(watchdog);
    monitor.kill();lines.close();
    receipt.end=new Date().toISOString();writeFileSync(output,JSON.stringify(receipt,null,2)+'\n');
  };
  try {
    await first;
    browser=await original.apply(this,args);
    browser.once('disconnected',finish);
    if(receipt.aborted){await browser.close();throw Error(receipt.reason);}
    return browser;
  } catch(error) {finish();throw error;}
};
