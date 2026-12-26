/* Accounts and data. Everything here is browser-local; swap this file for REST calls
   when the Spring Boot backend exists (keep the same function names). */
(function () {
  "use strict";
  const USERS = "gradesphere.users",
    SESSION = "gradesphere.session";
  const dataKey = (id) => "gradesphere.data." + id;
  const ITERATIONS = 210000;

  function read(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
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

  const Auth = {
    async register(id, name, password) {
      id = normalizeId(id);
      name = String(name || "").trim();
      if (!/^[A-Z0-9\/-]{3,20}$/.test(id))
        throw new Error("Enrollment number: 3 to 20 letters, digits, / or -.");
      if (!name) throw new Error("Enter your name.");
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
          "This enrollment number already has an account here. Sign in instead.",
        );
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      users[id] = {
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
      const fail = new Error("Wrong enrollment number or password.");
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
      const user = id && read(USERS, {})[id];
      return user ? { id, name: user.name } : null;
    },
  };

  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  /* Rebuild data field by field so an imported file cannot inject unexpected values. */
  function clean(raw) {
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
    for (let n = 1; n <= 8; n++) {
      const s = raw.semesters[n];
      if (!s) continue;
      if (s.mode === "summary") {
        out.semesters[n] = {
          mode: "summary",
          credits: num(s.credits),
          sgpa: num(s.sgpa),
        };
      } else if (Array.isArray(s.subjects)) {
        const subjects = s.subjects
          .filter(
            (x) =>
              x && Grading.TABLES.hasOwnProperty(x.type) && num(x.credits) > 0,
          )
          .map((x) => ({
            name: String(x.name || "Subject").slice(0, 80),
            type: x.type,
            credits: x.credits,
            intMax: num(x.intMax) || 0,
            extMax: num(x.extMax) || 0,
            extMin: num(x.extMin) || 0,
            int: num(x.int),
            ext: num(x.ext),
            absent: x.absent === true,
          }));
        if (subjects.length) out.semesters[n] = { mode: "subjects", subjects };
      }
    }
    return out;
  }

  const Data = {
    load(id) {
      try {
        return clean(read(dataKey(id), { semesters: {} }));
      } catch (e) {
        return { target: 8, semesters: {} };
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
