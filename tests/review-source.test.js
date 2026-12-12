import test from "node:test";
import assert from "node:assert/strict";
import { findReviewWorkId, fetchReviewPage } from "../src/review-source.js";

test("uses the displayed edition’s work when other works exist in the page cache", () => {
  const state = {
    "Book:a": { __typename: "Book", legacyId: 25, work: { __ref: "Work:a" } },
    "Book:b": { __typename: "Book", legacyId: 27, work: { __ref: "Work:b" } },
    "Work:a": { __typename: "Work", id: "kca://work/test-a" },
    "Work:b": { __typename: "Work", id: "kca://work/test-b" }
  };
  assert.equal(findReviewWorkId(state, "27"), "kca://work/test-b");
  assert.equal(findReviewWorkId(state, "999"), "");
});

test("requests a review page in the selected language using Goodreads’ pagination", async () => {
  const signal = new AbortController().signal;
  const page = await fetchReviewPage({
    workId: "kca://work/test", languageCode: "it", after: "page-2", signal,
    fetcher: async (url, options) => {
      assert.equal(url, "https://www.goodreads.com/api/graphql");
      assert.equal(options.credentials, "same-origin");
      assert.equal(options.signal, signal);
      const request = JSON.parse(options.body);
      assert.equal(request.operationName, "getReviews");
      assert.deepEqual(request.variables, {
        filters: { resourceType: "WORK", resourceId: "kca://work/test", languageCode: "it" },
        pagination: { limit: 30, after: "page-2" }
      });
      return { ok: true, json: async () => ({
        data: { getReviews: {
          totalCount: 4, pageInfo: { nextPageToken: "page-3" },
          edges: [{ node: { id: "r1", text: "A review" } }, { node: { id: "r2", text: "" } }]
        } }
      }) };
    }
  });
  assert.deepEqual(page, { entries: [{ id: "r1", text: "A review" }], total: 4, next: "page-3" });
});

test("rejects Goodreads errors rather than treating them as zero matching reviews", async () => {
  await assert.rejects(fetchReviewPage({
    workId: "kca://work/test", languageCode: "fr",
    fetcher: async () => ({ ok: true, json: async () => ({ errors: [{ message: "Failed" }] }) })
  }), /did not return the filtered review list/);
});
