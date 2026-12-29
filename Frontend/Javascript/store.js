/* Accounts and data. Everything here is browser-local; swap this file for REST calls
   when the Spring Boot backend exists (keep the same function names). */
(function () {
  "use strict";
  const USERS = "gradesphere.users",
    SESSION = "gradesphere.session";
  const dataKey = (id) => "gradesphere.data." + id;
  const ITERATIONS = 210000;

  /* Throws on damaged data, so that it is never silently overwritten. */
  function read(key, fallback) {
    const v = localStorage.getItem(key);
    if (!v) return fallback;
    try {
      return JSON.parse(v);
    } catch (e) {
      throw new Error("Saved data in this browser is damaged.");
    }
  }
  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      throw new Error("Could not save. Browser storage is full or blocked.");
    }
  }
  const hex = (buf) =>
    Array.from(new Uint8Array(buf), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");

  async function hashPassword(password, salt, iterations) {
    if (!window.crypto || !crypto.subtle)
      throw new Error(
        "Open the app over http://localhost or https to sign in.",
      );
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: new TextEncoder().encode(salt),
        iterations,
      },
      key,
      256,
    );
    return hex(bits);
  }
  const normalizeId = (id) =>
    String(id || "")
      .trim()
      .toUpperCase();

  const weakPassword = (p) =>
    p.length < 8 || !/[A-Za-z]/.test(p) || !/\d/.test(p);

  function requireBranch(branch) {
    if (!Branches.some((b) => b.id === branch))
      throw new Error("Choose your branch.");
  }

  const Auth = {
    updateProfile(name, branch) {
      name = String(name || "")
        .trim()
        .slice(0, 60);
      if (!name) throw new Error("Enter your name.");
      requireBranch(branch);
      const id = sessionStorage.getItem(SESSION);
      const users = read(USERS, {});
      users[id] = { ...users[id], name, branch };
      write(USERS, users);
      return { name, branch };
    },
    async changePassword(current, next) {
      const id = sessionStorage.getItem(SESSION);
      try {
        await Auth.login(id, current);
      } catch (e) {
        throw new Error("Current password is wrong.");
      }
      if (weakPassword(next))
        throw new Error("Password needs 8+ characters with a letter and a number.");
      const users = read(USERS, {});
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      users[id] = {
        ...users[id],
        salt,
        iterations: ITERATIONS,
        hash: await hashPassword(next, salt, ITERATIONS),
      };
      write(USERS, users);
    },
    async register(id, name, password, branch) {
      id = normalizeId(id);
      name = String(name || "")
        .trim()
        .slice(0, 60);
      if (!/^[A-Z0-9_.\/-]{3,20}$/.test(id))
        throw new Error("Username: 3 to 20 letters, digits, underscores, dots, / or -.");
      if (!name) throw new Error("Enter your name.");
      requireBranch(branch);
      if (
        password.length < 8 ||
        !/[A-Za-z]/.test(password) ||
        !/\d/.test(password)
      ) {
        throw new Error(
          "Password needs 8+ characters with a letter and a number.",
        );
      }
      const users = read(USERS, {});
      if (users[id])
        throw new Error(
          "This username already has an account here. Sign in instead.",
        );
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      users[id] = {
        branch,
        name,
        salt,
        iterations: ITERATIONS,
        hash: await hashPassword(password, salt, ITERATIONS),
      };
      write(USERS, users);
      sessionStorage.setItem(SESSION, id);
    },
    async login(id, password) {
      id = normalizeId(id);
      const user = read(USERS, {})[id];
      const fail = new Error("Wrong username or password.");
      if (!user) throw fail;
      if (
        (await hashPassword(password, user.salt, user.iterations)) !== user.hash
      )
        throw fail;
      sessionStorage.setItem(SESSION, id);
    },
    logout() {
      sessionStorage.removeItem(SESSION);
    },
    current() {
      const id = sessionStorage.getItem(SESSION);
      try {
        const user = id && read(USERS, {})[id];
        return user ? { id, name: user.name, branch: user.branch || "" } : null;
      } catch (e) {
        return null;
      }
    },
    /* Removes the signed-in account and its marks after checking the password. */
    async deleteAccount(password) {
      const id = sessionStorage.getItem(SESSION);
      await Auth.login(id, password);
      const users = read(USERS, {});
      delete users[id];
      write(USERS, users);
      localStorage.removeItem(dataKey(id));
      Auth.logout();
    },
  };

  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  /* Rebuild data field by field. strict (used for imports) rejects bad values
     instead of dropping them. */
  function clean(raw, strict) {
    const out = { target: 8, semesters: {} };
    if (
      !raw ||
      typeof raw !== "object" ||
      !raw.semesters ||
      typeof raw.semesters !== "object"
    ) {
      throw new Error("This is not a GradeSphere backup file.");
    }
    if (num(raw.target) !== null)
      out.target = Math.min(10, Math.max(5, raw.target));
    const within = (v, lo, hi) => num(v) !== null && v >= lo && v <= hi;
    if (within(raw.goal, 0, 10)) out.goal = raw.goal;
    const reject = (n) => {
      if (strict)
        throw new Error(
          `Semester ${n} in this backup has invalid values. Nothing was changed.`,
        );
    };
    for (let n = 1; n <= 8; n++) {
      const s = raw.semesters[n];
      if (!s) continue;
      if (s.mode === "summary") {
        const backlogs = num(s.backlogs) || 0;
        const backlogCredits = num(s.backlogCredits) || 0;
        if (
          !within(s.credits, 0.5, 40) ||
          !within(s.sgpa, 0, 10) ||
          !within(backlogs, 0, 15) ||
          !within(backlogCredits, 0, s.credits)
        ) {
          reject(n);
          continue;
        }
        out.semesters[n] = {
          mode: "summary",
          credits: s.credits,
          sgpa: s.sgpa,
          backlogs,
          backlogCredits,
        };
      } else if (s.mode === "subjects" && Array.isArray(s.subjects)) {
        const subjects = [];
        for (const x of s.subjects) {
          const table =
            x &&
            Object.prototype.hasOwnProperty.call(Grading.TABLES, x.type) &&
            Grading.TABLES[x.type];
          const intMax = table && (num(x.intMax) || 0);
          const extMax = table && (num(x.extMax) || 0);
          const extMin = table && (num(x.extMin) || 0);
          if (
            !table ||
            !within(x.credits, 0.1, 10) ||
            !(intMax >= 0 && extMax >= 0 && intMax + extMax === table.max) ||
            !within(extMin, 0, extMax)
          ) {
            reject(n);
            continue;
          }
          subjects.push({
            name: String(x.name || "Subject").slice(0, 80),
            type: x.type,
            credits: x.credits,
            intMax,
            extMax,
            extMin,
            int: num(x.int),
            ext: num(x.ext),
            absent: x.absent === true,
            ...(x.cleared === true && { cleared: true }),
          });
        }
        if (subjects.length) out.semesters[n] = { mode: "subjects", subjects };
      } else {
        reject(n);
      }
    }
    if (strict && !Object.keys(out.semesters).length)
      throw new Error("This backup has no semesters. Nothing was changed.");
    return out;
  }

  const Data = {
    key: dataKey,
    damaged: false,
    load(id) {
      const empty = { target: 8, semesters: {} };
      const text = localStorage.getItem(dataKey(id));
      if (!text) return empty;
      try {
        return clean(JSON.parse(text));
      } catch (e) {
        Data.damaged = true;
        try {
          localStorage.setItem(dataKey(id) + ".damaged", text);
        } catch (full) {}
        return empty;
      }
    },
    save(id, data) {
      write(dataKey(id), data);
    },
    clean,
  };

  window.Auth = Auth;
  window.Data = Data;
})();
