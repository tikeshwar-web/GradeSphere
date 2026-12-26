/* PBCOE B.Tech CSE, Semester VI. Scheme BTECH/CSE/NEP/24, applicable 2025-26. */
(function (root) {
  "use strict";
  /* [internal max, external max, end-sem pass minimum] */
  const TH100 = ["TH100", 40, 60, 15];
  const TH50 = ["TH50", 20, 30, 8];
  const PR50 = ["PR50", 25, 25, 0];
  const PR100 = ["PR100", 50, 50, 0];

  const ELECTIVES = {
    pe2: {
      label: "Program Elective II (theory and lab)",
      options: { 1: "Software Testing", 2: "NLP" },
    },
    pe3: {
      label: "Program Elective III",
      options: { 1: "TCP/IP", 2: "Deep Learning" },
    },
  };

  /* code, name, credits, marks pattern, elective group, name suffix */
  const COURSES = [
    ["CSE601T", "Machine Learning", 3, TH100],
    ["CSE601P", "Machine Learning Lab", 1, PR50],
    ["CSE602T", "Design and Analysis of Algorithm", 3, TH100],
    ["CSE602P", "Design and Analysis of Algorithm Lab", 1, PR50],
    ["CSE603T", "Artificial Intelligence", 2, TH50],
    ["CSE604T", "Program Elective II", 4, TH100, "pe2", ""],
    ["CSE604P", "Program Elective II Lab", 1, PR50, "pe2", " Lab"],
    ["CSE605T", "Program Elective III", 3, TH100, "pe3", ""],
    ["CSAI606T", "Software Engg & Testing (MDM)", 2, TH50],
    ["CSE607P", "Computer Workshop-II", 2, PR100],
  ];

  /* Subjects for the chosen electives. key is what marks are saved under,
     so switching an elective never carries marks across. */
  function subjects(electives, marks) {
    return COURSES.map(([code, name, credits, pattern, group, suffix]) => {
      const [type, intMax, extMax, extMin] = pattern;
      const choice = group ? electives[group] : null;
      const pending = !!group && !choice;
      const key = choice ? `${code}-${choice}` : code;
      const m = (!pending && marks[key]) || {};
      return {
        key,
        code: key,
        name: choice ? ELECTIVES[group].options[choice] + suffix : name,
        credits,
        type,
        intMax,
        extMax,
        extMin,
        pending,
        int: typeof m.int === "number" ? m.int : null,
        ext: typeof m.ext === "number" ? m.ext : null,
        absent: m.absent === true,
      };
    });
  }

  const api = { SEMESTER: 6, ELECTIVES, COURSES, subjects };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Scheme = api;
})(this);
