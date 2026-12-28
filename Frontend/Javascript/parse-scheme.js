/* Reads a "Scheme of Examination" table from positioned words. Pure functions, no DOM. */
(function (root) {
  "use strict";
  const FIELDS = ["credits", "intMax", "extMax", "total", "extMin", "totMin"];
  const CODE = /^[A-Z]{2,5}\d{3}[A-Z]?$/;
  const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };

  const trim = (t) => t.replace(/^[^A-Za-z0-9&-]+|[^A-Za-z0-9&.)]+$/g, "");
  const codeOf = (w) => (CODE.test(trim(w.t).toUpperCase()) ? trim(w.t).toUpperCase() : "");
  const number = (t) => {
    let s = t.replace(/^\D*?(?=[\dsSoO])|[^\dsSoO]+$/g, "");
    if (/^([sS][oO0]|[\dsSoO]*\d[\dsSoO]*)$/.test(s)) s = s.replace(/[sS]/g, "5").replace(/[oO]/g, "0");
    return /^\d{1,3}$/.test(s) ? Number(s) : null;
  };
  const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
  const mid = (w) => (w.y0 + w.y1) / 2;
  const cx = (w) => (w.x0 + w.x1) / 2;

  /* Internal + external = total (50 or 100), with the credits printed just before. */
  function triple(nums) {
    for (let i = 1; i + 2 < nums.length; i++) {
      const [c, a, b, t] = [nums[i - 1], nums[i], nums[i + 1], nums[i + 2]];
      if (a.v > 0 && b.v > 0 && (t.v === 50 || t.v === 100) && a.v + b.v === t.v && c.v <= 10) {
        const after = nums.slice(i + 3).filter((n) => n.x > t.x);
        const found = { credits: c, intMax: a, extMax: b, total: t };
        if (after.length >= 2 && after[0].v < b.v && after[1].v <= t.v && after[1].v >= after[0].v) {
          found.extMin = after[0];
          found.totMin = after[1];
        }
        return found;
      }
    }
    return null;
  }

  /* Numbers on the same printed line, left to right. */
  function lines(nums, tol) {
    const out = [];
    for (const n of [...nums].sort((a, b) => a.y - b.y)) {
      const last = out[out.length - 1];
      if (last && n.y - last.y <= tol) {
        last.nums.push(n);
        last.y += (n.y - last.y) / last.nums.length;
      } else out.push({ y: n.y, nums: [n] });
    }
    out.forEach((l) => l.nums.sort((a, b) => a.x - b.x));
    return out;
  }

  function parse({ words, width }) {
    const empty = { semester: semesterOf(words), subjects: [], printed: null, previous: [] };
    const codes = words.filter((w) => codeOf(w) && cx(w) < width * 0.4).sort((a, b) => mid(a) - mid(b));
    const numbers = words
      .filter((w) => cx(w) > width * 0.35 && number(w.t) !== null)
      .map((w) => ({ v: number(w.t), x: cx(w), y: mid(w) }));
    /* A row is known by its course code, or by marks that add up. Either may be misread. */
    const anchors = codes.map((w) => ({ y: mid(w), code: codeOf(w) }));
    for (const l of lines(numbers, width * 0.009))
      if (triple(l.nums) && !anchors.some((a) => Math.abs(a.y - l.y) < width * 0.014)) anchors.push({ y: l.y, code: "" });
    anchors.sort((a, b) => a.y - b.y);
    if (anchors.length < 2) return empty;
    const gaps = anchors.slice(1).map((c, i) => c.y - anchors[i].y).filter((g) => g > width * 0.008);
    const step = gaps.length ? median(gaps) : width * 0.035;
    /* A gap of two rows means one was missed: look there too. It is dropped if it has no marks. */
    for (let i = anchors.length - 1; i > 0; i--) {
      const gap = anchors[i].y - anchors[i - 1].y;
      if (gap > step * 1.6 && gap < step * 3.2) anchors.splice(i, 0, { y: anchors[i - 1].y + gap / 2, code: "" });
    }
    anchors.push({ y: anchors[anchors.length - 1].y + step, code: "" });
    const codeRight = codes.length ? median(codes.map((w) => w.x1)) : width * 0.21;

    const rows = anchors.map((a) => ({
      y: a.y,
      code: a.code,
      found: triple(numbers.filter((n) => n.x > codeRight && Math.abs(n.y - a.y) < step * 0.42).sort((p, q) => p.x - q.x)),
    }));
    const good = rows.filter((r) => r.found);
    if (!good.length) return empty;
    const cols = {};
    for (const f of FIELDS) {
      const xs = good.filter((r) => r.found[f]).map((r) => r.found[f].x);
      if (xs.length) cols[f] = median(xs);
    }
    /* The title column ends where the L / T / P hours begin. */
    const hours = words.filter(
      (w) => cx(w) > codeRight + width * 0.12 && cx(w) < cols.credits - width * 0.03 &&
        /^(\d|-+|—|~)$/.test(w.t) && good.some((r) => Math.abs(mid(w) - r.y) < step * 0.42),
    );
    const titleRight = hours.length ? Math.min(...hours.map((w) => w.x0)) - width * 0.012 : cols.credits - width * 0.15;

    const subjects = rows.map((r, i) => {
      const top = i ? (rows[i - 1].y + r.y) / 2 : r.y - step / 2;
      const bottom = i < rows.length - 1 ? Math.min((rows[i + 1].y + r.y) / 2, r.y + step * 0.7) : r.y + step / 2;
      const v = (f) => (r.found && r.found[f] ? r.found[f].v : null);
      const shift = r.found ? median(Object.entries(r.found).map(([k, n]) => n.x - cols[k])) : 0;
      const inTitle = words
        .filter((w) => w.x0 > codeRight && w.x1 < titleRight && mid(w) >= top && mid(w) < bottom)
        .sort((a, b) => mid(a) - mid(b) || a.x0 - b.x0);
      return {
        pos: r.y / width, top: top / width, bottom: bottom / width, code: r.code,
        x: Object.fromEntries(Object.entries(cols).map(([k, c]) => [k, (r.found && r.found[k] ? r.found[k].x : c + shift) / width])),
        name: title(inTitle.map((w) => w.t).join(" ")),
        credits: v("credits"), intMax: v("intMax"), extMax: v("extMax"), extMin: v("extMin"),
        issues: r.found ? [] : ["Check these values."],
      };
    });
    /* Course codes carry the semester (CSE601T is semester 6), and read better than "VI". */
    const digits = codes.map((w) => Number(codeOf(w).match(/\d/)[0])).filter((d) => d >= 1 && d <= 8);
    const common = digits.sort((a, b) => digits.filter((d) => d === b).length - digits.filter((d) => d === a).length)[0];
    const semester = common && digits.filter((d) => d === common).length >= 3 ? common : empty.semester;

    /* The credits in the "Total" row, to check that no subject was missed or misread. */
    let printed = null;
    const label = words.find((w) => /^total$/i.test(trim(w.t)) && cx(w) < cols.credits && mid(w) > good[good.length - 1].y);
    if (label) {
      const n = numbers.find((o) => Math.abs(o.x - cols.credits) < width * 0.02 && Math.abs(o.y - mid(label)) < step * 0.5);
      if (n && n.v >= 8 && n.v <= 40) printed = { credits: n.v };
    }
    return { ...empty, semester, printed, subjects, cols: Object.fromEntries(Object.entries(cols).map(([k, x]) => [k, x / width])), codeRight: codeRight / width, titleRight: titleRight / width };
  }

  function semesterOf(words) {
    const text = [...words].sort((a, b) => mid(a) - mid(b) || a.x0 - b.x0).map((w) => w.t).join(" ");
    const m = text.match(/SEMESTER\W{0,4}(VIII|VII|VI|IV|V|III|II|I|[1-8])(?![A-Za-z0-9])/i);
    return m ? ROMAN[m[1].toUpperCase()] || Number(m[1]) : null;
  }

  function title(text) {
    return text
      .split(/\s+/)
      .map(trim)
      .filter((w) => /^(-?I{1,3}V?|&|[A-Za-z(][A-Za-z&()/.,-]*(-I{1,3}V?)?)$/.test(w) && (w.length > 1 || w === "&"))
      .join(" ")
      .slice(0, 80);
  }

  function reconcile(row, cells) {
    const votes = (field) => {
      const m = new Map();
      const add = (v, weight) => v !== null && v !== undefined && m.set(v, (m.get(v) || 0) + weight);
      add(row[field], 1);
      for (const text of cells[field] || []) add(number(text), 2);
      return m;
    };
    const top = (m, ok) => [...m].filter(([v]) => ok(v)).sort((a, b) => b[1] - a[1])[0];
    const a = votes("intMax"), b = votes("extMax"), t = votes("total");
    const pairs = [[20, 30], [25, 25], [50, 50], [40, 60]];
    for (const x of a.keys()) for (const y of b.keys()) pairs.push([x, y]);
    const best = pairs
      .filter(([x, y]) => x + y === 50 || x + y === 100)
      .map(([x, y]) => ({ x, y, score: (a.get(x) || 0) + (b.get(y) || 0) + (t.get(x + y) || 0) }))
      .sort((p, q) => q.score - p.score)[0];
    const sure = a.get(best.x) && b.get(best.y);
    const credits = top(votes("credits"), (c) => c > 0 && c <= 10);
    const extMin = top(votes("extMin"), (v) => v < best.y);
    const issues = [];
    if (!sure) issues.push("The maximum marks were hard to read. Check them.");
    if (!credits) issues.push("Credits could not be read.");
    return {
      ...row,
      credits: credits ? credits[0] : null,
      intMax: best.score ? best.x : null,
      extMax: best.score ? best.y : null,
      extMin: extMin ? extMin[0] : null,
      issues,
    };
  }

  /* Two readings of the same page: keep the one that found more complete rows. */
  function merge(a, b) {
    const score = (r) => r.subjects.filter((s) => !s.issues.length).length * 100 + r.subjects.length;
    const [main, other] = score(b) > score(a) ? [b, a] : [a, b];
    return { ...main, semester: main.semester || other.semester, printed: main.printed || other.printed };
  }

  const api = { FIELDS, parse, merge, reconcile, title };
  if (typeof module !== "undefined") module.exports = api;
  else root.Scheme = api;
})(this);
