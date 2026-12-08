const api = globalThis.chrome ?? globalThis.browser;
const DEFAULTS = { gifWidth: 480, fps: 15, showMp4: true };
const ORIGINS = [
  'https://x.com/*',
  'https://twitter.com/*',
  'https://mobile.x.com/*',
  'https://mobile.twitter.com/*',
  'https://video.twimg.com/*',
];

const form = document.getElementById('settings');
const status = document.getElementById('status');

api.storage.sync.get(DEFAULTS, (values) => {
  const v = { ...DEFAULTS, ...(values || {}) };
  form.gifWidth.value = String(v.gifWidth);
  form.fps.value = String(v.fps);
  form.showMp4.checked = Boolean(v.showMp4);
});

let statusTimer;
form.addEventListener('change', () => {
  api.storage.sync.set({
    gifWidth: Number(form.gifWidth.value),
    fps: Number(form.fps.value),
    showMp4: form.showMp4.checked,
  }, () => {
    status.textContent = 'Saved';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { status.textContent = ''; }, 1200);
  });
});

// Firefox (and Safari) may ask the user to grant site access separately.
const perm = document.getElementById('perm');
function checkPermissions() {
  if (!api.permissions || !api.permissions.contains) return;
  api.permissions.contains({ origins: ORIGINS }, (granted) => {
    perm.hidden = Boolean(granted);
  });
}
document.getElementById('grant').addEventListener('click', () => {
  api.permissions.request({ origins: ORIGINS }, () => checkPermissions());
});
checkPermissions();
