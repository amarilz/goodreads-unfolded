import test from "node:test";
import assert from "node:assert/strict";
import { reviewLanguageCode } from "../src/review-language.js";

test("maps Goodreads language names and regional tags to review filter codes", () => {
  assert.equal(reviewLanguageCode("Italian"), "it");
  assert.equal(reviewLanguageCode("English"), "en");
  assert.equal(reviewLanguageCode("pt-BR"), "pt");
  assert.equal(reviewLanguageCode("Chinese"), "zh");
  assert.equal(reviewLanguageCode("Norwegian Bokmål"), "no");
  assert.equal(reviewLanguageCode("Indonesian"), "id");
  assert.equal(reviewLanguageCode("Unknown language"), "");
});
