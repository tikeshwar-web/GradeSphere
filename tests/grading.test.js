const assert = require("node:assert");
const G = require("../Frontend/Javascript/grading.js");

// Minimum marks per grade, transcribed from the college chart
const chart = {
  TH100: [91, 85, 76, 66, 56, 45],
  TH50: [46, 42, 38, 33, 28, 23],
  PR50: [46, 42, 38, 34, 30, 25],
  PR100: [91, 85, 76, 66, 56, 50],
};
const points = [10, 9, 8, 7, 6, 5];
let checks = 0;
const sub = (type, marks, extra) =>
  Object.assign(
    {
      type,
      credits: 1,
      intMax: G.TABLES[type].max,
      extMax: 0,
      extMin: 0,
      int: marks,
      ext: null,
    },
    extra,
  );
for (const [type, mins] of Object.entries(chart)) {
  mins.forEach((min, i) => {
    assert.strictEqual(
      G.gradeSubject(sub(type, min)).gp,
      points[i],
      type + " " + min,
    );
    assert.strictEqual(
      G.gradeSubject(sub(type, min - 0.5)).gp,
      i === 5 ? 0 : points[i + 1],
      type + " below " + min,
    );
    checks += 2;
  });
}
const th = (int, ext) => ({
  type: "TH100",
  credits: 3,
  intMax: 40,
  extMax: 60,
  extMin: 15,
  int,
  ext,
});
assert.strictEqual(G.gradeSubject(th(40, 14)).grade, "F");
assert.strictEqual(G.gradeSubject(th(41, 30)), null);
assert.strictEqual(G.gradeSubject(th(null, 30)), null);
assert.strictEqual(
  G.gradeSubject(Object.assign(th(null, null), { absent: true })).grade,
  "AB",
);
assert.strictEqual(G.externalNeeded(th(30, null), 10), null);
assert.strictEqual(G.externalNeeded(th(40, null), 5), 15);

const semesters = {
  1: { mode: "summary", credits: 20, sgpa: 8 },
  2: { mode: "subjects", subjects: [th(40, 55), th(10, 14)] }, // O and F
  3: { mode: "subjects", subjects: [th(30, null)] }, // in progress
};
const c = G.cumulative(semesters);
assert.strictEqual(c.series.length, 2);
assert.strictEqual(c.series[1].sgpa, 5);
assert.strictEqual(c.cgpa, (8 * 20 + 5 * 6) / 26);
assert.strictEqual(c.earnedCredits, 23);
assert.strictEqual(c.backlogs, 1);
assert.strictEqual(G.classOf(7.5), "First Class with Distinction");
assert.strictEqual(G.classOf(7.49), "First Class");
assert.strictEqual(G.classOf(5.99), "Second Class");
assert.strictEqual(G.percentage(8.234), 82.3);
const past = G.cumulative({
  1: { mode: "summary", credits: 20, sgpa: 6, backlogs: 2, backlogCredits: 6 },
});
assert.strictEqual(past.backlogs, 2);
assert.strictEqual(past.earnedCredits, 14);
console.log("OK: " + (checks + 17) + " checks passed");
