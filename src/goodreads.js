(() => {
  const { bookPattern, browseEditionsUrl, cleanText, fetchEditionPage, collectEditions } = unfoldedCatalog;
  let catalog;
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
    if (lookupRequest?.bookId === bookId) cancelLookup();
  }

  async function lookup(force = false) {
    if (switchRequest) await switchRequest.catch(() => {});

    const bookId = currentBookId();
    if (!bookId) throw new Error("Open a book page on Goodreads.");
    if (lookupRequest?.bookId === bookId) return lookupRequest.promise;
    if (!force && catalog?.bookId === bookId && catalog.data) return catalog.data;

    cancelLookup();
    const book = { title: cleanText(document.querySelector("main h1, h1#bookTitle")) || document.title, url: location.href };
    const firstPage = browseEditionsUrl();
    if (!firstPage) throw new Error("Could not find the editions page for this book.");

    const pending = { bookId, controller: new AbortController() };
    lookupRequest = pending;
    const isCurrent = () => lookupRequest === pending && currentBookId() === bookId;
    pending.promise = collectEditions(firstPage, {
      signal: pending.controller.signal, isCurrent
    }).then(entries => {
      if (!isCurrent()) throw new Error("The Goodreads tab changed while the request was running.");
      const data = { book, editions: [...entries.values()].map(entry => entry.data) };
      catalog = { bookId, entries, data };
      return data;
    }).finally(() => {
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
    const entry = catalog?.bookId === bookId && catalog.entries.get(id);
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
      : message?.type === "change-edition" ? () => changeEdition(message.editionId) : null;
    if (!task) return false;
    task().then(data => respond({ ok: true, data }), error => respond({ ok: false, error: error.message }));
    return true;
  });
})();
