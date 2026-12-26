/* Grading rules: PBCOE B.Tech CBCS chart. Pure functions, no DOM. */
(function (root) {
  "use strict";
  const LETTERS = [
    ["O", 10],
    ["A+", 9],
    ["A", 8],
    ["B+", 7],
    ["B", 6],
    ["P", 5],
  ];
  const table = (label, max, mins, split) => ({
    label,
    max,
    split,
    bands: mins.map((min, i) => ({
      min,
      grade: LETTERS[i][0],
      gp: LETTERS[i][1],
    })),
  });
  /* split = default [internal max, external max, external pass minimum] (editable per subject).
     The external minimum is a college rule that is not printed on the grading chart. */
  const TABLES = {
    TH100: table(
      "Theory (100 marks)",
      100,
      [91, 85, 76, 66, 56, 45],
      [40, 60, 15],
    ),
    TH50: table("Theory (50 marks)", 50, [46, 42, 38, 33, 28, 23], [20, 30, 8]),
    PR50: table(
      "Practical (50 marks)",
      50,
      [46, 42, 38, 34, 30, 25],
      [25, 25, 0],
    ),
    PR100: table(
      "Practical (100 marks)",
      100,
      [91, 85, 76, 66, 56, 50],
      [50, 50, 0],
    ),
  };

  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const round2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
  const inRange = (v, max) => isNum(v) && v >= 0 && v <= max;

  /* Returns null while marks are missing or out of range. */
  function gradeSubject(s) {
    if (s.absent) return { total: null, grade: "AB", gp: 0, reason: "Absent" };
    const needInt = s.intMax > 0,
      needExt = s.extMax > 0;
    if (needInt && !inRange(s.int, s.intMax)) return null;
    if (needExt && !inRange(s.ext, s.extMax)) return null;
    const total = round2((needInt ? s.int : 0) + (needExt ? s.ext : 0));
    if (needExt && s.extMin > 0 && s.ext < s.extMin) {
      return { total, grade: "F", gp: 0, reason: "External below " + s.extMin };
    }
    const band = TABLES[s.type].bands.find((b) => total >= b.min);
    return band
      ? { total, grade: band.grade, gp: band.gp, reason: "" }
      : { total, grade: "F", gp: 0, reason: "Total below pass mark" };
  }

  /* Smallest external score (whole marks) that reaches grade point gp, or null if impossible. */
  function externalNeeded(s, gp) {
    if (!(s.extMax > 0)) return null;
    if (s.intMax > 0 && !inRange(s.int, s.intMax)) return null;
    const band = TABLES[s.type].bands.find((b) => b.gp === gp);
    if (!band) return null;
    const need = Math.ceil(
      Math.max(band.min - (s.intMax > 0 ? s.int : 0), s.extMin || 0, 0),
    );
    return need <= s.extMax ? need : null;
  }

  /* SGPA = sum(Ci x Gi) / sum(Ci). F and AB count with 0 points. */
  function semesterResult(sem) {
    if (sem.mode === "summary") {
      const ok = sem.credits > 0 && inRange(sem.sgpa, 10);
      return {
        complete: ok,
        sgpa: ok ? sem.sgpa : null,
        credits: ok ? sem.credits : 0,
        gradedCredits: ok ? sem.credits : 0,
        earnedCredits: ok ? sem.credits - (sem.backlogCredits || 0) : 0,
        points: ok ? sem.sgpa * sem.credits : 0,
        backlogs: ok ? sem.backlogs || 0 : 0,
      };
    }
    let credits = 0,
      gradedCredits = 0,
      earnedCredits = 0,
      points = 0,
      backlogs = 0,
      graded = 0;
    for (const s of sem.subjects || []) {
      credits += s.credits;
      const g = gradeSubject(s);
      if (!g) continue;
      graded++;
      gradedCredits += s.credits;
      points += s.credits * g.gp;
      if (g.gp > 0) earnedCredits += s.credits;
      else backlogs++;
    }
    const complete = graded > 0 && graded === sem.subjects.length;
    return {
      complete,
      sgpa: gradedCredits ? points / gradedCredits : null,
      credits,
      gradedCredits,
      earnedCredits,
      points,
      backlogs,
    };
  }

  /* CGPA = sum(Ci x Si) / sum(Ci) over completed semesters. SGPA is not rounded before summing. */
  function cumulative(semesters) {
    let credits = 0,
      points = 0,
      earned = 0,
      backlogs = 0;
    const series = [];
    Object.keys(semesters)
      .map(Number)
      .sort((a, b) => a - b)
      .forEach((n) => {
        const r = semesterResult(semesters[n]);
        if (!r.complete) return;
        credits += r.credits;
        points += r.points;
        earned += r.earnedCredits;
        backlogs += r.backlogs;
        series.push({
          n,
          sgpa: r.sgpa,
          cgpa: points / credits,
          credits: r.credits,
          backlogs: r.backlogs,
        });
      });
    return {
      series,
      cgpa: credits ? points / credits : null,
      credits,
      earnedCredits: earned,
      backlogs,
    };
  }

  function classOf(cgpa) {
    const c = round2(cgpa);
    return c >= 7.5
      ? "First Class with Distinction"
      : c >= 6
        ? "First Class"
        : "Second Class";
  }
  const percentage = (cgpa) => round2(round2(cgpa) * 10);

  const api = {
    TABLES,
    gradeSubject,
    externalNeeded,
    semesterResult,
    cumulative,
    classOf,
    percentage,
    round2,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Grading = api;
})(this);
