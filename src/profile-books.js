const origin = "https://www.goodreads.com";
const shelfPath = /^\/review\/list(?:\/(\d+)(?:-[^/]+)?)?\/?$/;

export function readingOverlap(mine, theirs, shared) {
  const myTotal = mine.total;
  const theirTotal = theirs.total;
  const total = myTotal + theirTotal;
  return { shared, myTotal, theirTotal, ratio: total ? 2 * shared / total : null };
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

function readShelfLink(page, base, owner) {
  const links = page.querySelectorAll('.userShelf a[href], a.userShowPageShelfListItem[href]');
  for (const link of links) {
    const url = new URL(link.getAttribute("href"), base);
    const id = url.pathname.match(shelfPath)?.[1];
    if (url.origin !== origin || !id || (owner && id !== owner) || url.searchParams.get("shelf") !== "read") continue;
    const label = link.textContent.replace(/[\u200e\u200f]/g, "").trim();
    const count = /^read(?:\s*\(([\d,]+)\))?$/i.exec(label);
    if (count) return { id, url, total: count[1] === undefined ? null : Number(count[1].replaceAll(",", "")) };
  }
  return null;
}

export async function fetchReadShelfTotal(userId, signal) {
  const pageSignal = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
  let next = new URL(userId ? `/review/list/${userId}?shelf=read` : "/review/list", origin);
  let owner = userId;

  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(next, { credentials: "same-origin", signal: pageSignal });
    const finalUrl = new URL(response.url);
    const match = finalUrl.pathname.match(shelfPath);
    if (!response.ok || finalUrl.origin !== origin || !match || (owner && match[1] !== owner)) {
      throw new Error(userId ? "Goodreads did not open the Read shelf." : "Goodreads did not open My Books. Check that you are signed in.");
    }
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const shelf = readShelfLink(page, finalUrl, owner || match[1]);
    owner ||= match[1] || shelf?.id;
    if (owner && shelf?.total != null) return { owner, total: shelf.total };
    if (!owner || finalUrl.searchParams.get("shelf") === "read") break;
    next = shelf?.url || new URL(`/review/list/${owner}?shelf=read`, origin);
  }
  throw new Error("Goodreads did not show a total for the Read shelf.");
}
