(() => {
  'use strict';
  const evidenceRoot = '/evidence/recovery/';
  const captures = {
    before: {file: 'before-frame65.png', title: 'Before · 65 frames', tab: 'tab-before', alt: 'BIOTA road view with the shadow fix but incorrect instance motion after 65 rendered frames.', caption: 'The checkpoint with the recovered shadow fix but incorrect instance motion, after 65 frames at fixed scene time. This is the baseline for the equal-frame comparison.'},
    fixed16: {file: 'after-frame16.png', title: 'Corrected · 16 frames', tab: 'tab-fixed16', alt: 'BIOTA road view with the instance motion fix after 16 rendered frames.', caption: 'The instance motion fix after 16 frames. Compare with Corrected 65 to inspect settling. Comparing this with Before 65 also changes frame count, so it does not isolate the fix.'},
    fixed65: {file: 'after-frame65.png', title: 'Corrected · 65 frames', tab: 'tab-fixed65', alt: 'BIOTA road view with the instance motion fix after 65 rendered frames.', caption: 'The instance motion fix after 65 frames. Compare with Before 65 to isolate this change: both captures share the shadow fix, camera, scene time and frame count.'},
  };
  const byId = id => document.getElementById(id);
  const image = byId('capture-image'), baseline = byId('baseline-image'), viewer = byId('viewer');
  const tabs = Array.from(document.querySelectorAll('[data-capture]'));
  let active = 'fixed65', compare = false, loadVersion = 0, dragging = false;
  let baselineReady = false, currentReady = false;

  function message(title, detail, show = true) {
    byId('image-message-title').textContent = title;
    byId('image-message-detail').textContent = detail;
    byId('image-message').hidden = !show;
  }
  function syncComparison() {
    const enabled = compare && active !== 'before' && currentReady && baselineReady;
    for (const id of ['comparison-layer', 'comparison-divider', 'image-labels', 'comparison-tools']) byId(id).hidden = !enabled;
    byId('compare-toggle').setAttribute('aria-pressed', String(enabled));
    byId('compare-toggle').disabled = active === 'before' || !currentReady || !baselineReady;
    byId('comparison-right-label').textContent = captures[active].title;
    byId('viewer-hint').textContent = enabled
      ? 'Before 65 is on the left; the selected corrected capture is on the right. Drag the divider, or use the slider and its arrow keys. Open the full image for fine detail.'
      : 'Switch between captures to compare the same camera and scene time. Open the full image to inspect fine leaves and shadow edges.';
  }
  async function selectCapture(key, announce = true) {
    if (!Object.hasOwn(captures, key)) return;
    const version = ++loadVersion, capture = captures[key];
    active = key; currentReady = false;
    if (key === 'before') compare = false;
    tabs.forEach(tab => {
      const selected = tab.dataset.capture === key;
      tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
    });
    byId('capture-panel').setAttribute('aria-labelledby', capture.tab);
    byId('capture-title').textContent = capture.title;
    byId('capture-caption').textContent = capture.caption;
    byId('full-image-link').href = evidenceRoot + capture.file;
    byId('full-image-link').hidden = true;
    image.alt = capture.alt; image.src = evidenceRoot + capture.file;
    message('Loading the capture…', 'The original image will appear here at its native aspect ratio.');
    syncComparison();
    try {
      await image.decode();
      if (version !== loadVersion) return;
      currentReady = true;
      message('', '', false); byId('full-image-link').hidden = false;
      byId('capture-resolution').textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} native output`;
      if (announce) byId('capture-announcement').textContent = `${capture.title} loaded.`;
    } catch {
      if (version !== loadVersion) return;
      message('This capture is not available yet.', 'Choose another capture, or return when the evidence bundle is ready.');
      if (announce) byId('capture-announcement').textContent = `${capture.title} is not available yet.`;
    }
    syncComparison();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectCapture(tab.dataset.capture));
    tab.addEventListener('keydown', event => {
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault(); tabs[next].focus(); selectCapture(tabs[next].dataset.capture);
    });
  });
  byId('compare-toggle').addEventListener('click', () => { compare = !compare; syncComparison(); });
  function setSplit(value) {
    const split = Math.max(0, Math.min(100, Math.round(value)));
    viewer.style.setProperty('--split', `${split}%`);
    byId('comparison-position').value = String(split);
    byId('comparison-position').setAttribute('aria-valuetext', `${split} percent before, ${100 - split} percent corrected`);
    byId('comparison-output').textContent = `${split} / ${100 - split}`;
  }
  byId('comparison-position').addEventListener('input', event => setSplit(Number(event.target.value)));
  function pointerSplit(event) {
    const rect = viewer.getBoundingClientRect(); setSplit((event.clientX - rect.left) / rect.width * 100);
  }
  viewer.addEventListener('pointerdown', event => {
    if (!compare || !baselineReady || !currentReady || event.button !== 0) return;
    dragging = true; viewer.setPointerCapture(event.pointerId); pointerSplit(event);
  });
  viewer.addEventListener('pointermove', event => { if (dragging) pointerSplit(event); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) viewer.addEventListener(type, () => { dragging = false; });
  baseline.decode().then(() => { baselineReady = true; syncComparison(); }).catch(() => { baselineReady = false; syncComparison(); });
  selectCapture(active, false);

  function addRecord(label, value, code = false) {
    if (value === undefined || value === null || value === '') return;
    const entry = document.createElement('div'), term = document.createElement('dt'), definition = document.createElement('dd');
    term.textContent = label;
    if (code) { const text = document.createElement('code'); text.textContent = String(value); definition.append(text); }
    else definition.textContent = String(value);
    entry.append(term, definition); byId('record-grid').append(entry); byId('record-grid').hidden = false;
  }
  function numberText(value) { return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString(undefined, {maximumFractionDigits: 4}) : 'Not reported'; }
  async function loadReport() {
    try {
      const response = await fetch(evidenceRoot + 'report.json', {cache: 'no-cache'});
      if (!response.ok) throw new Error('Record unavailable');
      const report = await response.json();
      if (!report || typeof report !== 'object' || Array.isArray(report)) throw new Error('Invalid record');
      byId('report-status').textContent = 'Capture record loaded. Review the recorded source and settings below; the evidence remains a native software diagnostic.';
      byId('report-download').hidden = false;
      byId('raw-report').hidden = false; byId('report-json').textContent = JSON.stringify(report, null, 2);
      addRecord('Evidence class', report.evidenceClass);
      addRecord('Capture status', report.status);
      addRecord('Baseline published source', report.baselineCommit, true);
      addRecord('Corrected source', report.fixedCommit, true);
      if (report.baselineCapturedCommit && report.baselineCapturedCommit !== report.baselineCommit) addRecord('Baseline captured source', report.baselineCapturedCommit, true);
      if (typeof report.trackedSourceAuditPassed === 'boolean') addRecord('Captured source audit', report.trackedSourceAuditPassed ? 'Recorded inputs match their commits' : 'Requires review');
      if (typeof report.cleanSourceCommitEvidence === 'boolean') addRecord('Both checkouts clean', report.cleanSourceCommitEvidence ? 'Yes' : 'No; original flags retained below');
      if (typeof report.baselineCleanSourceCommitEvidence === 'boolean') addRecord('Baseline checkout', report.baselineCleanSourceCommitEvidence ? 'Recorded as clean' : 'Recorded as dirty; see source audit');
      if (typeof report.fixedCleanSourceCommitEvidence === 'boolean') addRecord('Corrected checkout', report.fixedCleanSourceCommitEvidence ? 'Recorded as clean; hashes unchanged' : 'Clean source not established');
      const capture = report.capture;
      if (capture && typeof capture === 'object') {
        if (Number.isFinite(capture.width) && Number.isFinite(capture.height)) addRecord('Output resolution', `${capture.width} × ${capture.height}`);
        addRecord('Camera preset', capture.preset); addRecord('Weather', capture.weather);
        if (Number.isFinite(capture.time)) addRecord('Scene time', `${capture.time} s`);
      }
      if (Array.isArray(report.comparisons)) for (const comparison of report.comparisons) {
        if (!comparison || !Array.isArray(comparison.regions)) continue;
        for (const region of comparison.regions) {
          if (!region || typeof region !== 'object') continue;
          const row = document.createElement('tr');
          for (const value of [`${comparison.label ?? 'Comparison'} / ${region.name ?? 'Region'}`, numberText(region.meanAbsoluteDifference), numberText(region.p95AbsoluteDifference)]) {
            const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
          }
          byId('measurement-rows').append(row); byId('measurement-section').hidden = false;
        }
      }
    } catch {
      byId('report-status').textContent = 'The machine-readable capture record is not available yet. The viewer remains usable; no source or measurement values have been assumed.';
    }
  }
  loadReport();
})();
