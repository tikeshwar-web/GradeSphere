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
const done = { cgpa: 8, credits: 40 };
assert.strictEqual(G.planGoal(done, 8.5, 40).need, 9);
assert.strictEqual(G.planGoal(done, 9.5, 40).highest, 9);
assert.strictEqual(G.planGoal({ cgpa: null, credits: 0 }, 7, 20).need, 7);
assert.strictEqual(G.planGoal(done, 8, 0), null);
const tm = (int, ext, extra) => ({ ...th(int, ext), type: "TH50", intMax: 20, extMax: 30, extMin: 8, ...extra });
const list = G.backlogList({
  2: {
    mode: "subjects",
    subjects: [
      tm(18, 3),
      tm(18, 20, { cleared: true }),
      tm(null, null),
    ],
  },
  1: { mode: "summary", credits: 20, sgpa: 6, backlogs: 2, backlogCredits: 6 },
});
assert.deepStrictEqual([list.open.length, list.open[0].i, list.cleared.length, list.summary[0].count], [1, 0, 1, 2]);
const x = G.insights({
  1: { mode: "subjects", subjects: [tm(18, 27), tm(10, 9), tm(15, 20), tm(16, 22)] },
});
assert.deepStrictEqual([x.count, x.strongest.length, x.strongest[0].percent, x.weakest[0].percent], [4, 2, 90, 38]);
assert.strictEqual(x.practical, null);
assert.strictEqual(G.insights({}).weakest.length, 0);
console.log("OK: " + (checks + 25) + " checks passed");
