import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedNumbers, extractNumbers, normalizeNumber, unsourcedNumbers } from "../src/outreach/numbers.ts";

const verified = (...numbers: string[]) => [{ id: 1, title: "r", numbers, verified: true, source_note: "" }];

// Each form a reviewer showed slipping past the old check, with its canonical value.
const FORMS: [string, string, string][] = [
  // draft text,                     token caught,    canonical
  ["reach 1.5 million fans",        "1.5 million",   "1500000"],
  ["a 2.3 billion audience",        "2.3 billion",   "2300000000"],
  ["up 12 percent this year",       "12 percent",    "12%"],
  ["up 12% this year",              "12%",           "12%"],
  ["a $2M budget",                  "$2M",           "$2000000"],
  ["a $1.5bn market",               "$1.5bn",        "$1500000000"],
  ["twelve teams on the grid",      "twelve",        "12"],
  ["a dozen owners",                "a dozen",       "12"],
  ["250K viewers",                  "250K",          "250000"],
  ["1,200 guests",                  "1,200",         "1200"],
  ["a €3m deal",                    "€3m",           "€3000000"],
];

for (const [text, tok, canon] of FORMS) {
  test(`numbers: "${tok}" is caught and normalised to ${canon}`, () => {
    assert.deepEqual(extractNumbers(text), [tok]);
    assert.equal(normalizeNumber(tok), canon);
    // Unsourced against research that does not hold it.
    assert.deepEqual(unsourcedNumbers(text, allowedNumbers(verified("7"))), [tok]);
  });
}

test("numbers: a draft figure matches research written another way", () => {
  const pairs: [string, string][] = [
    ["$2M", "$2,000,000"],
    ["$2M", "2 million dollars"],
    ["1.5 million", "1,500,000"],
    ["2.3 billion", "2.3B"],
    ["12 percent", "12%"],
    ["twelve teams", "12"],
    ["a dozen owners", "twelve"],
    ["250K viewers", "250,000"],
    ["€3m", "3 million euros"],
    ["$1.5bn", "$1,500,000,000"],
  ];
  for (const [draft, source] of pairs) {
    assert.deepEqual(unsourcedNumbers(draft, allowedNumbers(verified(source))), [], `${draft} vs ${source}`);
  }
});

test("numbers: the unit has to match, not only the value", () => {
  const allowed = allowedNumbers(verified("$2M", "12"));
  assert.deepEqual(unsourcedNumbers("€2M and 12%", allowed), ["€2M", "12%"]);
});

test("numbers: small numbers stay out unless they carry a unit or a scale", () => {
  assert.deepEqual(extractNumbers("two partners, three days, nine teams, 15 minutes"), []);
  assert.deepEqual(extractNumbers("five percent of three million viewers"), ["five percent", "three million"]);
  assert.equal(normalizeNumber("three million"), "3000000");
  assert.equal(normalizeNumber("twenty-five"), "25");
  assert.equal(normalizeNumber("two hundred fifty thousand"), "250000");
});
