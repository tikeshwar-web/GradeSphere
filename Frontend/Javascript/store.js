/* Accounts and data. Everything here is browser-local; swap this file for REST calls
   when the Spring Boot backend exists (keep the same function names). */
(function () {
  "use strict";
  const USERS = "gradesphere.users",
    SESSION = "gradesphere.session";
  const dataKey = (id) => "gradesphere.sem6." + id;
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

  const Auth = {
    async register(id, name, password) {
      id = normalizeId(id);
      name = String(name || "")
        .trim()
        .slice(0, 60);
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
      try {
        const user = id && read(USERS, {})[id];
        return user ? { id, name: user.name } : null;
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
      localStorage.removeItem("gradesphere.data." + id); // older multi-semester data
      Auth.logout();
    },
  };

  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const blank = () => ({ target: 8, electives: {}, marks: {} });
  const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  /* Rebuild data field by field. strict (used for imports) rejects bad values
     instead of dropping them. */
  function clean(raw, strict) {
    const bad = () => {
      if (strict)
        throw new Error("This backup has invalid values. Nothing was changed.");
    };
    if (!isObject(raw) || !isObject(raw.marks) || !isObject(raw.electives))
      throw new Error("This is not a GradeSphere Semester 6 backup file.");
    const out = blank();
    if (num(raw.target) !== null)
      out.target = Math.min(10, Math.max(5, raw.target));
    for (const [group, e] of Object.entries(Scheme.ELECTIVES)) {
      const v = raw.electives[group];
      if (v === undefined) continue;
      if (has(e.options, v)) out.electives[group] = String(v);
      else bad();
    }
    const known = new Set();
    Scheme.COURSES.forEach(([code, , , , group]) => {
      if (!group) known.add(code);
      else
        Object.keys(Scheme.ELECTIVES[group].options).forEach((o) =>
          known.add(`${code}-${o}`),
        );
    });
    for (const [key, m] of Object.entries(raw.marks)) {
      if (!known.has(key) || !isObject(m)) {
        bad();
        continue;
      }
      out.marks[key] = {
        int: num(m.int),
        ext: num(m.ext),
        absent: m.absent === true,
      };
    }
    if (strict && !Object.keys(out.marks).length)
      throw new Error("This backup has no marks. Nothing was changed.");
    return out;
  }

  const Data = {
    key: dataKey,
    damaged: false,
    load(id) {
      const empty = blank();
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
    blank,
  };

  window.Auth = Auth;
  window.Data = Data;
})();
