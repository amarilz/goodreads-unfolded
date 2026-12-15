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

  function showComparison({ books, rated, affinity }) {
    const wasOpen = section.querySelector("details")?.open;
    const ratings = rated === 1 ? "1 book rated by both" : `${rated} books rated by both`;
    const summary = element("p");
    if (rated) {
      const affinityLabel = element("span", `${affinity}% affinity`);
      affinityLabel.className = "unfolded-comparison-affinity";
      summary.append(element("strong", ratings), affinityLabel);
    } else {
      summary.append("No books rated by both");
    }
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
    const { compareReadBooks, fetchNativeComparison, fetchReadShelf, summarizeComparison } =
      await import(chrome.runtime.getURL("src/profile-books.js"));
    const deadline = AbortSignal.timeout(120_000);
    const native = fetchNativeComparison(userId, AbortSignal.any([deadline, AbortSignal.timeout(20_000)]))
      .then(books => {
        showComparison(summarizeComparison(books));
        return books;
      }).catch(() => null);
    const shelves = (async () => {
      const progress = shelf => count => {
        status.textContent = `Loading comparison… ${shelf} Read shelf: ${count} books checked`;
      };
      progress("Your")(0);
      const mine = await fetchReadShelf(null, deadline, progress("Your"));
      if (mine.owner === userId) return null;
      progress("Their")(0);
      const theirs = await fetchReadShelf(userId, deadline, progress("Their"));
      return compareReadBooks(mine.entries, theirs.entries).books;
    })().catch(error => ({ error }));
    const [nativeBooks, shelfBooks] = await Promise.all([native, shelves]);
    if (shelfBooks === null) {
      section.remove();
      return;
    }
    if (shelfBooks.error) {
      if (!nativeBooks) throw shelfBooks.error;
      section.append(element("p", "Read shelves unavailable. Showing Goodreads comparison only."));
      return;
    }

    const books = new Map(shelfBooks.map(book => [book.id, book]));
    for (const book of nativeBooks || []) {
      const shelfBook = books.get(book.id);
      books.set(book.id, { ...book, mine: book.mine ?? shelfBook?.mine ?? null, theirs: book.theirs ?? shelfBook?.theirs ?? null });
    }
    showComparison(summarizeComparison([...books.values()]));
  }

  load().catch(error => {
    status.textContent = error.message || "Comparison unavailable.";
  });
})();
