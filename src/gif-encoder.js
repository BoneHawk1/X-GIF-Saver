/*
 * Small animated-GIF (GIF89a) encoder.
 *
 * - Each frame gets its own 256-colour palette (median cut over a 15-bit histogram).
 * - Pixels that did not visibly change since the previous frame are written as
 *   transparent, which keeps files much smaller for typical reaction GIFs.
 * - Standard variable-width LZW compression.
 *
 * Usage:
 *   const enc = new XGifEncoder(width, height);
 *   enc.addFrame(rgbaPixels, delayInCentiseconds);   // repeat
 *   const blob = enc.finish();                        // image/gif Blob
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- output

  class ByteWriter {
    constructor() {
      this.chunks = [];
      this.buf = new Uint8Array(1 << 16);
      this.pos = 0;
    }
    byte(b) {
      if (this.pos === this.buf.length) this.flush();
      this.buf[this.pos++] = b;
    }
    u16(v) {
      this.byte(v & 0xff);
      this.byte((v >> 8) & 0xff);
    }
    bytes(arr, len) {
      for (let i = 0; i < len; i++) this.byte(arr[i]);
    }
    ascii(s) {
      for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i));
    }
    flush() {
      if (this.pos > 0) this.chunks.push(this.buf.slice(0, this.pos));
      this.pos = 0;
    }
  }

  // ------------------------------------------------------------ quantizing

  const BINS = 1 << 15; // 5 bits per channel

  class Quantizer {
    constructor(pixelCount) {
      this.count = new Uint32Array(BINS);
      this.sumR = new Float64Array(BINS);
      this.sumG = new Float64Array(BINS);
      this.sumB = new Float64Array(BINS);
      this.lut = new Uint8Array(BINS);
      this.keys = new Uint16Array(pixelCount);
    }

    /**
     * Builds a palette of at most maxColors for the pixels where mask[i] is 1
     * (all pixels when mask is null) and returns { palette, size }.
     * After this call, this.keys[i] holds each included pixel's histogram bin
     * and this.lut maps bins to palette indices.
     */
    build(rgba, mask, maxColors) {
      const { count, sumR, sumG, sumB, keys } = this;
      count.fill(0);
      sumR.fill(0);
      sumG.fill(0);
      sumB.fill(0);

      const n = keys.length;
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        if (mask !== null && mask[i] === 0) continue;
        const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
        const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        keys[i] = k;
        count[k]++;
        sumR[k] += r;
        sumG[k] += g;
        sumB[k] += b;
      }

      let used = 0;
      for (let k = 0; k < BINS; k++) if (count[k] !== 0) used++;
      const bins = new Uint16Array(used);
      for (let k = 0, j = 0; k < BINS; k++) if (count[k] !== 0) bins[j++] = k;

      // Boxes are [lo, hi) ranges of `bins`.
      let boxes;
      if (used <= maxColors) {
        boxes = [];
        for (let i = 0; i < used; i++) boxes.push(this._box(bins, i, i + 1));
      } else {
        boxes = [this._box(bins, 0, used)];
        while (boxes.length < maxColors) {
          let best = -1, bestScore = 0;
          for (let i = 0; i < boxes.length; i++) {
            const bx = boxes[i];
            if (bx.hi - bx.lo < 2) continue;
            const score = bx.pixels * bx.range;
            if (score > bestScore) { bestScore = score; best = i; }
          }
          if (best < 0) break;
          const [a, b] = this._split(bins, boxes[best]);
          boxes[best] = a;
          boxes.push(b);
        }
      }

      const size = boxes.length;
      const palette = new Uint8Array(size * 3);
      for (let j = 0; j < size; j++) {
        const { lo, hi } = boxes[j];
        let c = 0, r = 0, g = 0, b = 0;
        for (let i = lo; i < hi; i++) {
          const k = bins[i];
          c += count[k]; r += sumR[k]; g += sumG[k]; b += sumB[k];
          this.lut[k] = j;
        }
        palette[j * 3] = Math.round(r / c);
        palette[j * 3 + 1] = Math.round(g / c);
        palette[j * 3 + 2] = Math.round(b / c);
      }
      return { palette, size };
    }

    _box(bins, lo, hi) {
      let rMin = 31, rMax = 0, gMin = 31, gMax = 0, bMin = 31, bMax = 0, pixels = 0;
      for (let i = lo; i < hi; i++) {
        const k = bins[i];
        const r = k >> 10, g = (k >> 5) & 31, b = k & 31;
        if (r < rMin) rMin = r; if (r > rMax) rMax = r;
        if (g < gMin) gMin = g; if (g > gMax) gMax = g;
        if (b < bMin) bMin = b; if (b > bMax) bMax = b;
        pixels += this.count[k];
      }
      const rr = rMax - rMin, gr = gMax - gMin, br = bMax - bMin;
      let channel = 0, range = rr;
      if (gr > range) { channel = 1; range = gr; }
      if (br > range) { channel = 2; range = br; }
      return { lo, hi, pixels, range: range + 1, channel };
    }

    _split(bins, box) {
      const { lo, hi, channel } = box;
      const shift = channel === 0 ? 10 : channel === 1 ? 5 : 0;
      const sub = bins.subarray(lo, hi);
      sub.sort((a, b) => ((a >> shift) & 31) - ((b >> shift) & 31));
      const half = box.pixels / 2;
      let acc = 0, cut = lo + 1;
      for (let i = lo; i < hi - 1; i++) {
        acc += this.count[bins[i]];
        if (acc >= half) { cut = i + 1; break; }
        cut = i + 2;
      }
      if (cut >= hi) cut = hi - 1;
      return [this._box(bins, lo, cut), this._box(bins, cut, hi)];
    }
  }

  // ------------------------------------------------------------------- LZW

  const lzwCodes = new Int16Array(1 << 20);
  const lzwStamp = new Int32Array(1 << 20);
  let lzwGeneration = 0;

  function writeLzw(indices, minCodeSize, out) {
    out.byte(minCodeSize);
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    let gen = ++lzwGeneration;

    const block = new Uint8Array(255);
    let blockLen = 0, cur = 0, shift = 0;

    const pushByte = (b) => {
      block[blockLen++] = b;
      if (blockLen === 255) {
        out.byte(255);
        out.bytes(block, 255);
        blockLen = 0;
      }
    };
    const emit = (code) => {
      cur |= code << shift;
      shift += codeSize;
      while (shift >= 8) {
        pushByte(cur & 0xff);
        cur >>>= 8;
        shift -= 8;
      }
    };

    emit(clearCode);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      if (lzwStamp[key] === gen) {
        prefix = lzwCodes[key];
        continue;
      }
      emit(prefix);
      if (nextCode === 4096) {
        emit(clearCode);
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
        gen = ++lzwGeneration;
      } else {
        if (nextCode >= (1 << codeSize)) codeSize++;
        lzwCodes[key] = nextCode++;
        lzwStamp[key] = gen;
      }
      prefix = k;
    }
    emit(prefix);
    emit(eoiCode);
    if (shift > 0) pushByte(cur & 0xff);
    if (blockLen > 0) {
      out.byte(blockLen);
      out.bytes(block, blockLen);
    }
    out.byte(0); // block terminator
  }

  // --------------------------------------------------------------- encoder

  class XGifEncoder {
    /**
     * @param {number} width
     * @param {number} height
     * @param {{loop?: number, threshold?: number}} [options]
     *   loop: 0 = forever. threshold: how different (sum of |dR|+|dG|+|dB|)
     *   a pixel must be from what is already on screen to be redrawn.
     */
    constructor(width, height, options = {}) {
      this.width = width;
      this.height = height;
      this.threshold = options.threshold ?? 24;
      const n = width * height;
      this.out = new ByteWriter();
      this.quant = new Quantizer(n);
      this.mask = new Uint8Array(n);
      this.screen = null; // RGB of what a viewer currently sees
      this.pending = null;

      const w = this.out;
      w.ascii('GIF89a');
      w.u16(width);
      w.u16(height);
      w.byte(0x70); // no global colour table, 8-bit colour resolution
      w.byte(0);    // background colour index
      w.byte(0);    // pixel aspect ratio
      // NETSCAPE2.0 looping extension
      w.byte(0x21); w.byte(0xff); w.byte(11);
      w.ascii('NETSCAPE2.0');
      w.byte(3); w.byte(1);
      w.u16(options.loop ?? 0);
      w.byte(0);
    }

    /**
     * @param {Uint8ClampedArray|Uint8Array} rgba  width*height*4 bytes
     * @param {number} delayCs  frame duration in 1/100 s
     */
    addFrame(rgba, delayCs) {
      const n = this.width * this.height;
      const delay = Math.max(2, Math.round(delayCs));
      let mask = null;

      if (this.screen !== null) {
        const { screen, threshold } = this;
        mask = this.mask;
        let changed = 0;
        for (let i = 0, p = 0, s = 0; i < n; i++, p += 4, s += 3) {
          const d = Math.abs(rgba[p] - screen[s]) +
                    Math.abs(rgba[p + 1] - screen[s + 1]) +
                    Math.abs(rgba[p + 2] - screen[s + 2]);
          if (d > threshold) { mask[i] = 1; changed++; } else { mask[i] = 0; }
        }
        if (changed === 0) {
          // Nothing visible changed: just show the previous frame for longer.
          this.pending.delay = Math.min(65535, this.pending.delay + delay);
          return;
        }
      } else {
        this.screen = new Uint8Array(n * 3);
      }

      const { palette, size } = this.quant.build(rgba, mask, mask ? 255 : 256);
      const transparent = mask ? size : -1;
      const totalColors = size + (mask ? 1 : 0);
      let bits = 1;
      while ((1 << bits) < totalColors) bits++;

      const indices = new Uint8Array(n);
      const { keys, lut } = this.quant;
      const screen = this.screen;
      for (let i = 0, s = 0; i < n; i++, s += 3) {
        if (mask !== null && mask[i] === 0) {
          indices[i] = transparent;
          continue;
        }
        const idx = lut[keys[i]];
        indices[i] = idx;
        screen[s] = palette[idx * 3];
        screen[s + 1] = palette[idx * 3 + 1];
        screen[s + 2] = palette[idx * 3 + 2];
      }

      this._flushPending();
      this.pending = { indices, palette, size, transparent, bits, delay };
    }

    _flushPending() {
      const f = this.pending;
      if (!f) return;
      this.pending = null;
      const w = this.out;

      // Graphic control extension: disposal "do not dispose" so transparent
      // pixels show the previous frame.
      w.byte(0x21); w.byte(0xf9); w.byte(4);
      w.byte((1 << 2) | (f.transparent >= 0 ? 1 : 0));
      w.u16(f.delay);
      w.byte(f.transparent >= 0 ? f.transparent : 0);
      w.byte(0);

      // Image descriptor with a local colour table.
      w.byte(0x2c);
      w.u16(0); w.u16(0);
      w.u16(this.width); w.u16(this.height);
      w.byte(0x80 | (f.bits - 1));
      const tableSize = 1 << f.bits;
      for (let i = 0; i < tableSize; i++) {
        if (i < f.size) {
          w.byte(f.palette[i * 3]);
          w.byte(f.palette[i * 3 + 1]);
          w.byte(f.palette[i * 3 + 2]);
        } else {
          w.byte(0); w.byte(0); w.byte(0);
        }
      }
      writeLzw(f.indices, Math.max(2, f.bits), w);
    }

    /** @returns {Blob} */
    finish() {
      this._flushPending();
      this.out.byte(0x3b); // trailer
      this.out.flush();
      return new Blob(this.out.chunks, { type: 'image/gif' });
    }
  }

  root.XGifEncoder = XGifEncoder;
  if (typeof module !== 'undefined' && module.exports) module.exports = { XGifEncoder };
})(typeof globalThis !== 'undefined' ? globalThis : this);
