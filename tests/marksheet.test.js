/* Parser tests on made-up data (no real student's marksheet belongs in this public repo). */
const assert = require("node:assert");
const M = require("../Frontend/Javascript/parse-marksheet.js");

const X = [800, 885, 985, 1080, 1180, 1275, 1375, 1470, 1570, 1760, 1850, 1950];
const word = (t, x, y) => ({ t: String(t), x0: x - 10, x1: x + 10, y0: y - 10, y1: y + 10, c: 90 });
const row = (y, code, title, values) => [
  word(code, 430, y - 20),
  ...title.split(" ").map((t, i) => word(t, 520 + i * 60, y - 20)),
  ...values.map((v, i) => (v === null ? null : word(v, X[i], y))).filter(Boolean),
];
const theory = (y, code, title, over = {}) => {
  const v = ["2.00", 20, 18, 30, 8, 27, 50, 23, 45, 9, "2.00", "18.00"];
  Object.entries(over).forEach(([i, x]) => (v[i] = x));
  return row(y, code, title, v);
};
const lab = (y, code, title) => row(y, code, title, ["1.00", 25, 22, 25, "--", 22, 50, 25, 44, 9, "1.00", "9.00"]);
const parse = (words) => M.parse({ words, width: 2200 });

let r = parse([
  word("SEMESTER", 1600, 500), word("2", 1700, 500),
  ...theory(880, "ABC201T", "FIRST PAPER"),
  ...lab(950, "ABC201P", "FIRST PAPER LAB"),
  ...theory(1020, "ABC202T", "SECOND PAPER", { 2: 8 }), // "8" read for 18
  ...theory(1090, "ABC203T", "THIRD PAPER", { 5: null }), // external missed
  ...theory(1160, "ABC204T", "FOURTH PAPER", { 2: 11 }), // does not add up
  word("175.00", 550, 1960), word("199.00", 690, 1960),
  word("22.00", 550, 2030), word("22.00", 690, 2030),
  word("7.95", 550, 2080), word("9.05", 690, 2080),
]);
assert.strictEqual(r.semester, 2);
assert.strictEqual(r.subjects.length, 5);
assert.strictEqual(r.subjects[0].code, "ABC201T");
assert.strictEqual(r.subjects[0].name, "FIRST PAPER");
assert.deepStrictEqual([r.subjects[1].int, r.subjects[1].ext, r.subjects[1].extMin], [22, 22, null]);
assert.strictEqual(r.subjects[2].int, 18);
assert.match(r.subjects[2].issues.join(), /corrected/);
assert.strictEqual(r.subjects[3].ext, 27);
assert.match(r.subjects[4].issues.join(), /total reads 45/);
assert.deepStrictEqual(r.previous, [{ semester: 1, sgpa: 7.95, credits: 22 }]);
assert.deepStrictEqual(parse([]).subjects, []);
console.log("OK: marksheet parser");
