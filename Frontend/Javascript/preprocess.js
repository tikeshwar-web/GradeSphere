/* Cleans a marksheet photo for OCR: straightens it and removes ruled lines and speckles.
   Pure functions on grayscale arrays (no DOM). */
(function (root) {
  "use strict";

  /* 1 = ink: darker than the local average by more than C. */
  function inkMap(gray, w, h, win, C) {
    const W = w + 1;
    const sum = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += gray[y * w + x];
        sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
      }
    }
    const ink = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - win), y1 = Math.min(h, y + win + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - win), x1 = Math.min(w, x + win + 1);
        const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
        ink[y * w + x] = gray[y * w + x] < mean - C ? 1 : 0;
      }
    }
    return ink;
  }

  /* Angle in degrees to rotate (clockwise positive, as canvas does) so that text rows are level. */
  function skewAngle(gray, w, h) {
    const ink = inkMap(gray, w, h, 10, 15);
    const xs = [], ys = [];
    for (let y = Math.floor(h * 0.1); y < h * 0.9; y++)
      for (let x = Math.floor(w * 0.12); x < w * 0.88; x++)
        if (ink[y * w + x]) { xs.push(x - w / 2); ys.push(y); }
    let best = 0, bestScore = -1;
    for (let a = -12; a <= 12.001; a += 0.2) {
      const t = Math.tan((a * Math.PI) / 180);
      const rows = new Float64Array(h * 2);
      for (let i = 0; i < xs.length; i++) rows[Math.round(ys[i] + xs[i] * t + h / 2)]++;
      let score = 0;
      for (const r of rows) score += r * r;
      if (score > bestScore) { bestScore = score; best = a; }
    }
    return Math.round(best * 10) / 10;
  }

  /* Returns a new grayscale image: black text on white, without long lines or tiny specks. */
  function clean(gray, w, h, opts) {
    const o = Object.assign({ win: 20, C: 14, run: Math.round(w / 48), speck: 7, tall: 0.03, crop: true }, opts);
    const ink = inkMap(gray, w, h, o.win, o.C);
    const kill = new Uint8Array(w * h);
    const spans = [];
    const scan = (lines, length, at, long) => {
      for (let a = 0; a < lines; a++) {
        let start = -1, last = -1;
        const flush = () => {
          if (last >= 0 && last - start + 1 >= o.run) for (let b = start; b <= last; b++) kill[at(a, b)] = 1;
          if (long && last - start + 1 >= length * 0.4) long.push([start, last]);
        };
        for (let b = 0; b < length; b++) {
          if (!ink[at(a, b)]) continue;
          if (last < 0 || b - last > 3) { flush(); start = b; }
          last = b;
        }
        flush();
      }
    };
    scan(h, w, (y, x) => y * w + x, spans);
    scan(w, h, (x, y) => y * w + x);
    const keep = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++)
      keep[i] = ink[i] && !kill[i] && !kill[i - w] && !kill[i + w] && !kill[i - 1] && !kill[i + 1] ? 1 : 0;

    const seen = new Uint8Array(w * h), stack = [];
    for (let i = 0; i < w * h; i++) {
      if (!keep[i] || seen[i]) continue;
      const blob = [];
      stack.push(i);
      seen[i] = 1;
      while (stack.length) {
        const p = stack.pop();
        blob.push(p);
        for (const q of [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1])
          if (q >= 0 && q < w * h && keep[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
      }
      let x0 = w, x1 = 0, y0 = h, y1 = 0;
      for (const p of blob) {
        const x = p % w, y = (p / w) | 0;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      /* Specks, and anything too big to be a character (logos, seals, borders). */
      if (blob.length < o.speck || y1 - y0 > w * o.tall || x1 - x0 > w * 0.12) for (const p of blob) keep[p] = 0;
    }
    /* The long table rules show where the printed area is; drop the decorative border outside it. */
    let left = 0, right = w;
    if (o.crop && spans.length >= 4) {
      /* Rules are often broken in places, so use the outer ones, not the typical one. */
      const at = (v, q) => v.sort((a, b) => a - b)[Math.floor((v.length - 1) * q)];
      left = at(spans.map((s) => s[0]), 0.02) - Math.round(w * 0.012);
      right = at(spans.map((s) => s[1]), 0.98) + Math.round(w * 0.012);
    }
    const out = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      out[i] = keep[i] && x >= left && x <= right ? 0 : 255;
    }
    return out;
  }

  /* Unsharp mask, for soft or slightly out-of-focus photos. */
  function sharpen(gray, w, h, amount = 2, r = 3) {
    const W = w + 1, sum = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += gray[y * w + x];
        sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
      }
    }
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
        const v = gray[y * w + x];
        out[y * w + x] = Math.max(0, Math.min(255, v + amount * (v - mean)));
      }
    }
    return out;
  }

  /* Sharpen (if asked) and clean one page. */
  function process(gray, w, h, { C, sharp }) {
    const sharpened = sharp ? sharpen(gray, w, h, sharp) : gray;
    return { gray: sharpened, cleaned: clean(sharpened, w, h, { C, speck: 12 }) };
  }

  const api = { inkMap, skewAngle, clean, sharpen, process };
  if (typeof module !== "undefined") module.exports = api;
  else root.Preprocess = api;
  /* Loaded as a background thread: answer each page sent to it. */
  if (typeof WorkerGlobalScope !== "undefined" && root instanceof WorkerGlobalScope)
    root.onmessage = (e) => {
      const { gray, width, height, options } = e.data;
      root.postMessage(process(gray, width, height, options));
    };
})(this);
