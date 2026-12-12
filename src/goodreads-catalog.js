const unfoldedCatalog = (() => {
  const origin = "https://www.goodreads.com";
  const bookPattern = /^\/book\/show\/(\d+)(?:[./-]|$)/;
  const editionsPattern = /^\/work\/editions\/\d+(?:[.-][^/]+)?\/?$/;
  const nativeSwitchPattern = /^\/review\/switch_edition\/\d+$/;

  function siteUrl(value, base = location.href) {
    if (!value) return null;
    try {
      const url = new URL(value, base);
      return url.origin === origin ? url : null;
    } catch {
      return null;
    }
  }

  function browseEditionsUrl(page = document, base = location.href) {
    for (const link of page.querySelectorAll('a[href*="/work/editions/"]')) {
      const url = siteUrl(link.getAttribute("href"), base);
      if (url && editionsPattern.test(url.pathname)) return url;
    }

    // Goodreads also exposes the work ID on book pages that have no expanded edition details.
    const bookData = page.getElementById("__NEXT_DATA__");
    if (bookData) {
      try {
        const cache = JSON.parse(bookData.textContent).props?.pageProps?.apolloState || {};
        const works = Object.entries(cache).filter(([key]) => key.startsWith("Work:"));
        if (works.length === 1) {
          const url = siteUrl(works[0][1].editions?.webUrl, base);
          if (url && editionsPattern.test(url.pathname)) return url;
        }
      } catch {
        // Book data is optional. Public discussion links can also identify the work.
      }
    }

    const quoteLink = page.querySelector('main a[href*="/work/quotes/"]');
    const quotesUrl = siteUrl(quoteLink?.getAttribute("href"), base);
    const workId = quotesUrl?.pathname.match(/^\/work\/quotes\/(\d+)(?:[.-]|$)/)?.[1];
    return workId ? new URL(`/work/editions/${workId}`, origin) : null;
  }

  function queryUrl(value, pageSize) {
    const url = new URL(value);
    url.searchParams.set("expanded", "true");
    url.searchParams.set("per_page", pageSize);
    return url;
  }

  function cleanText(element) {
    return element?.textContent?.replace(/\s+/g, " ").trim() || "";
  }

  function readCover(row, pageUrl) {
    const image = row.querySelector('.leftAlignedImage img, img.leftAlignedImage, .editionCover img, a[href^="/book/show/"] img');
    if (!image) return "";

    for (const attribute of ["data-src", "data-original", "src"]) {
      const value = image.getAttribute(attribute)?.trim();
      if (!value) continue;
      let url;
      try {
        url = new URL(value, pageUrl);
      } catch {
        continue;
      }
      if (url.protocol === "https:" &&
          /^(?:[a-z0-9-]+\.gr-assets\.com|m\.media-amazon\.com|images-na\.ssl-images-amazon\.com)$/i.test(url.hostname)) {
        return url.href;
      }
    }
    return "";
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
    let actionUrl;
    for (const action of row.querySelectorAll('a[data-method="post" i][href*="/review/switch_edition/"]')) {
      const target = siteUrl(action.getAttribute("href"), pageUrl);
      const targetBookId = target?.searchParams.get("book_id")?.match(/^(\d+)(?:[.-]|$)/)?.[1];
      if (target && nativeSwitchPattern.test(target.pathname) && targetBookId === id) {
        actionUrl = target.href;
        break;
      }
    }
    const canSwitch = Boolean(actionUrl);
    const current = !!actions?.querySelector('a[href^="/review/edit/"], .wtrUnshelve') && !canSwitch;

    return {
      data: { id, title, url: link.href, coverUrl: readCover(row, pageUrl), format, language, publisher, published, pages, current, canSwitch },
      actionUrl: actionUrl || null
    };
  }

  async function fetchEditionPage(url, signal) {
    const response = await fetch(url, {
      credentials: "same-origin", cache: "no-store", headers: { Accept: "text/html" }, signal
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
    const nextPage = next && next.pathname === finalUrl.pathname ? next : null;
    const range = cleanText(page.querySelector(".showingPages")).match(/Showing [\d,]+[–-]([\d,]+) of ([\d,]+)/i);
    return {
      entries,
      nextPage,
      scanned: Number(range?.[1].replaceAll(",", "")) || 0,
      total: Number(range?.[2].replaceAll(",", "")) || 0,
      token: page.querySelector('meta[name="csrf-token"]')?.getAttribute("content")
    };
  }

  async function fetchFirstPage(url, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      return { page: await fetchEditionPage(url, controller.signal), url };
    } catch (error) {
      if (!controller.signal.aborted || signal?.aborted) throw error;
      const smallerUrl = queryUrl(url, 25);
      return { page: await fetchEditionPage(smallerUrl, signal), url: smallerUrl };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }

  async function collectEditions(firstPage, { signal, isCurrent = () => true, onPage, pageSize = 100 } = {}) {
    const entries = new Map();
    const seenPages = new Set();
    let pageUrl = queryUrl(firstPage, pageSize);

    while (pageUrl) {
      if (!isCurrent()) throw new Error("The Goodreads tab changed while the request was running.");
      if (seenPages.has(pageUrl.href) || seenPages.size >= 100) {
        throw new Error("Could not finish loading all editions. Try again.");
      }
      const first = !seenPages.size && pageSize === 50
        ? await fetchFirstPage(pageUrl, signal)
        : null;
      if (first) pageUrl = first.url;
      const page = first ? first.page : await fetchEditionPage(pageUrl, signal);
      seenPages.add(pageUrl.href);
      for (const edition of page.entries) {
        if (!entries.has(edition.data.id)) entries.set(edition.data.id, { ...edition, pageUrl });
      }
      pageUrl = page.nextPage && queryUrl(page.nextPage, pageUrl.searchParams.get("per_page"));
      onPage?.(entries, {
        pages: seenPages.size, scanned: page.scanned || entries.size, total: page.total, done: !pageUrl
      });
    }
    if (!isCurrent()) throw new Error("The Goodreads tab changed while the request was running.");
    return entries;
  }

  function gridCoverUrl(coverUrl) {
    const url = new URL(coverUrl);
    if (url.hostname === "i.gr-assets.com" && url.pathname.startsWith("/images/S/compressed.photo.goodreads.com/books/")) {
      url.pathname = url.pathname.replace(/\._S[XY]\d+_(?=\.[a-z]+$)/i, "._SY475_");
    }
    return url.href;
  }

  async function loadBookEditions(url, signal) {
    const response = await fetch(url, { credentials: "same-origin", headers: { Accept: "text/html" }, signal });
    const finalUrl = siteUrl(response.url || url.href);
    if (!response.ok || !finalUrl || !bookPattern.test(finalUrl.pathname)) {
      throw new Error("Could not load the book.");
    }
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const editionsUrl = browseEditionsUrl(page, finalUrl);
    if (!editionsUrl) throw new Error("Could not find the book's editions.");
    const entries = await collectEditions(editionsUrl, { signal });
    const editions = [...entries.values()].map(entry => entry.data);
    if (!editions.some(edition => edition.language)) {
      throw new Error("Goodreads did not provide edition languages.");
    }
    return editions;
  }

  return { bookPattern, siteUrl, browseEditionsUrl, cleanText, loadBookEditions, gridCoverUrl, fetchEditionPage, collectEditions };
})();
