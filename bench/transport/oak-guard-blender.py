from ctypes import Structure, byref, sizeof, WinDLL, c_size_t, c_ulong, c_void_p
import argparse, json, subprocess, time, sys
from pathlib import Path

GIB = 1024 ** 3
class Performance(Structure):
    _fields_ = [('cb', c_ulong), *[(name, c_size_t) for name in (
        'CommitTotal', 'CommitLimit', 'CommitPeak', 'PhysicalTotal', 'PhysicalAvailable',
        'SystemCache', 'KernelTotal', 'KernelPaged', 'KernelNonpaged', 'PageSize')],
        ('HandleCount', c_ulong), ('ProcessCount', c_ulong), ('ThreadCount', c_ulong)]

class ProcessMemory(Structure):
    _fields_ = [('cb',c_ulong),('pageFaultCount',c_ulong),*[(k,c_size_t) for k in (
        'peakWorkingSet','workingSet','peakPagedPool','pagedPool','peakNonpagedPool',
        'nonpagedPool','pagefile','peakPagefile','private')]]

def private_bytes(handle):
    m=ProcessMemory();m.cb=sizeof(m)
    if not WinDLL('psapi',use_last_error=True).GetProcessMemoryInfo(c_void_p(handle),byref(m),m.cb):
        raise OSError('GetProcessMemoryInfo failed')
    return m.private

def available():
    info = Performance(); info.cb = sizeof(info)
    if not WinDLL('psapi', use_last_error=True).GetPerformanceInfo(byref(info), info.cb):
        raise OSError('GetPerformanceInfo failed')
    return ((info.CommitLimit - info.CommitTotal) * info.PageSize, info.PhysicalAvailable * info.PageSize)

ap = argparse.ArgumentParser()
ap.add_argument('--receipt', type=Path, required=True)
ap.add_argument('--probe', action='store_true')
ap.add_argument('command', nargs=argparse.REMAINDER)
args=ap.parse_args()
command=args.command[1:] if args.command[:1]==['--'] else args.command
if not args.probe and (not command or Path(command[0]).name.lower()!='blender.exe'):
    ap.error('Pass blender.exe as the direct child, or use --probe')
args.receipt.parent.mkdir(parents=True, exist_ok=True)
if args.receipt.exists(): ap.error('Choose a new receipt to preserve the prior run')
start=available()
result={'utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()), 'command':command,
        'admissionGiB':9,'abortGiB':1,'intervalMs':300,'initial':dict(zip(['commit','physical'],start)),
        'admitted':min(start)>=9*GIB,'probe':args.probe}
def save():
    tmp=args.receipt.with_suffix('.tmp')
    tmp.write_text(json.dumps(result,indent=2)+'\n');tmp.replace(args.receipt)
save()
if args.probe:
    result['probePrivateBytes']=private_bytes(-1)
    save()
if args.probe or not result['admitted']:
    print(json.dumps(result));sys.exit(0 if args.probe else 3)
with args.receipt.with_suffix('.log').open('xb') as log:
    proc=subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW)
    result['pid']=proc.pid;  minima=list(start); peak=0
    result['status']='running';save();tic=time.monotonic()
    try:
        while proc.poll() is None:
            sample=available();minima=[min(a,b) for a,b in zip(minima,sample)]
            peak=max(peak,private_bytes(int(proc._handle)))
            if min(sample)<GIB:
                result['status']='headroom abort';proc.terminate();break
            time.sleep(.3)
    finally:
        if proc.poll() is None:proc.terminate()
        result['exit']=proc.wait()
        result.update(seconds=round(time.monotonic()-tic,3),minCommit=minima[0],minPhysical=minima[1],peakPrivate=peak)
        if result['status']=='running':result['status']='finished'
        save()
sys.exit(4 if result['status']=='headroom abort' else result['exit'])
