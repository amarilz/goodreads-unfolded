(() => {
  const { bookPattern, browseEditionsUrl, cleanText, fetchEditionPage, collectEditions } = unfoldedCatalog;
  let catalog;
  let lookupGeneration = 0;
  let switchInProgress = false;

  async function lookup() {
    const generation = ++lookupGeneration;
    const bookUrl = location.href;
    const book = { title: cleanText(document.querySelector("main h1, h1#bookTitle")) || document.title, url: bookUrl };
    const firstPage = browseEditionsUrl();
    if (!firstPage) throw new Error("Could not find the editions page for this book.");
    const entries = await collectEditions(firstPage, {
      isCurrent: () => generation === lookupGeneration && bookUrl === location.href
    });
    catalog = { bookUrl, entries };
    return { book, editions: [...entries.values()].map(entry => entry.data) };
  }

  async function changeEdition(id) {
    if (switchInProgress) throw new Error("An edition change is already in progress.");
    if (!catalog || catalog.bookUrl !== location.href || !catalog.entries.has(id)) {
      throw new Error("Reload the editions and try again.");
    }

    switchInProgress = true;
    try {
      const bookUrl = catalog.bookUrl;
      const pageUrl = catalog.entries.get(id).pageUrl;
      const before = await fetchEditionPage(pageUrl);
      if (bookUrl !== location.href) throw new Error("The Goodreads tab changed while the request was running.");
      const entry = before.entries.find(candidate => candidate.data.id === id);
      if (entry?.data.current) return { edition: entry.data };
      if (!entry?.actionUrl || !before.token) {
        throw new Error("Goodreads does not offer a switch for this edition. Sign in and make sure the book is on one of your shelves.");
      }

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
    } finally {
      switchInProgress = false;
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !bookPattern.test(location.pathname)) return false;
    const task = message?.type === "lookup" ? lookup
      : message?.type === "change-edition" ? () => changeEdition(message.editionId) : null;
    if (!task) return false;
    task().then(data => respond({ ok: true, data }), error => respond({ ok: false, error: error.message }));
    return true;
  });
})();
