(() => {
  const userId = location.pathname.match(/^\/user\/show\/(\d+)(?:-[^/]+)?\/?$/)?.[1];
  if (!userId || document.querySelector(".unfolded-profile-comparison")) return;

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  const section = element("section");
  section.className = "unfolded-theme unfolded-profile-comparison";
  section.setAttribute("aria-label", "Read books comparison");
  const status = element("p", "Loading comparison…");
  status.setAttribute("role", "status");
  section.append(status);

  const heading = document.querySelector("#profileNameTopHeading");
  const column = heading?.closest(".leftContainer")
    || document.querySelector(".mainContentFloat > .leftContainer");
  const profile = column || document.querySelector("main, .mainContentFloat, .mainContent");
  if (!profile) return;
  const header = heading?.closest(".userInfoBox, .userProfile");
  if (header?.parentElement === profile) header.after(section);
  else profile.prepend(section);

  const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

  function showComparison({ books, rated, affinity }, overlap) {
    const wasOpen = section.querySelector("details")?.open;
    const summary = element("div");

    const reading = element("p");
    if (overlap === undefined) {
      reading.textContent = "Checking reading overlap…";
    } else if (overlap === null) {
      reading.textContent = "Reading overlap unavailable";
    } else if (overlap.ratio === null) {
      reading.textContent = "No books on either Read shelf";
    } else {
      const rate = overlap.ratio > 0 && overlap.ratio < 0.001 ? "<0.1%" : percent.format(overlap.ratio);
      const context = overlap.shared === 1 ? "1 shared rating" : `${overlap.shared} shared ratings`;
      reading.append(element("strong", `${rate} reading overlap`), " · ", context);
      const totals = element("span", `${overlap.myTotal} read by you · ${overlap.theirTotal} read by them`);
      totals.className = "unfolded-comparison-context";
      reading.append(totals);
    }
    summary.append(reading);

    const ratings = element("p");
    if (rated) {
      const context = rated === 1 ? "1 book rated by both" : `${rated} books rated by both`;
      ratings.append(element("strong", `${affinity}% rating agreement`), " · ", context);
    } else {
      ratings.textContent = "No books rated by both";
    }
    summary.append(ratings);
    section.replaceChildren(summary);
    if (!rated) return;

    const details = element("details");
    details.open = Boolean(wasOpen);
    const toggle = element("summary", details.open ? "Hide rated books" : "Show rated books");
    toggle.className = "secondary";
    details.addEventListener("toggle", () => {
      toggle.textContent = details.open ? "Hide rated books" : "Show rated books";
    });
    const table = element("table");
    const head = table.createTHead().insertRow();
    for (const label of ["Book", "My rating", "Their rating"]) {
      const col = element("th", label);
      col.scope = "col";
      head.append(col);
    }
    const body = table.createTBody();
    for (const book of books.filter(book => book.difference !== null)) {
      const row = body.insertRow();
      const link = element("a", book.title);
      link.href = book.url;
      row.insertCell().append(link);
      for (const rating of [book.mine, book.theirs]) {
        const badge = element("span", `${rating}/5`);
        badge.className = "unfolded-comparison-rating";
        row.insertCell().append(badge);
      }
    }
    details.append(toggle, table);
    section.append(details);
  }

  async function load() {
    const { fetchNativeComparison, fetchReadShelfTotal, readingOverlap, summarizeComparison } =
      await import(chrome.runtime.getURL("src/profile-books.js"));
    const deadline = AbortSignal.timeout(40_000);
    const totals = Promise.allSettled([
      fetchReadShelfTotal(null, deadline),
      fetchReadShelfTotal(userId, deadline)
    ]).then(([mine, theirs]) => {
      if (mine.status === "fulfilled" && mine.value.owner === userId) return null;
      if (mine.status === "fulfilled" && theirs.status === "fulfilled") {
        return { mine: mine.value, theirs: theirs.value };
      }
      return undefined;
    });

    const books = await fetchNativeComparison(userId, deadline);
    const comparison = summarizeComparison(books);
    showComparison(comparison);
    const shelves = await totals;
    if (shelves === null) {
      section.remove();
      return;
    }
    const overlap = shelves ? readingOverlap(shelves.mine, shelves.theirs, comparison.rated) : null;
    showComparison(comparison, overlap);
  }

  load().catch(error => {
    status.textContent = error.message || "Comparison unavailable.";
  });
})();
