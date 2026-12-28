/* Reads a PBCOE "Statement of Grades" from positioned words
   ({t, x0, x1, y0, y1, c}), whether they came from OCR or from a PDF's text layer.
   Pure functions, no DOM. Student name, roll number etc. are never picked out. */
(function (root) {
  "use strict";
  const FIELDS = ["credits", "intMax", "int", "extMax", "extMin", "ext", "totMax", "totMin", "total", "gp", "cr2", "gpv"];

  const trim = (t) => t.replace(/^[^A-Za-z0-9+&-]+|[^A-Za-z0-9+&.]+$/g, "");
  const number = (t) => {
    let s = trim(t).replace(",", ".").replace(/\.$/, "");
    if (/^([sS][oO0]|[\dsSoO]*\d[\dsSoO]*)$/.test(s)) s = s.replace(/[sS]/g, "5").replace(/[oO]/g, "0");
    return /^\d{1,4}(\.\d{1,2})?$/.test(s) ? Number(s) : null;
  };
  /* Credits and grade point values print as 2.00; OCR sometimes loses the dot. */
  const points = (v) => (v !== null && v >= 50 && v % 50 === 0 ? v / 100 : v);
  const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
  const mid = (w) => (w.y0 + w.y1) / 2;
  const cx = (w) => (w.x0 + w.x1) / 2;

  /* Words on the same printed line, top to bottom, each line left to right. */
  function lines(words) {
    if (!words.length) return [];
    const tol = median(words.map((w) => w.y1 - w.y0)) * 0.7;
    const out = [];
    for (const w of [...words].sort((a, b) => mid(a) - mid(b))) {
      const last = out[out.length - 1];
      if (last && mid(w) - last.y <= tol) {
        last.words.push(w);
        last.y += (mid(w) - last.y) / last.words.length;
      } else out.push({ y: mid(w), words: [w] });
    }
    out.forEach((l) => l.words.sort((a, b) => a.x0 - b.x0));
    return out;
  }

  /* Column centres, learned from the rows that read completely and add up. */
  function columns(rows) {
    const found = {};
    for (const r of rows) {
      const n = r.nums;
      const marks = FIELDS.slice(0, 9);
      for (const names of [FIELDS, FIELDS.filter((f) => f !== "extMin"), marks, marks.filter((f) => f !== "extMin")]) {
        for (let s = 0; s + names.length <= n.length; s++) {
          const v = {};
          names.forEach((f, i) => (v[f] = n[s + i].v));
          if (points(v.credits) <= 10 && v.intMax + v.extMax === v.totMax && v.int + v.ext === v.total)
            names.forEach((f, i) => (found[f] = found[f] || []).push(n[s + i].x));
        }
      }
    }
    if (!found.credits) return clustered(rows);
    const cols = {};
    for (const f of FIELDS) if (found[f]) cols[f] = median(found[f]);
    return cols;
  }

  /* When no row reads completely (a poor photo), line the numbers up by position instead. */
  function clustered(rows) {
    const full = rows.filter((r) => r.nums.length >= 5);
    if (full.length < 4) return null;
    const xs = full.flatMap((r) => r.nums.map((n) => n.x)).sort((a, b) => a - b);
    const tol = (xs[xs.length - 1] - xs[0]) * 0.025;
    const groups = [];
    for (const x of xs) {
      const g = groups[groups.length - 1];
      if (g && x - g[g.length - 1] <= tol) g.push(x);
      else groups.push([x]);
    }
    const centres = groups.filter((g) => g.length >= full.length * 0.3).map(median);
    const names = centres.length === 12 ? FIELDS : centres.length === 11 ? FIELDS.filter((f) => f !== "extMin") : null;
    return names && Object.fromEntries(names.map((f, i) => [f, centres[i]]));
  }

  function assign(nums, cols, seen = {}) {
    if (!nums.length) return {};
    const xs = Object.values(cols).sort((a, b) => a - b);
    const gap = Math.min(...xs.slice(1).map((x, i) => x - xs[i]));
    const v = {};
    for (const n of nums) {
      const [name, x] = Object.entries(cols).sort((a, b) => Math.abs(a[1] - n.x) - Math.abs(b[1] - n.x))[0];
      if (Math.abs(x - n.x) <= gap * 0.55) {
        v[name] = n.v;
        seen[name] = n.x;
      }
    }
    return v;
  }

  /* Fills one missing or misread value from the other two, and records what needs checking. */
  function settle(v) {
    const issues = [];
    const get = (k) => (v[k] === undefined ? null : v[k]);
    const sum = (a, b) => (a === null || b === null ? null : a + b);
    const diff = (a, b) => (a === null || b === null || a < b ? null : a - b);
    let intMax = get("intMax"), extMax = get("extMax"), totMax = get("totMax");
    if (totMax !== 50 && totMax !== 100) totMax = sum(intMax, extMax);
    if (totMax !== 50 && totMax !== 100) totMax = null;
    if (sum(intMax, extMax) !== totMax) {
      if (diff(totMax, extMax) !== null && intMax === null) intMax = totMax - extMax;
      else if (diff(totMax, intMax) !== null && extMax === null) extMax = totMax - intMax;
    }
    if (intMax === null || extMax === null || sum(intMax, extMax) !== totMax) issues.push("Check the maximum marks.");

    const fits = (x, max) => x !== null && (max === null || x <= max);
    let int = fits(get("int"), intMax) ? v.int : null;
    let ext = fits(get("ext"), extMax) ? v.ext : null;
    const total = fits(get("total"), totMax) ? v.total : null;
    if (int === null && fits(diff(total, ext), intMax)) int = total - ext;
    if (ext === null && fits(diff(total, int), extMax)) ext = total - int;
    if (int === null || ext === null) issues.push("Some marks could not be read.");
    else if (total === null) issues.push("Total could not be read, so compare the marks.");
    else if (int + ext !== total) issues.push(`Internal + external is ${int + ext}, but the total reads ${total}.`);

    /* A digit lost by OCR ("2" for 22) shows up as a sum that does not add up. */
    if (int !== null && ext !== null && total !== null && int + ext !== total) {
      const lost = (read, want) => want !== null && String(want).length === 2 && String(want).includes(String(read));
      const newInt = diff(total, ext), newExt = diff(total, int);
      if (lost(int, newInt) && fits(newInt, intMax)) {
        issues[issues.length - 1] = `Internal read as ${int} but corrected to ${newInt} to match the total.`;
        int = newInt;
      } else if (lost(ext, newExt) && fits(newExt, extMax)) {
        issues[issues.length - 1] = `External read as ${ext} but corrected to ${newExt} to match the total.`;
        ext = newExt;
      }
    }

    let credits = points(get("credits"));
    const cr2 = points(get("cr2")), gp = get("gp"), gpv = points(get("gpv"));
    const okCredits = (c) => c !== null && c > 0 && c <= 10 && c % 0.5 === 0;
    if (!okCredits(credits)) credits = okCredits(cr2) ? cr2 : gp > 0 && okCredits(gpv / gp) ? gpv / gp : null;
    else if (okCredits(cr2) && cr2 !== credits) {
      /* Credits are printed twice; GPV / GP decides between them. */
      if (gp > 0 && gpv !== null && gpv / gp === cr2) credits = cr2;
      issues.push("Check the credits.");
    }
    if (credits === null) issues.push("Credits could not be read.");
    /* GP is printed once directly and again as GPV / credits. If the two disagree, one was misread. */
    const fromGpv = credits && gpv !== null && gpv / credits <= 10 ? gpv / credits : null;
    const direct = gp !== null && gp <= 10 ? gp : null;
    const gradePoint = direct === null ? fromGpv : fromGpv === null || fromGpv === direct ? direct : null;
    const extMin = get("extMin");
    return { credits, intMax, int, extMax, ext, extMin: extMin !== null && extMax !== null && extMin < extMax ? extMin : null, gp: gradePoint, issues };
  }

  function subjectRows(words, width) {
    const all = lines(words)
      .map((l) => ({
        y: l.y,
        nums: l.words
          .filter((w) => cx(w) > width * 0.3 && number(w.t) !== null)
          .map((w) => ({ v: number(w.t), x: cx(w) })),
      }))
      .filter((r) => r.nums.length >= 4);
    const cols = columns(all);
    if (!cols) return [];
    let rows = all
      .map((r) => {
        const seen = {};
        const v = assign(r.nums, cols, seen);
        /* Camera angle shifts columns from row to row: keep where this row's numbers really are. */
        const shifts = Object.entries(seen).map(([k, x]) => x - cols[k]);
        const shift = shifts.length ? median(shifts) : 0;
        const x = Object.fromEntries(Object.entries(cols).map(([k, c]) => [k, (seen[k] ?? c + shift) / width]));
        return { y: r.y, v, x };
      })
      .filter((r) => Object.keys(r.v).length >= 6 && r.v.credits !== undefined | r.v.cr2 !== undefined);
    if (!rows.length) return [];
    const steps = rows.slice(1).map((r, i) => r.y - rows[i].y);
    const step = steps.length ? median(steps) : width * 0.035;

    const CODE = /^([A-Z]{2,5})(\d{3}[A-Z]?)$/;
    const codeOf = (w) => (trim(w.t).toUpperCase().match(CODE) || [""])[0];
    const left = words.filter((w) => w.x1 < cols.credits - width * 0.015);
    /* A row's text starts at its course code; without one, about halfway from the row above. */
    const lineHeight = median(words.map((w) => w.y1 - w.y0));
    const starts = rows.map((r, i) => {
      const min = i ? rows[i - 1].y + step * 0.15 : r.y - step;
      const code = left.find((w) => codeOf(w) && mid(w) > min && mid(w) <= r.y + step * 0.1);
      return code ? mid(code) - (code.y1 - code.y0) : i ? (rows[i - 1].y + r.y) / 2 - lineHeight * 0.6 : r.y - step / 2 - lineHeight;
    });
    const out = rows.map((r, i) => {
      const bottom = i < rows.length - 1 ? starts[i + 1] : r.y + step * 0.7;
      let code = "";
      const title = [];
      for (const line of lines(left.filter((w) => mid(w) >= starts[i] && mid(w) < bottom))) {
        for (const w of line.words) {
          const t = trim(w.t);
          if (codeOf(w)) code = code || codeOf(w);
          else if (!/^[a-z]+$/.test(t) && (w.c === undefined || w.c >= (t.length >= 4 ? 10 : 35)) && (/^[A-Za-z&(),.-]{2,}$/.test(t) || t === "&" || /^-?I{1,3}$/.test(t)))
            title.push(t);
        }
      }
      /* Titles in capitals: a stray mixed-case word is noise from the ruling or background. */
      const capitals = title.filter((t) => t === t.toUpperCase());
      const kept = capitals.length * 2 > title.length ? capitals : title;
      return { pos: r.y / width, top: starts[i] / width, bottom: bottom / width, x: r.x, code, name: kept.join(" ").slice(0, 80), ...settle(r.v) };
    });
    const codes = left.filter(codeOf);
    out.codeRight = codes.length ? median(codes.map((w) => w.x1)) / width : null;
    out.cols = Object.fromEntries(Object.entries(cols).map(([k, x]) => [k, x / width]));
    return out;
  }

  /* SGPA and credits of each semester listed in the cumulative table: SGPA = GPV / credits. */
  function history(words, width) {
    const dec = words
      .map((w) => {
        let v = number(w.t);
        if (v === null) return null;
        /* These all print with two decimals; put a lost dot back. The ratio test below guards it. */
        if (!/\d[.,]\d\d/.test(w.t)) {
          if (!Number.isInteger(v) || v < 100) return null;
          v /= 100;
        }
        return { v, x: cx(w), y: mid(w) };
      })
      .filter(Boolean);
    const above = (d, ok) =>
      dec
        .filter((o) => o.y < d.y - width * 0.005 && d.y - o.y < width * 0.09 && Math.abs(o.x - d.x) < width * 0.025 && ok(o))
        .sort((a, b) => b.y - a.y)[0];
    const out = [];
    for (const s of dec.filter((d) => d.v > 0 && d.v <= 10)) {
      const c = above(s, (o) => o.v >= 8 && o.v <= 40);
      const g = c && above(c, (o) => o.v > 30 && Math.abs(o.v / c.v - s.v) < 0.011);
      if (g) out.push({ x: s.x, sgpa: s.v, credits: c.v });
    }
    return out.sort((a, b) => a.x - b.x).map(({ sgpa, credits }) => ({ sgpa, credits }));
  }

  /* The result box for this semester: GPV, registered credits, earned credits, SGPA. */
  function printedResult(words) {
    for (const l of lines(words)) {
      const n = l.words.map((w) => number(w.t)).filter((v) => v !== null);
      for (let i = 0; i + 4 <= n.length; i++) {
        const [gpv, registered, earned, sgpa] = n.slice(i, i + 4);
        if (registered >= 4 && registered <= 40 && earned <= registered && sgpa <= 10 && Math.abs(gpv / registered - sgpa) < 0.011)
          return { sgpa, credits: registered, earned };
      }
    }
    return null;
  }

  function parse({ words, width }) {
    const text = lines(words).map((l) => l.words.map((w) => w.t).join(" ")).join("\n");
    const sem = text.match(/SEMESTER\W{0,4}([1-8])\b/i);
    const past = history(words, width);
    const subjects = subjectRows(words, width);
    /* The result box is below the subject table, so a subject row can never be taken for it. */
    const tableEnd = subjects.length ? (subjects[subjects.length - 1].pos + 0.012) * width : 0;
    let printed = printedResult(words.filter((w) => mid(w) > tableEnd));
    const semester = sem ? Number(sem[1]) : past.length || null;
    /* If the cumulative table is complete up to this semester, its last column decides. */
    const latest = past[past.length - 1];
    if (latest && past.length === semester && (!printed || Math.abs(printed.sgpa - latest.sgpa) > 0.001))
      printed = { ...latest, earned: null };
    /* The last column of the cumulative table is this semester; the ones before it are earlier. */
    const previous = [];
    if (semester && past.length > 1 && printed && Math.abs(past[past.length - 1].sgpa - printed.sgpa) < 0.001)
      past.slice(0, -1).forEach((p, i) => {
        const n = semester - (past.length - 1 - i);
        if (n >= 1) previous.push({ semester: n, ...p });
      });
    return { semester, subjects, printed, previous, cols: subjects.cols, codeRight: subjects.codeRight };
  }

  /* Second look: each cell of a row is read again on its own, enlarged. `cells` holds the
     readings per field, e.g. {int: ["20", "2"]}. The values that agree with each other win.
     gradeFor(total, max, practical) returns the college grade point. */
  function reconcile(row, cells, gradeFor) {
    const votes = (field, fix = (v) => v) => {
      const m = new Map();
      const add = (v, weight) => v !== null && v !== undefined && m.set(v, (m.get(v) || 0) + weight);
      add(row[field], 1);
      for (const text of cells[field] || []) {
        const v = number(text);
        add(v === null ? null : fix(v), 2);
      }
      return m;
    };
    const top = (m, ok) => [...m].filter(([v]) => ok(v)).sort((a, b) => b[1] - a[1])[0];
    const issues = [];

    const gp = votes("gp");
    const bestGp = top(gp, (v) => v <= 10);
    const credits = votes("credits", points);
    const gpv = top(votes("gpv", points), () => true);
    if (gpv && bestGp && bestGp[0] > 0) {
      const c = gpv[0] / bestGp[0];
      credits.set(c, (credits.get(c) || 0) + 1);
    }
    const bestCredits = top(credits, (c) => c > 0 && c <= 10 && c % 0.5 === 0);

    const intMaxes = votes("intMax"), extMaxes = votes("extMax");
    const pairs = [[20, 30], [25, 25], [50, 50], [40, 60]];
    for (const a of intMaxes.keys()) for (const b of extMaxes.keys()) pairs.push([a, b]);
    const [intMax, extMax] = pairs
      .filter(([a, b]) => a + b === 50 || a + b === 100)
      .map(([a, b]) => ({ a, b, score: (intMaxes.get(a) || 0) + (extMaxes.get(b) || 0) }))
      .sort((x, y) => y.score - x.score)
      .map((x) => [x.a, x.b])[0];

    const ints = votes("int"), exts = votes("ext"), totals = votes("total");
    const intChoices = new Set(ints.keys()), extChoices = new Set(exts.keys());
    for (const t of totals.keys()) {
      for (const e of exts.keys()) intChoices.add(t - e);
      for (const i of ints.keys()) extChoices.add(t - i);
    }
    const practical = /P$/.test(row.code) || (!/T$/.test(row.code) && !(row.extMin > 0));
    const options = [];
    for (const int of intChoices)
      for (const ext of extChoices) {
        if (!(int >= 0 && int <= intMax && ext >= 0 && ext <= extMax)) continue;
        const vi = ints.get(int) || 0, ve = exts.get(ext) || 0, vt = totals.get(int + ext) || 0;
        const vg = gradeFor ? gp.get(gradeFor(int + ext, intMax + extMax, practical)) || 0 : 0;
        options.push({ int, ext, vi, ve, vt, score: vi + ve + vt + vg / 2 });
      }
    options.sort((a, b) => b.score - a.score);
    const best = options[0];
    if (!best) issues.push("Some marks could not be read.");
    else if (options[1] && options[1].score === best.score) issues.push("These marks were hard to read. Compare them.");
    else if (!best.vt) issues.push("The total did not confirm these marks. Compare them.");
    else if (!best.vi || !best.ve) issues.push("One mark was worked out from the total. Compare it.");
    if (!bestCredits) issues.push("Credits could not be read.");

    const extMin = top(votes("extMin"), (v) => v < extMax);
    return {
      ...row,
      credits: bestCredits ? bestCredits[0] : null,
      intMax, extMax,
      int: best ? best.int : null,
      ext: best ? best.ext : null,
      extMin: extMin ? extMin[0] : null,
      gp: bestGp ? bestGp[0] : null,
      issues,
    };
  }

  /* Tidies the text read from one "Course Title" cell. */
  function title(text, code) {
    let t = text.split(/\s+/).map(trim).filter((w) => /^(-?I{1,3}|&|[A-Za-z][A-Za-z&(),.-]+)$/.test(w));
    const capitals = t.filter((w) => w === w.toUpperCase());
    if (capitals.length * 2 > t.length)
      t = capitals.filter((w) => w.length > 2 || /^(OF|TO|IN|ON|&|-?I{1,3}|AI|IT)$/.test(w));
    /* "LAB" is often read as LAS, LAR or IAD. */
    if (/P$/.test(code) && t.length > 1 && /^([LI1]A.|ARL?)$/.test(t[t.length - 1])) t[t.length - 1] = "LAB";
    return t.join(" ").slice(0, 80);
  }

  /* Combines two readings of the same page: each row and value from whichever read it better. */
  function merge(a, b) {
    const subjects = [...a.subjects];
    for (const s of b.subjects) {
      const i = subjects.findIndex((o) => Math.abs(o.pos - s.pos) < 0.012);
      if (i < 0) subjects.push(s);
      else {
        const o = subjects[i];
        const better = s.issues.length < o.issues.length ? s : o, other = better === s ? o : s;
        subjects[i] = {
          ...better,
          code: better.code || other.code,
          name: other.name.length > better.name.length ? other.name : better.name,
          extMin: better.extMin === null ? other.extMin : better.extMin,
          gp: better.gp === null || other.gp === null || better.gp === other.gp ? (better.gp ?? other.gp) : null,
        };
      }
    }
    subjects.sort((x, y) => x.pos - y.pos);
    return {
      semester: a.semester || b.semester,
      subjects,
      printed: a.printed && a.printed.earned !== null ? a.printed : b.printed || a.printed,
      previous: a.previous.length >= b.previous.length ? a.previous : b.previous,
      cols: a.cols || b.cols,
      codeRight: a.codeRight || b.codeRight,
    };
  }

  const api = { parse, merge, reconcile, title };
  if (typeof module !== "undefined") module.exports = api;
  else root.Marksheet = api;
})(this);
