/*
 * Adds "GIF" and "MP4" save buttons to GIFs on X / Twitter.
 *
 * X serves GIFs as short looping MP4s from video.twimg.com/tweet_video/<id>.mp4
 * (poster: pbs.twimg.com/tweet_video_thumb/<id>.jpg). Normal videos use other
 * paths, so only GIFs get the buttons.
 */
(() => {
  'use strict';

  const api = globalThis.chrome ?? globalThis.browser;
  const GIF_RE = /\/tweet_video(?:_thumb)?\/([A-Za-z0-9_-]+)/;
  const DEFAULTS = { gifWidth: 480, fps: 15, showMp4: true };
  const MAX_FRAMES = 1500;

  // ------------------------------------------------------------ settings

  let settings = { ...DEFAULTS };
  try {
    api.storage.sync.get(DEFAULTS, (v) => {
      if (!api.runtime.lastError && v) settings = { ...DEFAULTS, ...v };
      scan();
    });
    api.storage.onChanged.addListener((changes) => {
      for (const [key, { newValue }] of Object.entries(changes)) {
        if (key in DEFAULTS) settings[key] = newValue;
      }
      for (const bar of document.querySelectorAll('.xgs-bar')) {
        bar.querySelector('.xgs-mp4').hidden = !settings.showMp4;
      }
    });
  } catch {
    /* storage unavailable: defaults are fine */
  }

  // ------------------------------------------------------------ helpers

  function mediaIdFor(video) {
    const candidates = [video.currentSrc, video.getAttribute('src'), video.getAttribute('poster')];
    for (const source of video.querySelectorAll('source')) candidates.push(source.getAttribute('src'));
    for (const s of candidates) {
      if (!s) continue;
      const m = GIF_RE.exec(s);
      if (m) return m[1];
    }
    return null;
  }

  function mp4UrlFor(video, id) {
    const direct = [video.currentSrc, video.getAttribute('src')]
      .find((s) => s && /^https:\/\/video\.twimg\.com\/tweet_video\/[^?#]+\.mp4/.test(s));
    return direct || `https://video.twimg.com/tweet_video/${id}.mp4`;
  }

  function hostFor(video) {
    return video.closest('[data-testid="videoPlayer"]') || video.parentElement;
  }

  function filenameBase(video, id) {
    const parse = (path) => /^\/([^/]+)\/status\/(\d+)/.exec(path);
    const article = video.closest('article');
    let m = null;
    if (article) {
      const time = article.querySelector('a[href*="/status/"] time');
      const link = time && time.closest('a');
      if (link) m = parse(new URL(link.getAttribute('href'), location.href).pathname);
    } else {
      m = parse(location.pathname);
    }
    const base = m ? `${m[1]}-${m[2]}` : `x-gif-${id}`;
    return base.replace(/[^\w.-]+/g, '_');
  }

  function sendMessage(message) {
    return new Promise((resolve, reject) => {
      try {
        api.runtime.sendMessage(message, (response) => {
          const err = api.runtime.lastError;
          if (err) reject(new Error(err.message));
          else resolve(response);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  function base64ToBlob(data, type) {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type });
  }

  async function fetchMp4(url) {
    let firstError;
    try {
      const res = await sendMessage({ type: 'xgs-fetch', url });
      if (res && res.ok) return base64ToBlob(res.data, 'video/mp4');
      firstError = new Error((res && res.error) || 'No response from extension');
    } catch (err) {
      firstError = err;
    }
    // Fallback: try fetching directly from the page context.
    try {
      const res = await fetch(url, { credentials: 'omit' });
      if (res.ok) return await res.blob();
    } catch {
      /* ignore, report the first error */
    }
    throw firstError;
  }

  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    (document.body || document.documentElement).appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function waitFor(target, okEvent, timeoutMs) {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        target.removeEventListener(okEvent, onOk);
        target.removeEventListener('error', onErr);
      };
      const onOk = () => { cleanup(); resolve(); };
      const onErr = () => { cleanup(); reject(new Error('This video could not be decoded')); };
      const timer = setTimeout(() => { cleanup(); reject(new Error('Timed out reading video')); }, timeoutMs);
      target.addEventListener(okEvent, onOk);
      target.addEventListener('error', onErr);
    });
  }

  async function seek(video, time) {
    const done = waitFor(video, 'seeked', 5000);
    video.currentTime = time;
    await done;
  }

  // ------------------------------------------------------ MP4 -> GIF

  async function mp4ToGif(blob, opts, onProgress) {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('aria-hidden', 'true');
    video.className = 'xgs-hidden-video';
    document.documentElement.appendChild(video);
    try {
      const loaded = waitFor(video, 'loadeddata', 20000);
      video.src = url;
      await loaded;

      const duration = video.duration;
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('Unknown video length');
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw || !vh) throw new Error('Video has no picture');

      const maxWidth = Number(opts.gifWidth) || 0;
      const scale = maxWidth > 0 ? Math.min(1, maxWidth / vw) : 1;
      const width = Math.max(1, Math.round(vw * scale));
      const height = Math.max(1, Math.round(vh * scale));

      let fps = Math.min(30, Math.max(1, Number(opts.fps) || DEFAULTS.fps));
      let frameCount = Math.max(1, Math.round(duration * fps));
      if (frameCount > MAX_FRAMES) {
        frameCount = MAX_FRAMES;
        fps = frameCount / duration;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const encoder = new globalThis.XGifEncoder(width, height);

      for (let i = 0; i < frameCount; i++) {
        const t = Math.min((i + 0.5) / fps, Math.max(0, duration - 0.001));
        await seek(video, t);
        ctx.drawImage(video, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);
        const delay = Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps);
        encoder.addFrame(data, delay);
        onProgress((i + 1) / frameCount);
      }
      return encoder.finish();
    } finally {
      video.removeAttribute('src');
      video.load();
      video.remove();
      URL.revokeObjectURL(url);
    }
  }

  // ------------------------------------------------------------ UI

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function downloadIcon() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M12 3v11m0 0l-4.5-4.5M12 14l4.5-4.5M4.5 16.5V20h15v-3.5');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.4');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function setLabel(button, text, withIcon) {
    button.textContent = '';
    if (withIcon) button.appendChild(downloadIcon());
    button.appendChild(document.createTextNode(text));
  }

  function flash(button, cls, text, title, restore) {
    button.classList.add(cls);
    setLabel(button, text, false);
    if (title) button.title = title;
    setTimeout(() => {
      button.classList.remove(cls);
      restore();
    }, cls === 'xgs-error' ? 5000 : 2000);
  }

  function makeButton(cls, title) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `xgs-btn ${cls}`;
    b.title = title;
    b.setAttribute('aria-label', title);
    return b;
  }

  function createBar(host) {
    const bar = document.createElement('div');
    bar.className = 'xgs-bar';

    const gifBtn = makeButton('xgs-gif', 'Save as GIF');
    const mp4Btn = makeButton('xgs-mp4', 'Save original MP4');
    const resetGif = () => { setLabel(gifBtn, 'GIF', true); gifBtn.title = 'Save as GIF'; };
    const resetMp4 = () => { setLabel(mp4Btn, 'MP4', false); mp4Btn.title = 'Save original MP4'; };
    resetGif();
    resetMp4();
    mp4Btn.hidden = !settings.showMp4;
    bar.append(gifBtn, mp4Btn);

    // Keep X from treating our clicks as clicks on the tweet / video.
    for (const type of ['click', 'auxclick', 'dblclick', 'mousedown', 'mouseup', 'pointerdown',
      'pointerup', 'touchstart', 'touchend', 'keydown', 'keyup']) {
      bar.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type === 'click' || type === 'dblclick' || type === 'auxclick') e.preventDefault();
      }, { passive: type.startsWith('touch') });
    }

    const current = () => {
      const video = host.querySelector('video');
      const id = video && mediaIdFor(video);
      if (!id) throw new Error('GIF not found');
      return { video, id };
    };

    const run = async (button, reset, task) => {
      if (bar.dataset.busy) return;
      bar.dataset.busy = '1';
      gifBtn.disabled = mp4Btn.disabled = true;
      try {
        await task();
        flash(button, 'xgs-done', 'Saved', null, reset);
      } catch (err) {
        console.warn('[GIF Saver for X]', err);
        flash(button, 'xgs-error', 'Failed', String((err && err.message) || err), reset);
      } finally {
        delete bar.dataset.busy;
        gifBtn.disabled = mp4Btn.disabled = false;
      }
    };

    gifBtn.addEventListener('click', () => run(gifBtn, resetGif, async () => {
      const { video, id } = current();
      const name = filenameBase(video, id);
      setLabel(gifBtn, 'Loading…', false);
      const mp4 = await fetchMp4(mp4UrlFor(video, id));
      setLabel(gifBtn, '0%', false);
      const gif = await mp4ToGif(mp4, settings, (p) => setLabel(gifBtn, `${Math.round(p * 100)}%`, false));
      saveBlob(gif, `${name}.gif`);
    }));

    mp4Btn.addEventListener('click', () => run(mp4Btn, resetMp4, async () => {
      const { video, id } = current();
      setLabel(mp4Btn, 'Loading…', false);
      const mp4 = await fetchMp4(mp4UrlFor(video, id));
      saveBlob(mp4, `${filenameBase(video, id)}.mp4`);
    }));

    return bar;
  }

  // ------------------------------------------------------------ scanning

  function scan() {
    for (const video of document.querySelectorAll('video')) {
      const host = hostFor(video);
      if (!host) continue;
      const existing = host.querySelector(':scope > .xgs-bar');
      const id = mediaIdFor(video);
      if (!id) {
        // X reuses elements while scrolling; drop the bar if this is no longer a GIF.
        if (existing) existing.remove();
        continue;
      }
      if (existing) continue;
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.classList.add('xgs-host');
      host.appendChild(createBar(host));
    }
  }

  let scheduled = false;
  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      scan();
    }, 200);
  }

  new MutationObserver(scheduleScan).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'poster'],
  });
  scan();
})();
