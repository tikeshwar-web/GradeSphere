/* Upload, review and save screen. Nothing is saved until the user presses Save. */
(function () {
  "use strict";
  window.ImportPage = function ({ data, save }) {
    const G = Grading;
    const $ = (id) => document.getElementById(id);
    const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    let rows = [], printed = null, previous = [], busy = false, scheme = false;

    const typeFor = (s, max) => {
      const practical = /P$/.test(s.code) ? true
        : /T$/.test(s.code) ? false
        : s.extMin > 0 ? false
        : /\b(lab|practical|workshop)\b/i.test(s.name);
      return (practical ? "PR" : "TH") + max;
    };
    const toRow = (s) => {
      const max = s.intMax !== null && s.extMax !== null && s.intMax + s.extMax === 100 ? 100 : 50;
      const type = typeFor(s, max);
      const fallback = type === "TH100" ? 15 : type === "TH50" ? 8 : 0;
      return {
        name: s.name || s.code, type, credits: s.credits, intMax: s.intMax, int: s.int ?? null,
        extMax: s.extMax, ext: s.ext ?? null, extMin: s.extMin !== null ? s.extMin : Math.min(fallback, s.extMax || 0),
        gp: s.gp, issues: s.issues, use: true,
      };
    };
    const blank = () => ({
      name: "", type: "TH50", credits: null, intMax: 20, int: null, extMax: 30, ext: null,
      extMin: 8, gp: null, issues: [], use: true,
    });

    /* What is wrong with a row that would stop it being saved. */
    function problem(r) {
      const max = G.TABLES[r.type].max;
      const within = (v, hi) => v !== null && v >= 0 && v <= hi;
      if (!r.name.trim()) return "Enter the subject name.";
      if (!(r.credits > 0 && r.credits <= 10 && r.credits % 0.5 === 0)) return "Credits must be 0.5 to 10, in steps of 0.5.";
      if (!(r.intMax >= 0 && r.extMax >= 0 && r.intMax + r.extMax === max)) return `Internal max + external max must equal ${max}.`;
      if (scheme) return within(r.extMin, r.extMax) ? "" : "External pass minimum cannot exceed external max.";
      if (r.intMax > 0 && !within(r.int, r.intMax)) return `Internal marks must be 0 to ${r.intMax}.`;
      if (r.extMax > 0 && !within(r.ext, r.extMax)) return `External marks must be 0 to ${r.extMax}.`;
      if (!within(r.extMin, r.extMax)) return "External pass minimum cannot exceed external max.";
      return "";
    }

    function check() {
      const used = rows.filter((r) => r.use);
      rows.forEach((r, i) => {
        const bad = r.use ? problem(r) : "";
        const g = r.use && !bad && !scheme ? G.gradeSubject(r) : null;
        const notes = [...r.issues];
        if (g && r.gp !== null && g.gp !== r.gp) notes.push(`Grade point here is ${g.gp}, but the marksheet shows ${r.gp}.`);
        $("s" + i).innerHTML = !r.use ? '<span class="muted">Left out</span>'
          : bad ? `<span class="err">${esc(bad)}</span>`
          : scheme ? (notes.length ? `<span class="warn">⚠ ${esc(notes.join(" "))}</span>` : '<span class="muted">Ready</span>')
          : `<span class="badge${g.gp ? "" : " fail"}">${g.grade} · ${g.gp}</span> ${g.total}/${G.TABLES[r.type].max}${notes.length ? ` <span class="warn">⚠ ${esc(notes.join(" "))}</span>` : ""}`;
      });
      if (scheme) {
        const total = used.reduce((sum, r) => sum + (r.credits || 0), 0);
        const matches = printed ? total === printed.credits : null;
        $("verdict").textContent = `${used.length} subjects · ${total} credits` +
          (matches ? " — matches the scheme total ✓" : matches === false
            ? ` — the scheme total is ${printed.credits}. Check for a missing subject or wrong credits.`
            : " — compare with the total on your scheme");
        $("verdict").className = "note" + (matches === false ? " err" : "");
        return matches;
      }
      const complete = used.length > 0 && used.every((r) => !problem(r));
      const result = complete ? G.semesterResult({ mode: "subjects", subjects: used }) : null;
      const credits = used.reduce((sum, r) => sum + (r.credits || 0), 0);
      let message = `${used.length} subjects · ${credits} credits`;
      let matches = null;
      if (result) message += ` · SGPA ${G.round2(result.sgpa).toFixed(2)}`;
      else message += " · fix the rows marked in red to see the SGPA";
      if (result && printed) {
        matches = Math.abs(G.round2(result.sgpa) - printed.sgpa) < 0.011 && credits === printed.credits;
        message += matches ? " — matches the marksheet ✓"
          : ` — the marksheet shows SGPA ${printed.sgpa.toFixed(2)} on ${printed.credits} credits. Check for a wrong or missing subject.`;
      } else if (result) message += " — compare this with your marksheet";
      $("verdict").textContent = message;
      $("verdict").className = "note" + (matches === false ? " err" : "");
      return matches;
    }

    function render() {
      const field = (i, key, label, value) =>
        `<label>${label}<input type="number" inputmode="decimal" step="any" min="0" data-i="${i}" data-k="${key}" value="${value === null ? "" : value}"></label>`;
      $("rows").innerHTML = rows.map((r, i) => `<article class="card">
        <label class="check"><input type="checkbox" data-i="${i}" data-k="use"${r.use ? " checked" : ""}> Include this subject</label>
        <div class="fields">
          <label class="wide">Subject name<input maxlength="80" data-i="${i}" data-k="name" value="${esc(r.name)}"></label>
          <label>Type<select data-i="${i}" data-k="type">${Object.entries(G.TABLES).map(([k, t]) => `<option value="${k}"${k === r.type ? " selected" : ""}>${t.label}</option>`).join("")}</select></label>
          ${field(i, "credits", "Credits", r.credits)}${scheme ? "" : field(i, "int", "Internal", r.int)}${field(i, "intMax", "Internal max", r.intMax)}
          ${scheme ? "" : field(i, "ext", "External", r.ext)}${field(i, "extMax", "External max", r.extMax)}${field(i, "extMin", "External minimum", r.extMin)}
        </div>
        <p class="result" id="s${i}"></p></article>`).join("");
      check();
    }

    function edit(e) {
      const { i, k } = e.target.dataset;
      if (i === undefined) return;
      const r = rows[i];
      if (k === "use") r.use = e.target.checked;
      else if (k === "name" || k === "type") r[k] = e.target.value;
      else r[k] = e.target.value === "" ? null : Number(e.target.value);
      /* Once the user has corrected a value, the reading warnings no longer apply. */
      if (k !== "use" && k !== "name") r.issues = [];
      check();
    }
    $("rows").addEventListener("input", edit);
    $("rows").addEventListener("change", edit);

    /* A theory paper and its lab often read as the same name; tell them apart. */
    function uniqueNames(list) {
      const count = (name) => list.filter((r) => r.name.toLowerCase() === name.toLowerCase()).length;
      list.filter((r) => r.type.startsWith("PR") && count(r.name) > 1).forEach((r) => (r.name += " Lab"));
      const seen = {};
      list.forEach((r) => {
        const key = r.name.toLowerCase();
        seen[key] = (seen[key] || 0) + 1;
        if (seen[key] > 1) r.name += " " + seen[key];
      });
      return list;
    }

    function show(result) {
      rows = uniqueNames(result.subjects.map(toRow));
      printed = result.printed;
      previous = result.previous.map((p) => ({ ...p, use: !data.semesters[p.semester] }));
      $("review").hidden = false;
      $("target-sem").value = result.semester || "";
      $("previous").innerHTML = previous.length
        ? `<h2>Earlier semesters on this marksheet</h2>${previous.map((p, i) =>
            `<label class="check"><input type="checkbox" data-p="${i}"${p.use ? " checked" : ""}> Semester ${p.semester}: SGPA ${p.sgpa.toFixed(2)}, ${p.credits} credits${data.semesters[p.semester] ? " (replaces what is saved)" : ""}</label>`).join("")}
           <p class="muted">Saved as SGPA only. If you have a backlog there, add it on the Semester marks page.</p>`
        : "";
      render();
      $("review").scrollIntoView();
    }
    $("previous").addEventListener("change", (e) => {
      if (e.target.dataset.p !== undefined) previous[e.target.dataset.p].use = e.target.checked;
    });

    $("upload").onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      const button = e.target.querySelector("button");
      button.disabled = true;
      $("upload-error").textContent = "";
      $("review").hidden = true;
      $("saved").hidden = true;
      try {
        const kind = $("kind").value;
        const result = await Extract.read($("file").files[0], (t) => ($("progress").textContent = t), kind);
        scheme = kind === "scheme";
        if (!result.subjects.length)
          throw new Error("No subjects could be read. The image may be too blurred or small. Try a sharper, closer photo of the whole page, or add the subjects by hand on the Semester marks page.");
        show(result);
        $("progress").textContent = `Found ${result.subjects.length} subjects. Check each one before saving.` +
          "";
      } catch (err) {
        $("progress").textContent = "";
        $("upload-error").textContent = err.message || "The file could not be read.";
      } finally {
        busy = false;
        button.disabled = false;
      }
    };

    $("add-row").onclick = () => {
      rows.push(blank());
      render();
    };

    $("save").onclick = () => {
      const fail = (m) => ($("save-error").textContent = m);
      fail("");
      const n = Number($("target-sem").value);
      const used = rows.filter((r) => r.use);
      if (!n) return fail("Choose which semester this is.");
      if (!used.length) return fail("Include at least one subject.");
      if (used.some(problem)) return fail("Fix the rows marked in red first.");
      const names = used.map((r) => r.name.trim().toLowerCase());
      if (new Set(names).size !== names.length) return fail("Two subjects have the same name. Rename one.");
      if (check() === false && !confirm("The result does not match the total on your file. Save anyway?")) return;
      if (scheme && data.semesters[n] && !confirm(`Semester ${n} already has data. Its marks will be cleared. Continue?`)) return;
      if (!scheme && data.semesters[n] && !confirm(`Replace what is saved for Semester ${n}?`)) return;

      const semesters = { ...data.semesters };
      previous.filter((p) => p.use && p.semester !== n).forEach((p) => {
        semesters[p.semester] = { mode: "summary", credits: p.credits, sgpa: p.sgpa, backlogs: 0, backlogCredits: 0 };
      });
      semesters[n] = {
        mode: "subjects",
        subjects: used.map(({ name, type, credits, intMax, extMax, extMin, int, ext }) => ({
          name: name.trim(), type, credits, intMax, extMax, extMin,
          int: intMax > 0 ? int : null, ext: extMax > 0 ? ext : null, absent: false,
        })),
      };
      try {
        data.semesters = Data.clean({ ...data, semesters }, true).semesters;
      } catch (err) {
        return fail(err.message);
      }
      if (!save()) return;
      $("review").hidden = true;
      $("progress").textContent = "";
      $("upload").reset();
      $("saved").hidden = false;
      $("saved").innerHTML = `Semester ${n} saved. <a href="dashboard.html">Go to the dashboard</a> or <a href="calculator.html?sem=${n}">edit the marks</a>.`;
    };
  };
})();
