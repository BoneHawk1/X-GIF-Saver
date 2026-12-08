/*
 * Fetches GIF videos from X's media host on behalf of the content script.
 * Extension contexts are allowed to read video.twimg.com through the
 * extension's host permission, so this works regardless of the page's CORS rules.
 */
const api = globalThis.chrome ?? globalThis.browser;

const MAX_BYTES = 100 * 1024 * 1024;

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function isAllowedUrl(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.hostname === 'video.twimg.com';
  } catch {
    return false;
  }
}

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== 'xgs-fetch') return false;
  if (!isAllowedUrl(message.url)) {
    sendResponse({ ok: false, error: 'Blocked URL' });
    return false;
  }
  (async () => {
    try {
      const res = await fetch(message.url, { credentials: 'omit' });
      if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
      const buffer = await res.arrayBuffer();
      if (buffer.byteLength > MAX_BYTES) throw new Error('File is too large');
      sendResponse({
        ok: true,
        mime: res.headers.get('content-type') || 'video/mp4',
        data: toBase64(buffer),
      });
    } catch (err) {
      sendResponse({ ok: false, error: String((err && err.message) || err) });
    }
  })();
  return true; // keep the channel open for the async response
});
