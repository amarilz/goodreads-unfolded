import test from "node:test";
import assert from "node:assert/strict";
import { choices, defaultLanguage, initialFormat, languageEditions, preferredEdition, publicationOrder, visibleEditions } from "../src/editions.js";

const catalog = [
  { id: 1, language: "Italian", format: "Paperback", published: "October 15th 2024" },
  { id: 2, language: "Italian", format: "Hardcover", published: "2025" },
  { id: 3, language: "Italian", format: "Paperback", published: "January 1st 2024" },
  { id: 4, language: "Italian", format: "Paperback", published: "" },
  { id: 5, language: "French", format: "Kindle Edition", published: "2023" }
];

test("defaults to English and supports filtering editions by a selected language", () => {
  const matches = languageEditions(catalog, "Italian");
  assert.equal(defaultLanguage, "English");
  assert.equal(initialFormat(matches), "Paperback");
  assert.deepEqual(visibleEditions(matches, "paperback").map(edition => edition.id), [1, 3, 4]);
  assert.deepEqual(visibleEditions(matches, "").map(edition => edition.id), [2, 1, 3, 4]);
});

test("shows all available formats when there are no paperbacks", () => {
  const matches = languageEditions(catalog, "french");
  assert.equal(initialFormat(matches), "");
  assert.deepEqual(visibleEditions(matches, "").map(edition => edition.id), [5]);
  assert.deepEqual(choices(matches, "format"), ["Kindle Edition"]);
});

test("uses date precision and places missing dates last", () => {
  assert.equal(publicationOrder("2nd December, 2024"), 20241202);
  assert.equal(publicationOrder("October 15th 2024"), 20241015);
  assert.equal(publicationOrder("Oct 2024"), 20241000);
  assert.equal(publicationOrder("2024-08-11"), 20240811);
  assert.equal(publicationOrder("2024"), 20240000);
  assert.equal(publicationOrder(""), 0);
});


test("chooses the newest paperback in the requested language, or the newest edition in that language", () => {
  assert.equal(preferredEdition(catalog, "Italian")?.id, 1);
  assert.equal(preferredEdition(catalog.filter(edition => edition.format !== "Paperback"), "Italian")?.id, 2);
  assert.equal(preferredEdition(catalog, "French")?.id, 5);
  assert.equal(preferredEdition(catalog, "English"), null);
});
