const query = new URLSearchParams(location.search);
const lighting = query.get('oakLight') || 'back';
const url = new URL(location.href);
const setup = Object.assign(
  { transportFixture: '1', quality: 'high', hideUI: '1', freeze: '1', time: '42', preset: 'V2' },
  { weather: lighting === 'overcast' ? 'overcast' : 'noon' },
);
for (const [key, value] of Object.entries(setup)) url.searchParams.set(key, value);
if (url.href !== location.href) location.replace(url.href);
else
  open().catch((error) => {
    const p = document.createElement('p');
    p.textContent = error.message;
    document.body.append(p);
    console.error(error);
  });
async function open() {
  while (!window.__BIOTA__?.ready) {
    if (document.querySelector('#unsupported')?.hidden === false) return;
    await new Promise((r) => setTimeout(r, 80));
  }
  window.__BIOTA_TRANSPORT__.stopLoop();
  const study = await window.__OAK_OPEN__(),
    api = window.__BIOTA_TRANSPORT__;
  document.getElementById('show-ui').hidden = true;
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Oak diagnostics');
  nav.style.cssText =
    'position:fixed;top:1rem;left:1rem;display:flex;flex-wrap:wrap;gap:.7rem;align-items:center;padding:.65rem .9rem;border-radius:.5rem;background:#17251fe8;color:white;max-width:calc(100% - 2rem);font:14px system-ui;z-index:100';
  function select(name, options, key, initial, callback) {
    const field = document.createElement('select');
    field.setAttribute('aria-label', name);
    for (const [value, label] of Object.entries(options)) field.add(new Option(label, value));
    field.value = Object.hasOwn(options, query.get(key)) ? query.get(key) : initial;
    const apply = (value) => {
      const u = new URL(location.href);
      u.searchParams.set(key, value);
      history.replaceState(null, '', u);
      callback(value);
    };
    field.onchange = () => apply(field.value);
    nav.append(field);
    return field;
  }
  select(
    'Lighting',
    { back: 'Backlit noon', front: 'Front-lit noon', overcast: 'Overcast' },
    'oakLight',
    'back',
    () => location.reload(),
  );
  const camera = select(
    'Camera',
    { close: 'Trunk close-up', mid: 'Scaffold limbs', crown: 'Whole crown' },
    'oakView',
    'mid',
    (v) => {
      study.setCamera(lighting, v);
      api.pipeline.resetHistory();
    },
  );
  const bark = select(
    'Bark material',
    { authored: 'Authored bark', stock: 'Stock PBR bark', neutral: 'Neutral 18% bark' },
    'oakMode',
    'authored',
    (v) => study.materials(v),
  );
  const ao = select(
    'Screen ambient occlusion',
    { on: 'Screen AO on', off: 'Screen AO off' },
    'oakAO',
    'on',
    (v) => study.setAO(v === 'on'),
  );
  const buffer = select(
    'Render buffer',
    {
      image: 'Image',
      albedo: 'Albedo',
      normals: 'Normals',
      roughness: 'Roughness',
      direct: 'Direct',
      indirect: 'Indirect',
      visibility: 'Sky visibility',
    },
    'oakBuffer',
    'image',
    (v) => {
      api.pipeline.transportView = v === 'image' ? null : v;
      api.pipeline.resetHistory();
    },
  );
  document.body.append(nav);
  study.setCamera(lighting, camera.value);
  study.materials(bark.value);
  study.setAO(ao.value === 'on');
  api.pipeline.transportView = buffer.value === 'image' ? null : buffer.value;
  function draw() {
    api.pipeline.render();
    requestAnimationFrame(draw);
  }
  draw();
}
