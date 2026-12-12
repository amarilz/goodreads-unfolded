import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../src/goodreads.js", import.meta.url), "utf8");

function harness() {
  let receive;
  let loads = 0;
  let current = false;
  let failure = false;
  let releaseLoad;
  const location = new URL("https://www.goodreads.com/book/show/12-book");
  const edition = () => ({
    data: { id: "14", current },
    actionUrl: "https://www.goodreads.com/review/switch_edition/14",
    pageUrl: "https://www.goodreads.com/work/editions/12"
  });

  runInNewContext(script, {
    AbortController, URLSearchParams, location,
    document: { querySelector: () => ({}), title: "Test book" },
    chrome: { runtime: { id: "fixture", onMessage: { addListener: listener => { receive = listener; } } } },
    unfoldedCatalog: {
      bookPattern: /^\/book\/show\/(\d+)/,
      browseEditionsUrl: () => edition().pageUrl,
      cleanText: () => "Test book",
      fetchEditionPage: async () => ({ entries: [edition()], token: "fixture" }),
      async collectEditions() {
        loads++;
        if (failure) throw new Error("Could not load editions.");
        if (releaseLoad) await releaseLoad.promise;
        return new Map([["14", edition()]]);
      }
    },
    fetch: async () => { current = true; return { ok: true }; }
  });
  const send = message => new Promise(resolve => assert.equal(receive(message, { id: "fixture" }, resolve), true));
  return {
    send, location,
    get loads() { return loads; },
    fail(value) { failure = value; },
    pause() {
      let resume;
      const promise = new Promise(resolve => { resume = resolve; });
      releaseLoad = { promise };
      return () => { releaseLoad = undefined; resume(); };
    }
  };
}

test("reuses the same book catalog, but reloads on demand and for another book", async () => {
  const page = harness();
  assert.equal((await page.send({ type: "lookup" })).ok, true);
  await page.send({ type: "lookup" });
  page.location.hash = "ReviewsSection";
  await page.send({ type: "lookup" });
  assert.equal(page.loads, 1);

  await page.send({ type: "lookup", force: true });
  assert.equal(page.loads, 2);
  page.location.pathname = "/book/show/99-other-book";
  await page.send({ type: "lookup" });
  assert.equal(page.loads, 3);
});

test("shares an in-flight lookup and retries failures", async () => {
  const page = harness();
  const resume = page.pause();
  const first = page.send({ type: "lookup" });
  const second = page.send({ type: "lookup" });
  assert.equal(page.loads, 1);
  resume();
  assert.equal((await first).ok, true);
  assert.equal((await second).ok, true);
  page.fail(true);
  assert.equal((await page.send({ type: "lookup", force: true })).ok, false);
  page.fail(false);
  assert.equal((await page.send({ type: "lookup", force: true })).ok, true);
  assert.equal(page.loads, 3);
});

test("invalidates the catalog after changing the saved edition", async () => {
  const page = harness();
  const initial = await page.send({ type: "lookup" });
  assert.equal(initial.data.editions[0].current, false);
  const changed = await page.send({ type: "change-edition", editionId: "14" });
  assert.equal(changed.data.edition.current, true);
  const replacement = await page.send({ type: "lookup" });
  assert.equal(replacement.data.editions[0].current, true);
  assert.equal(page.loads, 2);
  await page.send({ type: "lookup" });
  assert.equal(page.loads, 2);
});
