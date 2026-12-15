import test from "node:test";
import assert from "node:assert/strict";
import { readingOverlap, summarizeComparison } from "../src/profile-books.js";

test("counts unrated matches and sorts rated matches by difference, then title", () => {
  const result = summarizeComparison([
    { title: "Zulu", mine: 4, theirs: 4 }, { title: "Gamma", mine: 5, theirs: 3 },
    { title: "Beta", mine: 5, theirs: 3 }, { title: "Alpha", mine: 2, theirs: 1 },
    { title: "Delta", mine: null, theirs: 4 }, { title: "Epsilon", mine: 5, theirs: null }
  ]);
  assert.deepEqual(result.books.map(item => item.title), ["Zulu", "Alpha", "Beta", "Gamma", "Delta", "Epsilon"]);
  assert.equal(result.rated, 4);
  assert.equal(result.affinity, 69);
});

test("supports a single shared rating, including an affinity of zero", () => {
  const result = summarizeComparison([{ title: "A", mine: 1, theirs: 5 }]);
  assert.equal(result.rated, 1);
  assert.equal(result.affinity, 0);
});

test("puts higher ratings first at equal affinity, then sorts titles alphabetically", () => {
  const result = summarizeComparison([
    { title: "Alpha", mine: 4, theirs: 4 },
    { title: "Zulu", mine: 5, theirs: 5 },
    { title: "Beta", mine: 5, theirs: 5 },
    { title: "Gamma", mine: 3, theirs: 2 },
    { title: "Delta", mine: 5, theirs: 4 },
    { title: "Epsilon", mine: 5, theirs: 3 }
  ]);
  assert.deepEqual(result.books.map(item => item.title), ["Beta", "Zulu", "Alpha", "Delta", "Gamma", "Epsilon"]);
});

test("reading overlap uses only shared ratings against the two Read shelf totals", () => {
  const entries = [
    { title: "A", mine: 4, theirs: 5 },
    { title: "B", mine: 4, theirs: 3 },
    { title: "C", mine: 3, theirs: 2 },
    ...Array.from({ length: 13 }, (_, index) => ({ title: `Unrated ${index}`, mine: null, theirs: 4 }))
  ];
  const comparison = summarizeComparison(entries);
  assert.equal(comparison.books.length, 16);
  assert.equal(comparison.rated, 3);
  assert.equal(comparison.affinity, 75);
  const overlap = readingOverlap({ total: 263 }, { total: 284 }, comparison.rated);
  assert.equal(overlap.shared, 3);
  assert.equal(overlap.ratio, 6 / 547);
  assert.equal(readingOverlap({ total: 0 }, { total: 0 }, 0).ratio, null);
});
