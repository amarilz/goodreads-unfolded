(() => {
  const { bookPattern, browseEditionsUrl, cleanText, fetchEditionPage, collectEditions } = unfoldedCatalog;
  let catalog;
  let partialCatalog;
  let lookupRequest;
  let switchRequest;

  function currentBookId() {
    return location.pathname.match(bookPattern)?.[1];
  }

  function cancelLookup() {
    const pending = lookupRequest;
    lookupRequest = undefined;
    pending?.controller.abort();
  }

  function invalidateCatalog(bookId) {
    if (catalog?.bookId === bookId) catalog.data = null;
    if (partialCatalog?.bookId === bookId) partialCatalog = undefined;
    if (lookupRequest?.bookId === bookId) cancelLookup();
  }

  function readBook() {
    return { title: cleanText(document.querySelector("main h1, h1#bookTitle")) || document.title, url: location.href };
  }

  async function lookupStatus() {
    const bookId = currentBookId();
    const data = catalog?.bookId === bookId ? catalog.data : null;
    const running = lookupRequest?.bookId === bookId;
    return {
      book: data?.book || readBook(),
      data,
      progress: running ? lookupRequest.progress : null
    };
  }

  function buildCatalog(book, entries) {
    return { book, editions: [...entries.values()].map(entry => entry.data) };
  }

  async function lookup(force = false) {
    if (switchRequest) await switchRequest.catch(() => {});

    const bookId = currentBookId();
    if (!bookId) throw new Error("Open a book page on Goodreads.");
    if (lookupRequest?.bookId === bookId) return lookupRequest.promise;
    if (!force && catalog?.bookId === bookId && catalog.data) return catalog.data;

    cancelLookup();
    const book = readBook();
    const firstPage = browseEditionsUrl();
    if (!firstPage) throw new Error("Could not find the editions page for this book.");

    const pending = {
      bookId, controller: new AbortController(),
      progress: { pages: 0, scanned: 0, total: 0, data: null }
    };
    lookupRequest = pending;
    const isCurrent = () => lookupRequest === pending && currentBookId() === bookId;
    let timeout;
    function resetTimeout() {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        const page = pending.progress.pages + 1;
        pending.controller.abort(new Error(`Goodreads took too long to load editions page ${page}. Try again.`));
      }, 25_000);
    }
    resetTimeout();
    pending.promise = collectEditions(firstPage, {
      signal: pending.controller.signal,
      isCurrent,
      pageSize: 50,
      onPage(entries, { pages, scanned, total, done }) {
        if (done || !isCurrent()) return;
        resetTimeout();
        partialCatalog = { bookId, entries };
        pending.progress = { pages, scanned, total, data: buildCatalog(book, entries) };
      }
    }).then(entries => {
      if (!isCurrent()) throw new Error("The Goodreads tab changed while the request was running.");
      const data = buildCatalog(book, entries);
      catalog = { bookId, entries, data };
      partialCatalog = undefined;
      return data;
    }).finally(() => {
      clearTimeout(timeout);
      if (lookupRequest === pending) lookupRequest = undefined;
    });
    return pending.promise;
  }

  async function performEditionChange(id, bookId, pageUrl) {
    const before = await fetchEditionPage(pageUrl);
    if (bookId !== currentBookId()) throw new Error("The Goodreads tab changed while the request was running.");
    const entry = before.entries.find(candidate => candidate.data.id === id);
    if (entry?.data.current) {
      invalidateCatalog(bookId);
      return { edition: entry.data };
    }
    if (!entry?.actionUrl || !before.token) {
      throw new Error("Goodreads does not offer a switch for this edition. Sign in and make sure the book is on one of your shelves.");
    }

    invalidateCatalog(bookId);
    const response = await fetch(entry.actionUrl, {
      method: "POST",
      credentials: "same-origin",
      body: new URLSearchParams({ authenticity_token: before.token, _method: "post" })
    });
    if (!response.ok) throw new Error(`Goodreads could not switch the edition (HTTP ${response.status}).`);

    const after = await fetchEditionPage(pageUrl);
    const saved = after.entries.find(candidate => candidate.data.id === id && candidate.data.current);
    if (!saved) throw new Error("Goodreads did not confirm the change. Check the edition on your shelves before trying again.");
    return { edition: saved.data };
  }

  async function changeEdition(id) {
    if (switchRequest) throw new Error("An edition change is already in progress.");
    const bookId = currentBookId();
    const partialEntry = partialCatalog?.bookId === bookId ? partialCatalog.entries.get(id) : null;
    const entry = partialEntry || (catalog?.bookId === bookId && catalog.entries.get(id));
    if (!entry) throw new Error("Reload the editions and try again.");

    switchRequest = performEditionChange(id, bookId, entry.pageUrl);
    try {
      return await switchRequest;
    } finally {
      switchRequest = undefined;
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !bookPattern.test(location.pathname)) return false;
    const task = message?.type === "lookup" ? () => lookup(message.force === true)
      : message?.type === "lookup-status" ? lookupStatus
      : message?.type === "change-edition" ? () => changeEdition(message.editionId) : null;
    if (!task) return false;
    task().then(data => respond({ ok: true, data }), error => respond({ ok: false, error: error.message }));
    return true;
  });
})();
