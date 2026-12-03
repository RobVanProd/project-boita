import { appendFileSync, writeFileSync } from 'node:fs';

/** Retain loading progress if the guarded browser closes before the app is ready. */
export async function traceHoldoutStartup(page, file) {
  writeFileSync(file, '');
  await page.exposeFunction('__biotaRecordLoadingState', state => {
    appendFileSync(file, JSON.stringify({ ...state, receivedAtMs: Date.now() }) + '\n');
  });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    let previous = '';
    const observe = () => {
      const loading = document.querySelector('#loading');
      const status = document.querySelector('#loading-status');
      if (!loading || !status) return;
      const failed = document.querySelector('#unsupported')?.hidden === false;
      const phase = failed ? 'failed' : loading.hidden ? 'ready' : 'loading';
      const label = status.textContent.trim();
      const percent = document.querySelector('#loading-progress')?.style.width ?? '';
      const key = JSON.stringify([phase, label, percent]);
      if (key === previous) return;
      previous = key;
      if (phase !== 'loading') observer.disconnect();
      void window.__biotaRecordLoadingState({phase,label,percent,observedAtMs:performance.timeOrigin+performance.now()});
    };
    const observer = new MutationObserver(observe);
    observer.observe(document, {childList:true, subtree:true, attributes:true, attributeFilter:['hidden','style']});
    observe();
  });
}
