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

  /* "Show password" reveals every password box in the same form. */
  document.addEventListener("change", (e) => {
    if (!e.target.matches("[data-show-password]")) return;
    e.target.form
      .querySelectorAll("input[data-password]")
      .forEach((i) => (i.type = e.target.checked ? "text" : "password"));
  });

  const branchOf = (id) => Branches.find((b) => b.id === id);
  const branchOptions = () =>
    `<option value="">Choose your branch</option>${Branches.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}`;

  if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("sw.js").catch(() => {});

  if (page === "login") return loginPage();

  const user = Auth.current();
  if (!user) {
    location.replace("index.html");
    return;
  }
  let data = Data.load(user.id);
  /* Holds the saved data while what-if mode is on; nothing is written meanwhile. */
  let saved = null;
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
  ({
    dashboard: dashboardPage,
    calculator: calculatorPage,
    history: historyPage,
    account: accountPage,
    import: () =>
      ImportPage({
        data,
        save() {
          try {
            Data.save(user.id, data);
            return true;
          } catch (e) {
            alert(e.message);
            return false;
          }
        },
      }),
  })[page]();

  function save() {
    if (saved) return;
    try {
      Data.save(user.id, data);
    } catch (e) {
      alert(e.message);
    }
  }

  function header() {
    const link = (p, href, text) =>
      `<a href="${href}"${page === p ? ' aria-current="page"' : ""}>${text}</a>`;
    const issue = (title, text) =>
      `<a href="https://github.com/tikeshwar-web/GradeSphere/issues/new?title=${title}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    $("nav").innerHTML =
      `<div class="bar"><button type="button" id="menu-open" class="ghost" aria-haspopup="dialog">&#9776; Menu</button>
      <strong class="brand">GradeSphere</strong>
      <nav>${link("dashboard", "dashboard.html", "Dashboard")}${link("calculator", "calculator.html", "Semester marks")}${link("import", "import.html", "Import")}${link("history", "history.html", "History")}</nav></div>
      <dialog id="sidebar" class="sidebar" aria-label="Menu">
        <div class="row-between"><strong class="who">${esc(user.name)}</strong><button type="button" id="menu-close" class="ghost" aria-label="Close menu">&#10005;</button></div>
        <p class="muted who">@${esc(user.id.toLowerCase())}</p>
        <a href="account.html#profile-card">Profile</a>
        <a href="account.html#password">Change password</a>
        <a href="account.html#delete">Delete account</a>
        <hr>
        ${issue("Bug%3A%20", "Report a bug")}
        ${issue("Feedback%3A%20", "Give feedback")}
        <hr>
        <button type="button" id="logout" class="ghost">Sign out</button>
      </dialog>`;
    const sidebar = $("sidebar");
    $("menu-open").onclick = () => sidebar.showModal();
    $("menu-close").onclick = () => sidebar.close();
    /* A click on the dimmed area or on a link closes the menu. */
    sidebar.onclick = (e) => {
      if (e.target.closest("a")) return sidebar.close();
      const box = sidebar.getBoundingClientRect();
      if (e.target === sidebar && e.clientX > box.right) sidebar.close();
    };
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
    $("branch").innerHTML = branchOptions();
    const setMode = (r) => {
      registering = r;
      $("tab-in").setAttribute("aria-pressed", !r);
      $("tab-up").setAttribute("aria-pressed", r);
      $("name-field").hidden = $("confirm-field").hidden = !r;
      $("pw-hint").hidden = !r;
      $("branch-field").hidden = !r;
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
            $("username").value,
            $("name").value,
            $("password").value, $("branch").value);
        } else {
          await Auth.login($("username").value, $("password").value);
        }
        location.href = "dashboard.html";
      } catch (err) {
        $("error").textContent = err.message;
        $("submit").disabled = false;
      }
    };
    setMode(false);
  }

  /* ---------- Account ---------- */
  function accountPage() {
    $("profile-name").value = user.name;
    $("profile-username").value = user.id.toLowerCase();
    $("profile-branch").innerHTML = branchOptions();
    $("profile-branch").value = branchOf(user.branch) ? user.branch : "";
    $("profile").onsubmit = (e) => {
      e.preventDefault();
      const message = $("profile-message");
      try {
        Object.assign(
          user,
          Auth.updateProfile($("profile-name").value, $("profile-branch").value),
        );
        header();
        $("profile-name").value = user.name;
        message.className = "muted";
        message.textContent = "Profile saved.";
      } catch (err) {
        message.className = "err";
        message.textContent = err.message;
      }
    };
    $("change-password").onsubmit = async (e) => {
      e.preventDefault();
      const message = $("password-message");
      const button = e.target.querySelector("button");
      message.className = "err";
      message.textContent = "";
      if ($("new-password").value !== $("confirm-password").value) {
        message.textContent = "New passwords do not match.";
        return;
      }
      button.disabled = true;
      try {
        await Auth.changePassword($("old-password").value, $("new-password").value);
        e.target.reset();
        e.target
          .querySelectorAll("input:not([type=checkbox])")
          .forEach((i) => (i.type = "password"));
        message.className = "muted";
        message.textContent = "Password changed.";
      } catch (err) {
        message.textContent = err.message;
      }
      button.disabled = false;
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
  }

  /* ---------- Dashboard ---------- */
  function dashboardPage() {
    const branch = branchOf(user.branch);
    $("branch-line").innerHTML = branch
      ? esc(branch.name)
      : 'Branch not set. <a href="account.html#profile-card">Choose your branch</a>';
    /* Credits typed for future semesters; kept only while the page is open. */
    const planned = {};

    function goalPlanner(c) {
      const done = new Set(c.series.map((s) => s.n));
      const left = [1, 2, 3, 4, 5, 6, 7, 8].filter((n) => !done.has(n));
      const usual = c.series.length
        ? Math.round((c.credits / c.series.length) * 2) / 2
        : 20;
      $("goal-card").hidden = !left.length;
      if (!left.length) return;
      $("goal").value = data.goal === undefined ? "" : data.goal;
      $("goal-credits").innerHTML = left
        .map((n) => {
          const sem = data.semesters[n];
          const known = sem ? G.semesterResult(sem).credits : usual;
          return `<label>Semester ${n}<input type="number" inputmode="decimal" min="0" max="40" step="0.5" data-n="${n}" value="${planned[n] ?? known}"></label>`;
        })
        .join("");
      goalResult(c);
    }

    function goalResult(c) {
      const out = $("goal-result");
      const goal = Number($("goal").value);
      const credits = [...$("goal-credits").querySelectorAll("input")].map((i) =>
        i.validity.badInput ? NaN : Number(i.value),
      );
      if ($("goal").value === "" || !(goal >= 0 && goal <= 10)) {
        out.textContent = "Enter a goal CGPA from 0 to 10.";
        return;
      }
      if (!credits.every((v) => v >= 0 && v <= 40)) {
        out.textContent = "Credits must be 0 to 40 for each semester.";
        return;
      }
      const total = credits.reduce((a, b) => a + b, 0);
      const plan = G.planGoal(c, goal, total);
      if (!plan) {
        out.textContent = "Enter the credits of at least one remaining semester.";
        return;
      }
      if (plan.need > 10 + 1e-9)
        out.textContent = `${goal} is out of reach. The highest CGPA still possible is ${fx(plan.highest)}.`;
      else if (plan.need <= 0)
        out.textContent = `${goal} is already secured, even with no further grade points.`;
      else
        out.textContent = `To finish at ${goal}, you need an average SGPA of ${(Math.ceil(plan.need * 100 - 1e-6) / 100).toFixed(2)} over the remaining ${total} credits.`;
      if (c.backlogs)
        out.textContent += " This assumes your current backlogs are not cleared.";
    }

    function backlogTracker() {
      const b = G.backlogList(data.semesters);
      const row = ({ n, i, subject: s, result: g }) => {
        const head = `<b>${esc(s.name)}</b><p class="muted">Semester ${n} · ${s.credits} credits · ${g.grade}${g.reason ? " · " + g.reason : ""}</p>`;
        const edit = `<a href="calculator.html?sem=${n}">Edit marks</a>`;
        if (s.intMax > 0 && (s.int === null || s.int < 0 || s.int > s.intMax))
          return `<li>${head}<p class="muted">Internal marks are missing. ${edit}</p></li>`;
        if (!(s.extMax > 0) || G.externalNeeded(s, 5) === null)
          return `<li>${head}<p class="muted">Cannot be cleared by the external exam alone. ${edit}</p></li>`;
        return `<li>${head}<form class="actions" data-n="${n}" data-i="${i}" novalidate>
          <label>Re-exam external (need ${G.externalNeeded(s, 5)} of ${s.extMax})<input type="number" inputmode="decimal" step="any" min="0" max="${s.extMax}"></label>
          <button type="submit">Mark cleared</button></form><p class="err" role="alert"></p></li>`;
      };
      const parts = [];
      if (b.open.length)
        parts.push(`<ul class="backlogs">${b.open.map(row).join("")}</ul>`);
      for (const s of b.summary)
        parts.push(
          `<p class="note">Semester ${s.n}: ${s.count} backlog (${s.credits} credits), saved as SGPA only. After clearing, <a href="calculator.html?sem=${s.n}">update its SGPA and backlog count</a>.</p>`,
        );
      if (!parts.length) parts.push('<p class="muted">No open backlogs.</p>');
      if (b.cleared.length)
        parts.push(
          `<details><summary>Cleared (${b.cleared.length})</summary><ul class="backlogs">${b.cleared.map((x) => `<li><b>${esc(x.subject.name)}</b><p class="muted">Semester ${x.n} · ${x.result.grade} · GP ${x.result.gp}</p></li>`).join("")}</ul></details>`,
        );
      $("backlogs").innerHTML = parts.join("");
    }

    function subjectInsights() {
      const x = G.insights(data.semesters);
      if (x.count < 2) {
        $("insights").innerHTML =
          '<p class="muted">Enter marks for at least two subjects to see insights.</p>';
        return;
      }
      const pc = (v) => (v === null ? "–" : v.toFixed(1) + "%");
      const list = (title, items) =>
        `<div><h3>${title}</h3><ul class="backlogs">${items.map((m) => `<li>${esc(m.subject.name)}<p class="muted">Semester ${m.n} · ${pc(m.percent)} · ${m.result.grade}</p></li>`).join("")}</ul></div>`;
      $("insights").innerHTML =
        `<div class="columns">${list("Strongest", x.strongest)}${list("Weakest", x.weakest)}</div>
        <table><thead><tr><th>Average marks</th><th>Score</th></tr></thead><tbody>
        <tr><td>Theory subjects</td><td>${pc(x.theory)}</td></tr>
        <tr><td>Practical subjects</td><td>${pc(x.practical)}</td></tr>
        <tr><td>Internal marks</td><td>${pc(x.internal)}</td></tr>
        <tr><td>External marks</td><td>${pc(x.external)}</td></tr></tbody></table>`;
    }

    function render() {
      const c = G.cumulative(data.semesters);
      subjectInsights();
      goalPlanner(c);
      backlogTracker();
      const last = c.series[c.series.length - 1];
      const tile = (label, value, note) =>
        `<div class="card tile"><span>${label}</span><b>${value}</b><small>${note || "&nbsp;"}</small></div>`;
      $("tiles").innerHTML =
        tile(
          "CGPA",
          fx(c.cgpa),
          c.cgpa === null
            ? "No completed semester"
            : c.backlogs
              ? "Class on hold: backlog"
              : G.classOf(c.cgpa),
        ) +
        tile(
          "Percentage",
          c.cgpa === null ? "–" : G.percentage(c.cgpa).toFixed(1) + "%",
          "CGPA × 10",
        ) +
        tile(
          "Latest SGPA",
          last ? fx(last.sgpa) : "–",
          last ? "Semester " + last.n : "",
        ) +
        tile(
          "Credits earned",
          c.earnedCredits,
          `${c.series.length} of 8 semesters`,
        ) +
        tile(
          "Backlogs",
          c.backlogs,
          c.backlogs ? "Subjects with F or AB" : "None recorded",
        );

      const open = Object.keys(data.semesters).filter(
        (n) => !G.semesterResult(data.semesters[n]).complete,
      );
      $("pending").innerHTML = open
        .map((n) => {
          const r = G.semesterResult(data.semesters[n]);
          return `<p class="note">Semester ${n} is in progress (${r.gradedCredits} of ${r.credits} credits entered${r.sgpa === null ? "" : ", SGPA so far " + fx(r.sgpa)}). It joins your CGPA once every subject has marks. <a href="calculator.html?sem=${n}">Continue</a></p>`;
        })
        .join("");

      $("chart-card").hidden = !c.series.length;
      $("empty").hidden = c.series.length > 0 || open.length > 0;
      if (c.series.length) {
        chart(c.series);
        $("trend").innerHTML =
          `<thead><tr><th>Semester</th><th>Credits</th><th>SGPA</th><th>CGPA</th><th>Backlogs</th></tr></thead><tbody>${c.series
            .map(
              (s) =>
                `<tr><td>${s.n}</td><td>${s.credits}</td><td>${fx(s.sgpa)}</td><td>${fx(s.cgpa)}</td><td>${s.backlogs}</td></tr>`,
            )
            .join("")}</tbody>`;
      }
    }

    function chart(series) {
      const box = $("chart");
      const W = Math.max(box.clientWidth, 280),
        H = 260,
        L = 30,
        R = 44,
        T = 12,
        B = 28;
      const step = (W - L - R) / series.length;
      const x = (i) => L + step * (i + 0.5);
      const y = (v) => T + (H - T - B) * (1 - v / 10);
      const bw = Math.min(28, step * 0.5);
      const grid = [0, 2, 4, 6, 8, 10]
        .map(
          (v) =>
            `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`,
        )
        .join("");
      const bars = series
        .map((s, i) => {
          const h = y(0) - y(s.sgpa),
            r = Math.min(4, h);
          return `<path class="bar-s" d="M${x(i) - bw / 2},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z"/><text x="${x(i)}" y="${H - 8}" text-anchor="middle">${step < 44 ? "S" + s.n : "Sem " + s.n}</text>`;
        })
        .join("");
      const line =
        `<polyline class="line-c" points="${series.map((s, i) => x(i) + "," + y(s.cgpa)).join(" ")}"/>` +
        series
          .map(
            (s, i) =>
              `<circle class="dot-c" cx="${x(i)}" cy="${y(s.cgpa)}" r="5"/>`,
          )
          .join("");
      const n = series.length - 1;
      const endLabel = `<text class="end" x="${x(n) + bw / 2 + 6}" y="${y(series[n].cgpa) + 4}">${fx(series[n].cgpa)}</text>`;
      const hits = series
        .map(
          (s, i) =>
            `<rect class="hit" data-i="${i}" tabindex="0" x="${L + step * i}" y="${T}" width="${step}" height="${H - T - B}" aria-label="Semester ${s.n}: SGPA ${fx(s.sgpa)}, CGPA ${fx(s.cgpa)}"/>`,
        )
        .join("");
      box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="SGPA and CGPA by semester">${grid}${bars}${line}${endLabel}${hits}</svg><div class="tip" hidden></div>`;
      const tip = box.querySelector(".tip");
      box.querySelectorAll(".hit").forEach((el) => {
        const show = () => {
          const i = +el.dataset.i,
            s = series[i];
          tip.innerHTML = `<b>Semester ${s.n}</b><br>SGPA ${fx(s.sgpa)}<br>CGPA ${fx(s.cgpa)}`;
          tip.hidden = false;
          tip.style.left =
            Math.min(
              Math.max(x(i) - tip.offsetWidth / 2, 0),
              W - tip.offsetWidth,
            ) + "px";
        };
        const hide = () => {
          tip.hidden = true;
        };
        el.onpointerenter = el.onfocus = el.onclick = show;
        el.onpointerleave = el.onblur = hide;
      });
    }

    $("goal").oninput = () => {
      const v = $("goal").value,
        goal = Number(v);
      if (v !== "" && goal >= 0 && goal <= 10) {
        data.goal = goal;
        save();
      }
      goalResult(G.cumulative(data.semesters));
    };
    $("goal-credits").oninput = (e) => {
      planned[e.target.dataset.n] = e.target.value;
      goalResult(G.cumulative(data.semesters));
    };
    $("backlogs").onsubmit = (e) => {
      e.preventDefault();
      const { n, i } = e.target.dataset;
      const subject = data.semesters[n].subjects[i];
      const input = e.target.querySelector("input");
      const ext = Number(input.value);
      const next = { ...subject, ext, absent: false, cleared: true };
      const g =
        input.value !== "" && ext >= 0 && ext <= subject.extMax
          ? G.gradeSubject(next)
          : null;
      if (!g || !g.gp) {
        e.target.nextElementSibling.textContent = g
          ? "These marks do not pass yet. Nothing was changed."
          : `Enter external marks from 0 to ${subject.extMax}.`;
        return;
      }
      if (
        !confirm(
          `Replace the old result of ${subject.name} with ${g.grade} (external ${ext})?`,
        )
      )
        return;
      data.semesters[n].subjects[i] = next;
      save();
      render();
    };

    $("export").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      a.download = "gradesphere-backup.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $("import").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const next = Data.clean(JSON.parse(await file.text()), true);
        if (
          !Object.keys(data.semesters).length ||
          confirm("Replace all your saved semesters with this backup?")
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
    window.addEventListener("resize", render);
    render();
  }

  /* ---------- Semester setup and marks entry ---------- */
  function calculatorPage() {
    /* Sem 5 CSE subject list, taken from the team's earlier Sem 5 calculator. */
    const make = (name, type, credits, split) => {
      const [intMax, extMax, extMin] = split || G.TABLES[type].split;
      return {
        name,
        type,
        credits,
        intMax,
        extMax,
        extMin,
        int: null,
        ext: null,
        absent: false,
      };
    };
    const sem5 = () => [
      ...[
        "Computer Networks",
        "Operating System",
        "DBMS",
        "Data Warehousing & Mining",
        "Fundamentals of Programmable Systems",
      ].map((n) => make(n, "TH100", 3)),
      ...["DBMS Lab", "DWM Lab", "FPS Lab"].map((n) => make(n, "PR50", 1)),
      make("Road Safety & Traffic Management (OE)", "TH50", 2),
    ];

    let n = Number(new URLSearchParams(location.search).get("sem"));
    if (!(n >= 1 && n <= 8 && Number.isInteger(n)))
      n = Math.max(1, ...Object.keys(data.semesters).map(Number));
    $("sem").innerHTML = [1, 2, 3, 4, 5, 6, 7, 8]
      .map(
        (i) =>
          `<option value="${i}">Semester ${i}${data.semesters[i] ? " (saved)" : ""}</option>`,
      )
      .join("");
    $("sem").value = n;
    history.replaceState(null, "", "calculator.html?sem=" + n);
    $("sem").onchange = () => {
      location.href = "calculator.html?sem=" + $("sem").value;
    };
    $("type").innerHTML = Object.entries(G.TABLES)
      .map(([k, t]) => `<option value="${k}">${t.label}</option>`)
      .join("");
    $("target").value = data.target;

    const fillSplit = () => {
      const [a, b, c] = G.TABLES[$("type").value].split;
      $("intMax").value = a;
      $("extMax").value = b;
      $("extMin").value = c;
    };
    $("type").onchange = fillSplit;
    fillSplit();

    const current = () => data.semesters[n];
    const subjects = () =>
      current() && current().mode === "subjects" ? current().subjects : [];

    $("add").onsubmit = (e) => {
      e.preventDefault();
      const type = $("type").value,
        max = G.TABLES[type].max;
      const s = make(
        $("sname").value.trim(),
        type,
        Number($("credits").value),
        [
          Number($("intMax").value),
          Number($("extMax").value),
          Number($("extMin").value),
        ],
      );
      let err = "";
      if (!s.name) err = "Enter a subject name.";
      else if (
        subjects().some((x) => x.name.toLowerCase() === s.name.toLowerCase())
      )
        err = "This subject is already in the semester.";
      else if (!(s.credits > 0 && s.credits <= 10 && s.credits % 0.5 === 0))
        err = "Credits must be 0.5 to 10, in steps of 0.5.";
      else if (!(s.intMax >= 0 && s.extMax >= 0 && s.intMax + s.extMax === max))
        err = `Internal max + external max must equal ${max}.`;
      else if (!(s.extMin >= 0 && s.extMin <= s.extMax))
        err = "External minimum cannot exceed external max.";
      $("add-error").textContent = err;
      if (err) return;
      if (
        current() &&
        current().mode === "summary" &&
        !confirm("Replace the saved SGPA-only result with subject marks?")
      )
        return;
      data.semesters[n] = { mode: "subjects", subjects: [...subjects(), s] };
      save();
      render();
      $("sname").value = "";
      $("sname").focus();
    };

    $("template").onclick = () => {
      data.semesters[n] = { mode: "subjects", subjects: sem5() };
      save();
      render();
    };

    $("quick").onsubmit = (e) => {
      e.preventDefault();
      const credits = Number($("qcredits").value),
        sgpa = Number($("qsgpa").value),
        backlogs = Number($("qbacklogs").value),
        backlogCredits = Number($("qbcredits").value);
      if (
        !(credits > 0 && credits <= 40) ||
        $("qsgpa").value === "" ||
        !(sgpa >= 0 && sgpa <= 10)
      ) {
        $("quick-error").textContent =
          "Enter total credits (1 to 40) and an SGPA from 0 to 10.";
        return;
      }
      if (
        !Number.isInteger(backlogs) ||
        !(backlogs >= 0 && backlogs <= 15) ||
        !(backlogCredits >= 0 && backlogCredits <= credits) ||
        backlogs > 0 !== backlogCredits > 0
      ) {
        $("quick-error").textContent =
          "For backlogs, give both the number of subjects and their credits.";
        return;
      }
      if (
        subjects().length &&
        !confirm(
          "Replace the subject marks of this semester with just an SGPA?",
        )
      )
        return;
      $("quick-error").textContent = "";
      data.semesters[n] = {
        mode: "summary",
        credits,
        sgpa,
        backlogs,
        backlogCredits,
      };
      save();
      render();
    };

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

    $("trial").checked = false; /* Browsers may restore it on reload. */
    $("trial").onchange = () => {
      if ($("trial").checked) saved = structuredClone(data);
      else {
        data = saved;
        saved = null;
        $("target").value = data.target;
      }
      render();
    };

    function trialResult() {
      $("trial-result").hidden = !saved;
      if (!saved) return;
      const now = G.cumulative(saved.semesters).cgpa;
      const then = G.cumulative(data.semesters).cgpa;
      const r = G.semesterResult(current());
      const before = G.semesterResult(saved.semesters[n]);
      $("trial-result").textContent =
        `Nothing here is saved. SGPA ${fx(r.sgpa)} (saved ${fx(before.sgpa)}). ` +
        (r.complete
          ? `CGPA ${fx(then)} (saved ${fx(now)}).`
          : "Enter marks for every subject to see the CGPA effect.");
    }

    function render() {
      const sem = current(),
        list = subjects();
      $("trial-card").hidden = !list.length;
      $("add-card").hidden = !!saved;
      $("template").hidden = !(
        n === 5 &&
        !sem &&
        user.branch === "cse"
      );
      $("qcredits").value = sem && sem.mode === "summary" ? sem.credits : "";
      $("qsgpa").value = sem && sem.mode === "summary" ? sem.sgpa : "";
      const summaryOnly = sem && sem.mode === "summary";
      $("qbacklogs").value = summaryOnly ? sem.backlogs || 0 : 0;
      $("qbcredits").value = summaryOnly ? sem.backlogCredits || 0 : 0;
      [...$("sem").options].forEach((o) => {
        o.textContent = `Semester ${o.value}${data.semesters[o.value] ? " (saved)" : ""}`;
      });
      $("list").innerHTML = list.length
        ? list
            .map((s, i) => {
              const field = (key, label, max) =>
                max > 0
                  ? `<label>${label} (max ${max})<input type="number" inputmode="decimal" step="any" min="0" max="${max}" data-i="${i}" data-k="${key}" value="${s[key] === null ? "" : s[key]}"${s.absent ? " disabled" : ""}></label>`
                  : "";
              return `<article class="card subject">
          <div class="row-between"><h3>${esc(s.name)}</h3><button type="button" class="ghost danger" data-del="${i}" aria-label="Remove ${esc(s.name)}"${saved ? " hidden" : ""}>Remove</button></div>
          <p class="muted">${G.TABLES[s.type].label} · ${s.credits} credit${s.credits === 1 ? "" : "s"}</p>
          <div class="fields">${field("int", "Internal", s.intMax)}${field("ext", "External", s.extMax)}
            <label class="check"><input type="checkbox" data-i="${i}" data-k="absent"${s.absent ? " checked" : ""}> Absent</label></div>
          <p class="result" id="r${i}" aria-live="polite"></p>
          ${s.extMax > 0 ? `<details><summary>Marks needed for each grade</summary><div class="scroll" id="g${i}"></div></details>` : ""}</article>`;
            })
            .join("")
        : `<p class="note">${sem ? "This semester is saved as SGPA only." : "No subjects yet. Add them above."}</p>`;
      summary();
    }

    function gradeTable(s) {
      if (s.intMax > 0 && (s.int === null || s.int < 0 || s.int > s.intMax))
        return '<p class="muted">Enter valid internal marks first.</p>';
      const rows = G.TABLES[s.type].bands
        .map((b) => {
          const v = G.externalNeeded(s, b.gp);
          return `<tr><td>${b.grade}</td><td>${b.gp}</td><td>${v === null ? "Not possible" : `${v} of ${s.extMax}`}</td></tr>`;
        })
        .join("");
      return `<table><thead><tr><th>Grade</th><th>GP</th><th>External needed</th></tr></thead><tbody>${rows}</tbody></table>`;
    }

    function summary() {
      const sem = current();
      subjects().forEach((s, i) => {
        const g = G.gradeSubject(s),
          el = $("r" + i);
        const field = (k) =>
          document.querySelector(`input[data-i="${i}"][data-k="${k}"]`);
        const notNumber = (k) => !!field(k) && field(k).validity.badInput;
        const bad = (k) =>
          notNumber(k) ||
          (s[k + "Max"] > 0 &&
            s[k] !== null &&
            (s[k] < 0 || s[k] > s[k + "Max"]));
        ["int", "ext"].forEach((k) => {
          const input = document.querySelector(
            `input[data-i="${i}"][data-k="${k}"]`,
          );
          if (input) input.setAttribute("aria-invalid", bad(k) && !s.absent);
        });
        if ($("g" + i)) $("g" + i).innerHTML = gradeTable(s);
        if (g) {
          el.innerHTML = `${g.total === null ? "" : `Total <b>${g.total}/${G.TABLES[s.type].max}</b> · `}<span class="badge${g.gp ? "" : " fail"}">${g.grade} · GP ${g.gp}</span> ${g.reason ? `<span class="muted">${g.reason}</span>` : ""}`;
        } else if (notNumber("int") || notNumber("ext")) {
          el.innerHTML = '<span class="err">Enter a number</span>';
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
            need.length && (s.intMax === 0 || s.int !== null)
              ? "External needed → " + need.join(" · ")
              : s.int !== null && s.ext === null && s.extMax > 0
                ? '<span class="err">Cannot pass with these internal marks</span>'
                : '<span class="muted">Enter marks</span>';
        }
      });

      const r = sem ? G.semesterResult(sem) : null;
      $("sgpa").textContent = r ? fx(r.sgpa) : "–";
      $("sgpa-label").textContent = r && r.complete ? "SGPA" : "SGPA so far";
      $("progress").textContent = r
        ? `${r.gradedCredits} of ${r.credits} credits entered${r.backlogs ? ` · ${r.backlogs} backlog` : ""}`
        : "Set up your subjects to begin";

      let msg = "";
      if (r && r.gradedCredits) {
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
      trialResult();
    }

    $("list").addEventListener("input", (e) => {
      const { i, k } = e.target.dataset;
      if (!k) return;
      const s = current().subjects[i];
      if (k === "absent") {
        s.absent = e.target.checked;
        save();
        render();
        return;
      }
      s[k] = e.target.value === "" ? null : Number(e.target.value);
      save();
      summary();
    });
    $("list").addEventListener("click", (e) => {
      const i = e.target.dataset.del;
      if (
        i === undefined ||
        !confirm(`Remove ${current().subjects[i].name} and its marks?`)
      )
        return;
      current().subjects.splice(Number(i), 1);
      if (!current().subjects.length) delete data.semesters[n];
      save();
      render();
    });
    render();
  }

  /* ---------- History ---------- */
  function historyPage() {
    function render() {
      const keys = Object.keys(data.semesters)
        .map(Number)
        .sort((a, b) => a - b);
      $("history").innerHTML = keys.length
        ? keys
            .map((n) => {
              const sem = data.semesters[n],
                r = G.semesterResult(sem);
              const rows =
                sem.mode === "subjects"
                  ? sem.subjects
                      .map((s) => {
                        const g = G.gradeSubject(s);
                        return `<tr><td>${esc(s.name)}</td><td>${s.credits}</td><td>${g && g.total !== null ? g.total + "/" + G.TABLES[s.type].max : "–"}</td><td>${g ? g.grade : "–"}</td><td>${g ? g.gp : "–"}</td></tr>`;
                      })
                      .join("")
                  : "";
              return `<article class="card">
          <div class="row-between"><h2>Semester ${n}</h2><b class="score">${fx(r.sgpa)}</b></div>
          <p class="muted">${r.complete ? "SGPA" : "In progress"} · ${r.credits} credits${r.backlogs ? ` · ${r.backlogs} backlog` : ""}</p>
          ${rows ? `<details><summary>Subject results</summary><div class="scroll"><table><thead><tr><th>Subject</th><th>Cr</th><th>Marks</th><th>Grade</th><th>GP</th></tr></thead><tbody>${rows}</tbody></table></div></details>` : '<p class="muted">Saved as SGPA only</p>'}
          <p class="actions"><a class="button" href="calculator.html?sem=${n}">Edit</a> <button type="button" class="ghost danger" data-del="${n}">Delete</button></p></article>`;
            })
            .join("")
        : '<p class="note">Nothing saved yet. <a href="calculator.html">Add your first semester</a>.</p>';
    }
    $("history").addEventListener("click", (e) => {
      const n = e.target.dataset.del;
      if (!n || !confirm(`Delete Semester ${n} and all its marks?`)) return;
      delete data.semesters[n];
      save();
      render();
    });
    render();
  }
})();
