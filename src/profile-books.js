const origin = "https://www.goodreads.com";
const shelfPath = /^\/review\/list(?:\/(\d+)(?:-[^/]+)?)?\/?$/;
const ratingLabels = ["did not like it", "it was ok", "liked it", "really liked it", "it was amazing"];

export function compareReadBooks(mine, theirs) {
  const theirBooks = new Map(theirs.map(book => [book.id, book]));
  const theirWorks = new Map(theirs.filter(book => book.workId).map(book => [book.workId, book]));
  const matched = new Set();
  const books = [];

  for (const book of mine) {
    const other = theirBooks.get(book.id) || theirWorks.get(book.workId);
    if (!other) continue;
    const key = other.workId || other.id;
    if (matched.has(key)) continue;
    matched.add(key);

    books.push({ id: other.id, title: other.title, url: other.url, mine: book.rating, theirs: other.rating });
  }
  return summarizeComparison(books);
}

export function summarizeComparison(entries) {
  let rated = 0;
  let points = 0;
  const books = entries.map(book => {
    const difference = book.mine && book.theirs ? Math.abs(book.mine - book.theirs) : null;
    if (difference !== null) {
      rated++;
      points += 100 - 25 * difference;
    }
    return { ...book, difference };
  });
  books.sort((a, b) => {
    const byAffinity = (a.difference ?? 5) - (b.difference ?? 5);
    const byRating = a.difference === null || b.difference === null
      ? 0
      : (b.mine + b.theirs) - (a.mine + a.theirs);
    return byAffinity || byRating || a.title.localeCompare(b.title);
  });
  return { books, rated, affinity: rated ? Math.round(points / rated) : null };
}

export function readComparisonTable(table, base) {
  const entries = [];
  for (const row of table.querySelectorAll("tr")) {
    const [titleCell, theirsCell, mineCell] = row.cells;
    const link = titleCell?.querySelector("a.bookTitle[href]");
    if (!link || !theirsCell || !mineCell) continue;
    const url = new URL(link.getAttribute("href"), base);
    const id = url.pathname.match(/^\/book\/show\/(\d+)(?:[.\/-]|$)/)?.[1];
    if (url.origin !== origin || !id) continue;
    const rating = cell => cell.querySelectorAll(".readOnlyStars .readOnlyStar.full").length || null;
    entries.push({ id, title: link.textContent.trim(), url: url.href, mine: rating(mineCell), theirs: rating(theirsCell) });
  }
  return entries;
}

export async function fetchNativeComparison(userId, signal) {
  const path = `/user/compare/${userId}`;
  let next = new URL(`${path}?from_user_show_page=true`, origin);
  const visited = new Set();
  const books = new Map();
  while (next) {
    if (visited.has(next.href)) throw new Error("Goodreads returned a repeated comparison page.");
    visited.add(next.href);
    const response = await fetch(next, { credentials: "same-origin", signal });
    const finalUrl = new URL(response.url);
    if (!response.ok || finalUrl.origin !== origin || finalUrl.pathname !== path) {
      throw new Error("Goodreads comparison is unavailable. Sign in and try again.");
    }
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const table = [...page.querySelectorAll("table.tableList")].find(candidate => {
      const headers = [...candidate.querySelectorAll("th")];
      return headers.length >= 3 && /my rating/i.test(headers[2].textContent);
    });
    if (!table) throw new Error("Goodreads did not return the comparison table.");
    for (const book of readComparisonTable(table, finalUrl)) books.set(book.id, book);
    const link = page.querySelector('a.next_page[href], a[rel="next"][href]');
    next = link ? new URL(link.getAttribute("href"), finalUrl) : null;
    if (next && (next.origin !== origin || next.pathname !== path)) {
      throw new Error("Goodreads returned an unexpected comparison page.");
    }
  }
  return [...books.values()];
}

function readRating(row) {
  const field = row.querySelector(".field.rating");
  if (!field) return null;
  const stars = field.querySelectorAll(".staticStar.p10, .staticStarRating .star.on, .readOnlyStars .readOnlyStar.full").length;
  if (stars >= 1 && stars <= 5) return stars;
  const label = field.querySelector(".staticStars[title]")?.title.trim().toLowerCase();
  return ratingLabels.indexOf(label) + 1 || null;
}

function readEntries(table, base) {
  const entries = [];
  for (const row of table.querySelectorAll("tr")) {
    const link = row.querySelector('.field.title a[href*="/book/show/"]');
    if (!link) continue;
    const url = new URL(link.getAttribute("href"), base);
    const id = url.pathname.match(/^\/book\/show\/(\d+)(?:[.\/-]|$)/)?.[1];
    if (url.origin !== origin || !id) continue;
    const workId = row.dataset.workId || row.querySelector("[data-work-id]")?.dataset.workId;
    entries.push({ id, workId, title: link.getAttribute("title") || link.textContent.trim(), url: url.href, rating: readRating(row) });
  }
  return entries;
}

export async function fetchReadShelf(userId, signal, onProgress = () => {}) {
  const entries = new Map();
  const visited = new Set();
  const received = new Set();
  let owner = userId;
  let next = new URL(userId ? `/review/list/${userId}` : "/review/list", origin);
  next.search = "?shelf=read&per_page=100";

  while (next) {
    if (visited.has(next.href)) throw new Error("Goodreads returned a repeated shelf page.");
    visited.add(next.href);
    const pageSignal = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
    const response = await fetch(next, { credentials: "same-origin", signal: pageSignal }).catch(error => {
      if (pageSignal.aborted && !signal.aborted) {
        throw new Error("Goodreads took too long to return a Read shelf page.");
      }
      throw error;
    });
    const finalUrl = new URL(response.url);
    const profileId = finalUrl.pathname.match(shelfPath)?.[1];
    if (!response.ok || finalUrl.origin !== origin || !profileId || (owner && profileId !== owner)) {
      throw new Error(userId ? "This profile’s Read shelf is unavailable." : "Sign in to Goodreads to compare read books.");
    }
    if (!owner && finalUrl.searchParams.get("shelf") !== "read") {
      owner = profileId;
      next = finalUrl;
      next.searchParams.set("shelf", "read");
      next.searchParams.set("per_page", "100");
      continue;
    }
    owner = profileId;
    const pageNumber = finalUrl.searchParams.get("page") || "1";
    if (received.has(pageNumber)) throw new Error("Goodreads returned a repeated shelf page.");
    received.add(pageNumber);
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const table = page.querySelector("#booksBody, #books");
    if (!table || finalUrl.searchParams.get("shelf") !== "read") {
      throw new Error("Goodreads did not return the Read shelf.");
    }
    for (const entry of readEntries(table, finalUrl)) entries.set(entry.id, entry);
    onProgress(entries.size);
    const link = page.querySelector('a.next_page[href], a[rel="next"][href]');
    next = link ? new URL(link.getAttribute("href"), finalUrl) : null;
    if (next && (next.origin !== origin || next.pathname.match(shelfPath)?.[1] !== owner)) {
      throw new Error("Goodreads returned an unexpected shelf page.");
    }
    if (next) next.searchParams.set("shelf", "read");
  }
  return { owner, entries: [...entries.values()] };
}
