(function () {
  "use strict";
  const G = Grading;
  const page = document.body.dataset.page;
  const $ = (id) => document.getElementById(id);
  const esc = (v) =>
    String(v).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const fx = (v) => (v === null ? "–" : G.round2(v).toFixed(2));

  if (page === "login") return loginPage();

  const user = Auth.current();
  if (!user) {
    location.replace("index.html");
    return;
  }
  let data = Data.load(user.id);
  header();
  if (Data.damaged)
    alert(
      "Your saved marks could not be read. A copy was kept in this browser. Restore a backup from the dashboard before entering new marks.",
    );
  /* Another tab changed the data, or Back restored an old page: start fresh. */
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key === Data.key(user.id) || !Auth.current())
      location.reload();
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
  /* Stop the scroll wheel from silently changing a focused number. */
  document.addEventListener(
    "wheel",
    (e) => {
      if (e.target.type === "number" && e.target === document.activeElement)
        e.target.blur();
    },
    { passive: true },
  );
  ({ dashboard: dashboardPage, calculator: calculatorPage })[page]();

  function save() {
    try {
      Data.save(user.id, data);
    } catch (e) {
      alert(e.message);
    }
  }

  function header() {
    const link = (p, href, text) =>
      `<a href="${href}"${page === p ? ' aria-current="page"' : ""}>${text}</a>`;
    $("nav").innerHTML =
      `<div class="bar"><strong class="brand">GradeSphere</strong>
      <nav>${link("dashboard", "dashboard.html", "Dashboard")}${link("calculator", "calculator.html", "Enter marks")}</nav>
      <span class="who">${esc(user.name)} <button type="button" id="logout" class="ghost">Sign out</button></span></div>`;
    $("logout").onclick = () => {
      Auth.logout();
      location.href = "index.html";
    };
  }

  /* ---------- Login ---------- */
  function loginPage() {
    if (Auth.current()) {
      location.replace("dashboard.html");
      return;
    }
    let registering = false;
    const setMode = (r) => {
      registering = r;
      $("tab-in").setAttribute("aria-pressed", !r);
      $("tab-up").setAttribute("aria-pressed", r);
      $("name-field").hidden = $("confirm-field").hidden = !r;
      $("pw-hint").hidden = !r;
      $("password").autocomplete = r ? "new-password" : "current-password";
      $("submit").textContent = r ? "Create account" : "Sign in";
      $("error").textContent = "";
    };
    $("tab-in").onclick = () => setMode(false);
    $("tab-up").onclick = () => setMode(true);
    $("auth").onsubmit = async (e) => {
      e.preventDefault();
      $("error").textContent = "";
      $("submit").disabled = true;
      try {
        if (registering) {
          if ($("password").value !== $("confirm").value)
            throw new Error("Passwords do not match.");
          await Auth.register(
            $("prn").value,
            $("name").value,
            $("password").value,
          );
        } else {
          await Auth.login($("prn").value, $("password").value);
        }
        location.href = "dashboard.html";
      } catch (err) {
        $("error").textContent = err.message;
        $("submit").disabled = false;
      }
    };
    setMode(false);
  }

  /* ---------- Semester 6 ---------- */
  function current() {
    const list = Scheme.subjects(data.electives, data.marks);
    const r = G.semesterResult({ mode: "subjects", subjects: list });
    return { list, r };
  }
  function creditsText(r) {
    return `${r.gradedCredits} of ${r.credits} credits entered${r.backlogs ? ` · ${r.backlogs} backlog` : ""}`;
  }

  /* ---------- Dashboard ---------- */
  function dashboardPage() {
    function render() {
      const { list, r } = current();
      const graded = list.map((s) => ({ s, g: G.gradeSubject(s) }));
      const obtained = graded.reduce(
        (t, x) => t + ((x.g && x.g.total) || 0),
        0,
      );
      const outOf = graded.reduce(
        (t, x) => t + (x.g ? G.TABLES[x.s.type].max : 0),
        0,
      );
      const tile = (label, value, note) =>
        `<div class="card tile"><span>${label}</span><b>${value}</b><small>${note}</small></div>`;
      $("tiles").innerHTML =
        tile(r.complete ? "SGPA" : "SGPA so far", fx(r.sgpa), creditsText(r)) +
        tile("Marks", G.round2(obtained), `out of ${outOf} entered`) +
        tile("Credits earned", r.earnedCredits, `of ${r.credits}`) +
        tile(
          "Backlogs",
          r.backlogs,
          r.backlogs ? "Subjects with F or AB" : "None recorded",
        );

      $("chart").innerHTML = graded
        .map(({ s, g }) => {
          const value = g ? `${g.grade} · ${g.gp}` : "–";
          return `<div class="hbar" title="${esc(s.name)}: ${g ? "grade point " + g.gp : "not entered"}">
            <span>${esc(s.name)}</span>
            <div class="track"><div style="width:${g ? g.gp * 10 : 0}%"></div></div>
            <b class="${g && !g.gp ? "err" : ""}">${value}</b></div>`;
        })
        .join("");

      $("results").innerHTML =
        `<thead><tr><th>Code</th><th>Course</th><th>Cr</th><th>Marks</th><th>Grade</th><th>GP</th></tr></thead><tbody>${graded
          .map(
            ({ s, g }) =>
              `<tr><td>${s.code}</td><td>${esc(s.name)}</td><td>${s.credits}</td><td>${g && g.total !== null ? g.total + "/" + G.TABLES[s.type].max : "–"}</td><td>${g ? g.grade : "–"}</td><td>${g ? g.gp : "–"}</td></tr>`,
          )
          .join("")}</tbody>`;
    }

    $("export").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      a.download = "gradesphere-sem6-backup.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $("import").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const next = Data.clean(JSON.parse(await file.text()), true);
        if (
          !Object.keys(data.marks).length ||
          confirm("Replace your saved marks with this backup?")
        ) {
          data = next;
          save();
          render();
        }
      } catch (err) {
        alert(
          err instanceof SyntaxError
            ? "This file is not valid JSON."
            : err.message,
        );
      }
      e.target.value = "";
    };
    $("clear").onclick = () => {
      if (!confirm("Clear all your Semester 6 marks?")) return;
      data = Data.blank();
      save();
      render();
    };
    $("delete-account").onsubmit = async (e) => {
      e.preventDefault();
      $("delete-error").textContent = "";
      if (
        !confirm(
          "Delete your account and all saved marks? This cannot be undone.",
        )
      )
        return;
      try {
        await Auth.deleteAccount($("delete-password").value);
        location.href = "index.html";
      } catch (err) {
        $("delete-error").textContent = "Wrong password. Nothing was deleted.";
      }
    };
    render();
  }

  /* ---------- Marks entry ---------- */
  function calculatorPage() {
    $("electives").innerHTML = Object.entries(Scheme.ELECTIVES)
      .map(
        ([group, e]) =>
          `<label>${e.label}<select data-group="${group}"><option value="">Choose…</option>${Object.entries(
            e.options,
          )
            .map(([v, name]) => `<option value="${v}">${name}</option>`)
            .join("")}</select></label>`,
      )
      .join("");
    $("electives")
      .querySelectorAll("select")
      .forEach((el) => {
        el.value = data.electives[el.dataset.group] || "";
        el.onchange = () => {
          if (el.value) data.electives[el.dataset.group] = el.value;
          else delete data.electives[el.dataset.group];
          save();
          render();
        };
      });
    $("target").value = data.target;
    $("target").oninput = () => {
      const t = Number($("target").value);
      const ok = t >= 5 && t <= 10;
      $("target").setAttribute("aria-invalid", !ok);
      if (ok) {
        data.target = t;
        save();
        summary();
      } else {
        $("need").textContent = "Target SGPA must be between 5 and 10.";
      }
    };

    let list = [];
    function render() {
      list = current().list;
      $("list").innerHTML = list
        .map((s, i) => {
          const field = (k, label, max) =>
            `<label>${label} (max ${max})<input type="number" inputmode="decimal" step="any" min="0" max="${max}" data-i="${i}" data-k="${k}" value="${s[k] === null ? "" : s[k]}"${s.absent ? " disabled" : ""}></label>`;
          const info = `<p class="muted">${s.code} · ${s.credits} credit${s.credits === 1 ? "" : "s"} · ${G.TABLES[s.type].max} marks${s.extMin ? ` · end-sem minimum ${s.extMin}` : ""}</p>`;
          return `<article class="card subject"><h3>${esc(s.name)}</h3>${info}${
            s.pending
              ? '<p class="note">Choose this elective above to enter marks.</p>'
              : `<div class="fields">${field("int", "Internal", s.intMax)}${field("ext", "End-sem", s.extMax)}
              <label class="check"><input type="checkbox" data-i="${i}" data-k="absent"${s.absent ? " checked" : ""}> Absent</label></div>
              <p class="result" id="r${i}" aria-live="polite"></p>`
          }</article>`;
        })
        .join("");
      summary();
    }

    function summary() {
      list.forEach((s, i) => {
        const el = $("r" + i);
        if (!el) return;
        const g = G.gradeSubject(s);
        const field = (k) =>
          document.querySelector(`input[data-i="${i}"][data-k="${k}"]`);
        const notNumber = (k) => field(k).validity.badInput;
        const bad = (k) =>
          notNumber(k) || (s[k] !== null && (s[k] < 0 || s[k] > s[k + "Max"]));
        ["int", "ext"].forEach((k) =>
          field(k).setAttribute("aria-invalid", !s.absent && bad(k)),
        );
        if (!s.absent && (notNumber("int") || notNumber("ext"))) {
          el.innerHTML = '<span class="err">Enter a number</span>';
        } else if (g) {
          el.innerHTML = `${g.total === null ? "" : `Total <b>${g.total}/${G.TABLES[s.type].max}</b> · `}<span class="badge${g.gp ? "" : " fail"}">${g.grade} · GP ${g.gp}</span> ${g.reason ? `<span class="muted">${g.reason}</span>` : ""}`;
        } else if (bad("int") || bad("ext")) {
          el.innerHTML = '<span class="err">Marks are out of range</span>';
        } else {
          const need = [10, 9, 8, 5]
            .map((gp) => {
              const v = G.externalNeeded(s, gp);
              return v === null ? null : `GP ${gp}: <b>${v}</b>`;
            })
            .filter(Boolean);
          el.innerHTML =
            s.int !== null && need.length
              ? "End-sem needed → " + need.join(" · ")
              : '<span class="muted">Enter marks</span>';
        }
      });

      const r = G.semesterResult({ mode: "subjects", subjects: list });
      $("sgpa").textContent = fx(r.sgpa);
      $("sgpa-label").textContent = r.complete ? "SGPA" : "SGPA so far";
      $("progress").textContent = creditsText(r);
      let msg = "";
      if (r.gradedCredits) {
        const t = data.target,
          rest = r.credits - r.gradedCredits,
          need = t * r.credits - r.points;
        if (!rest)
          msg =
            r.sgpa >= t - 1e-9
              ? `Meets your ${t} target.`
              : `${fx(t - r.sgpa)} short of your ${t} target.`;
        else if (need > rest * 10 + 1e-9)
          msg = `${t} is out of reach for this semester.`;
        else
          msg = `For ${t}: average GP ${fx(Math.max(need / rest, 0))} on the remaining ${rest} credits.`;
      }
      $("need").textContent = msg;
    }

    $("list").addEventListener("input", (e) => {
      const { i, k } = e.target.dataset;
      if (!k) return;
      const s = list[i];
      if (k === "absent") s.absent = e.target.checked;
      else s[k] = e.target.value === "" ? null : Number(e.target.value);
      data.marks[s.key] = { int: s.int, ext: s.ext, absent: s.absent };
      save();
      if (k === "absent") render();
      else summary();
    });
    render();
  }
})();
