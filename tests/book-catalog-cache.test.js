import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../src/goodreads.js", import.meta.url), "utf8");

function harness(timers = { setTimeout, clearTimeout }) {
  let receive;
  let loads = 0;
  let current = false;
  let failure = false;
  let releaseLoad;
  let advancePage;
  const location = new URL("https://www.goodreads.com/book/show/12-book");
  const edition = () => ({
    data: { id: "14", current },
    actionUrl: "https://www.goodreads.com/review/switch_edition/14",
    pageUrl: "https://www.goodreads.com/work/editions/12"
  });

  runInNewContext(script, {
    AbortController, URLSearchParams, location, ...timers,
    document: { querySelector: () => ({}), title: "Test book" },
    chrome: { runtime: { id: "fixture", onMessage: { addListener: listener => { receive = listener; } } } },
    unfoldedCatalog: {
      bookPattern: /^\/book\/show\/(\d+)/,
      browseEditionsUrl: () => edition().pageUrl,
      cleanText: () => "Test book",
      fetchEditionPage: async () => ({ entries: [edition()], token: "fixture" }),
      async collectEditions(url, { signal, onPage }) {
        advancePage = onPage;
        loads++;
        if (failure) throw new Error("Could not load editions.");
        if (releaseLoad) await Promise.race([
          releaseLoad.promise,
          new Promise((resolve, reject) => {
            if (signal.aborted) reject(signal.reason);
            else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          })
        ]);
        return new Map([["14", edition()]]);
      }
    },
    fetch: async () => { current = true; return { ok: true }; }
  });
  const send = message => new Promise(resolve => assert.equal(receive(message, { id: "fixture" }, resolve), true));
  return {
    send, location,
    advancePage(pages) {
      advancePage(new Map([["14", edition()]]), { pages, scanned: pages * 100, total: 1227 });
    },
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

test("reading the book status never starts a search", async () => {
  const page = harness();
  const idle = await page.send({ type: "lookup-status" });
  assert.equal(idle.data.book.title, "Test book");
  assert.equal(idle.data.data, null);
  assert.equal(page.loads, 0);

  const resume = page.pause();
  const search = page.send({ type: "lookup" });
  const status = await page.send({ type: "lookup-status" });
  assert.equal(status.data.data, null);
  assert.equal(page.loads, 1);
  resume();
  assert.equal((await search).ok, true);
  assert.equal((await page.send({ type: "lookup-status" })).data.data.editions[0].id, "14");
  assert.equal(page.loads, 1);
});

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

test("gives each page its own deadline as a large catalog loads", async () => {
  const timers = new Map();
  let elapsed = 0;
  let nextTimer = 0;
  const page = harness({
    setTimeout(callback, delay) {
      timers.set(++nextTimer, { callback, deadline: elapsed + delay });
      return nextTimer;
    },
    clearTimeout(id) { timers.delete(id); }
  });

  const resume = page.pause();
  const search = page.send({ type: "lookup" });
  for (let index = 0; index < 12; index++) {
    elapsed += 3_000;
    for (const [id, timer] of timers) {
      if (timer.deadline <= elapsed) {
        timers.delete(id);
        timer.callback();
      }
    }
    page.advancePage(index + 1);
  }
  const progress = (await page.send({ type: "lookup-status" })).data.progress;
  assert.equal(progress.scanned, 1200);
  assert.equal(progress.total, 1227);
  assert.equal(progress.data.editions[0].id, "14");
  resume();

  assert.equal((await search).ok, true);
  assert.equal(timers.size, 0);
});

test("times out a stalled request so a later click can retry", async () => {
  let expire;
  const page = harness({
    setTimeout(callback, delay) {
      assert.equal(delay, 25_000);
      expire = callback;
    },
    clearTimeout() { expire = undefined; }
  });
  const resume = page.pause();
  const search = page.send({ type: "lookup" });
  expire();
  assert.match((await search).error, /took too long/);

  resume();
  assert.equal((await page.send({ type: "lookup" })).ok, true);
  assert.equal(page.loads, 2);
});

test("can switch to an edition from a partial search", async () => {
  const page = harness();
  const resume = page.pause();
  const search = page.send({ type: "lookup" });
  page.advancePage(1);

  const changed = await page.send({ type: "change-edition", editionId: "14" });
  assert.equal(changed.ok, true);
  assert.equal(changed.data.edition.current, true);
  assert.equal((await search).ok, false);
  resume();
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
