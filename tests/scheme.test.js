/* Scheme parser tests on made-up data. */
const assert = require("node:assert");
const S = require("../Frontend/Javascript/parse-scheme.js");

const word = (t, x, y) => ({ t: String(t), x0: x - 15, x1: x + 15, y0: y - 10, y1: y + 10 });
const X = [1040, 1160, 1300, 1420, 1650, 1760];
const row = (y, code, values) => [word(code, 380, y), ...values.map((v, i) => word(v, X[i], y))];
const r = S.parse({
  width: 2200,
  words: [
    word("SEMESTER", 1100, 200), word("II", 1250, 200),
    ...row(500, "ABC301T", [3, 40, 60, 100, 15, 45]),
    ...row(580, "ABC301P", [1, 25, 25, 50, "--", 25]),
    ...row(660, "ABC302T", [2, 20, 30, 50, 8, 23]),
    word("Total", 600, 800), word(12, 1040, 800),
  ],
});
assert.strictEqual(r.semester, 3); // the codes win over a misread roman numeral
assert.deepStrictEqual(r.subjects.slice(0, 3).map((s) => [s.credits, s.intMax, s.extMax, s.extMin]), [[3, 40, 60, 15], [1, 25, 25, null], [2, 20, 30, 8]]);
assert.deepStrictEqual(r.printed, { credits: 12 });
assert.deepStrictEqual(S.parse({ words: [], width: 2200 }).subjects, []);
console.log("OK: scheme parser");
