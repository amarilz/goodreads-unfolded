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

  function queryUrl(value) {
    const url = new URL(value);
    url.searchParams.set("expanded", "true");
    url.searchParams.set("per_page", "100");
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
    const action = actions?.querySelector('a[data-method="post"][href^="/review/switch_edition/"]');
    const actionUrl = siteUrl(action?.getAttribute("href"), pageUrl);
    const actionBookId = actionUrl?.searchParams.get("book_id")?.match(/^(\d+)(?:[.-]|$)/)?.[1];
    const canSwitch = !!actionUrl && nativeSwitchPattern.test(actionUrl.pathname) && actionBookId === id;
    const current = !!actions?.querySelector('a[href^="/review/edit/"], .wtrUnshelve') && !canSwitch;

    return {
      data: { id, title, url: link.href, coverUrl: readCover(row, pageUrl), format, language, publisher, published, pages, current, canSwitch },
      actionUrl: canSwitch ? actionUrl.href : null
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
    const nextPage = next && next.pathname === finalUrl.pathname ? queryUrl(next) : null;
    return {
      entries,
      nextPage,
      token: page.querySelector('meta[name="csrf-token"]')?.getAttribute("content")
    };
  }

  async function collectEditions(firstPage, { signal, isCurrent = () => true } = {}) {
    const entries = new Map();
    const seenPages = new Set();
    let pageUrl = queryUrl(firstPage);

    while (pageUrl) {
      if (!isCurrent()) throw new Error("The Goodreads tab changed while the request was running.");
      if (seenPages.has(pageUrl.href) || seenPages.size >= 50) {
        throw new Error("Could not finish loading all editions. Try again.");
      }
      seenPages.add(pageUrl.href);
      const page = await fetchEditionPage(pageUrl, signal);
      for (const edition of page.entries) {
        if (!entries.has(edition.data.id)) entries.set(edition.data.id, { ...edition, pageUrl });
      }
      pageUrl = page.nextPage;
    }
    if (!isCurrent()) throw new Error("The Goodreads tab changed while the request was running.");
    return entries;
  }

  return { bookPattern, siteUrl, browseEditionsUrl, cleanText, fetchEditionPage, collectEditions };
})();
