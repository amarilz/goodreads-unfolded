import test from "node:test";
import assert from "node:assert/strict";
import { compareReadBooks, summarizeComparison } from "../src/profile-books.js";

const book = (id, title, rating, workId) => ({ id, title, rating, workId });

test("counts unrated matches and sorts rated matches by difference, then title", () => {
  const mine = [
    book("1", "Zulu", 4), book("2", "Gamma", 5), book("3", "Beta", 5),
    book("4", "Alpha", 2), book("5", "Delta", null), book("6", "Epsilon", 5)
  ];
  const theirs = [
    book("1", "Zulu", 4), book("2", "Gamma", 3), book("3", "Beta", 3),
    book("4", "Alpha", 1), book("5", "Delta", 4), book("6", "Epsilon", null)
  ];
  const result = compareReadBooks(mine, theirs);
  assert.deepEqual(result.books.map(item => item.title), ["Zulu", "Alpha", "Beta", "Gamma", "Delta", "Epsilon"]);
  assert.equal(result.rated, 4);
  assert.equal(result.affinity, 69);
});

test("supports a single shared rating, including an affinity of zero", () => {
  const result = compareReadBooks([book("1", "A", 1)], [book("1", "A", 5)]);
  assert.equal(result.rated, 1);
  assert.equal(result.affinity, 0);
});

test("joins different editions when the shelf provides the same work ID", () => {
  const result = compareReadBooks([book("1", "A", null, "9")], [book("2", "A", 4, "9")]);
  assert.equal(result.books.length, 1);
  assert.equal(result.rated, 0);
  assert.equal(result.affinity, null);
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
