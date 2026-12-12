(() => {
  const origin = "https://www.goodreads.com";
  const bookPattern = /^\/book\/show\/(\d+)(?:[./-]|$)/;
  const editionsPattern = /^\/work\/editions\/\d+(?:[.-][^/]+)?\/?$/;
  const nativeSwitchPattern = /^\/review\/switch_edition\/\d+$/;

  let catalog;
  let lookupGeneration = 0;
  let switchInProgress = false;

  function siteUrl(value, base = location.href) {
    if (!value) return null;
    try {
      const url = new URL(value, base);
      return url.origin === origin ? url : null;
    } catch {
      return null;
    }
  }

  function browseEditionsUrl() {
    for (const link of document.querySelectorAll('a[href*="/work/editions/"]')) {
      const url = siteUrl(link.getAttribute("href"));
      if (url && editionsPattern.test(url.pathname)) return url;
    }

    // Goodreads also exposes the work ID on book pages that have no expanded edition details.
    const bookData = document.getElementById("__NEXT_DATA__");
    if (bookData) {
      try {
        const cache = JSON.parse(bookData.textContent).props?.pageProps?.apolloState || {};
        const works = Object.entries(cache).filter(([key]) => key.startsWith("Work:"));
        if (works.length === 1) {
          const url = siteUrl(works[0][1].editions?.webUrl);
          if (url && editionsPattern.test(url.pathname)) return url;
        }
      } catch {
        // Book data is optional. Public discussion links can also identify the work.
      }
    }

    const quoteLink = document.querySelector('main a[href*="/work/quotes/"]');
    const quotesUrl = siteUrl(quoteLink?.getAttribute("href"));
    const workId = quotesUrl?.pathname.match(/^\/work\/quotes\/(\d+)(?:[.-]|$)/)?.[1];
    return workId ? new URL(`/work/editions/${workId}`, origin) : null;
  }

  function queryUrl(value) {
    const url = new URL(value);
    url.searchParams.set("expanded", "true");
    url.searchParams.set("per_page", "100");
    return url;
  }

  function cleanText(element) {
    return element?.textContent?.replace(/\s+/g, " ").trim() || "";
  }

  function readEdition(row, pageUrl) {
    const titleLink = row.querySelector(".editionData a.bookTitle");
    const link = siteUrl(titleLink?.getAttribute("href"), pageUrl);
    const id = link?.pathname.match(bookPattern)?.[1];
    if (!id) return null;

    const fullTitle = cleanText(titleLink);
    const titleParts = /^(.*)\s+\(([^()]+)\)$/.exec(fullTitle);
    const title = titleParts ? titleParts[1] : fullTitle;
    const format = titleParts?.[2] || "";
    const rows = [...row.querySelectorAll(".editionData > .dataRow")].map(cleanText);
    const publication = rows.find(text => /^Published\s/i.test(text))?.replace(/^Published\s+/i, "") || "";
    const [published, publisher = ""] = publication.startsWith("by ")
      ? ["", publication.slice(3)]
      : publication.split(/\s+by\s+/i, 2);
    const pages = rows.map(text => text.match(/\b([\d,]+) pages?\b/i)?.[1]).find(Boolean) || "";
    const languageLabel = [...row.querySelectorAll(".dataTitle")]
      .find(label => /^Edition language\s*:?$/i.test(cleanText(label)));
    const language = cleanText(languageLabel?.parentElement?.querySelector(".dataValue"));
    const actions = row.querySelector(".editionActions");
    const action = actions?.querySelector('a[data-method="post"][href^="/review/switch_edition/"]');
    const actionUrl = siteUrl(action?.getAttribute("href"), pageUrl);
    const actionBookId = actionUrl?.searchParams.get("book_id")?.match(/^(\d+)(?:[.-]|$)/)?.[1];
    const canSwitch = !!actionUrl && nativeSwitchPattern.test(actionUrl.pathname) && actionBookId === id;
    const current = !!actions?.querySelector('a[href^="/review/edit/"], .wtrUnshelve') && !canSwitch;

    return {
      data: { id, title, url: link.href, format, language, publisher, published, pages, current, canSwitch },
      actionUrl: canSwitch ? actionUrl.href : null
    };
  }

  async function fetchEditionPage(url) {
    const response = await fetch(url, {
      credentials: "same-origin", cache: "no-store", headers: { Accept: "text/html" }
    });
    if (!response.ok) throw new Error(`Goodreads could not load the editions (HTTP ${response.status}).`);
    const finalUrl = siteUrl(response.url || url.href);
    if (!finalUrl || !editionsPattern.test(finalUrl.pathname)) {
      throw new Error("Open Goodreads and make sure you are signed in.");
    }
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const list = page.querySelector(".workEditions");
    if (!list) throw new Error("Goodreads returned a page without an edition list.");
    const entries = [...list.querySelectorAll(".elementList")]
      .map(row => readEdition(row, finalUrl))
      .filter(Boolean);
    const next = siteUrl(page.querySelector('a.next_page, a[rel="next"]')?.getAttribute("href"), finalUrl);
    const nextPage = next && next.pathname === finalUrl.pathname ? queryUrl(next) : null;
    return {
      entries,
      nextPage,
      token: page.querySelector('meta[name="csrf-token"]')?.getAttribute("content")
    };
  }

  async function lookup() {
    const generation = ++lookupGeneration;
    const bookUrl = location.href;
    const book = { title: cleanText(document.querySelector("main h1, h1#bookTitle")) || document.title, url: bookUrl };
    const firstPage = browseEditionsUrl();
    if (!firstPage) throw new Error("Could not find the editions page for this book.");
    const entries = new Map();
    const seenPages = new Set();
    let pageUrl = queryUrl(firstPage);

    while (pageUrl) {
      if (generation !== lookupGeneration || bookUrl !== location.href) {
        throw new Error("The Goodreads tab changed while the request was running.");
      }
      if (seenPages.has(pageUrl.href) || seenPages.size >= 50) {
        throw new Error("Could not finish loading all editions. Try again.");
      }
      seenPages.add(pageUrl.href);
      const page = await fetchEditionPage(pageUrl);
      for (const edition of page.entries) {
        if (!entries.has(edition.data.id)) entries.set(edition.data.id, { ...edition, pageUrl });
      }
      pageUrl = page.nextPage;
    }

    if (generation !== lookupGeneration || bookUrl !== location.href) throw new Error("The Goodreads tab changed while the request was running.");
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
