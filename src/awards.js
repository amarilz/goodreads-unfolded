(() => {
  const { bookPattern, siteUrl, browseEditionsUrl, collectEditions, cleanText } = unfoldedCatalog;
  let scan = null;
  const nomineeCatalogs = new Map();

  function findNominees() {
    const heading = [...document.querySelectorAll(".pollContents h2")]
      .find(element => /^All Nominees\b/i.test(cleanText(element)));
    return [...(heading?.closest(".pollContents")?.querySelectorAll(":scope > .pollAnswer") || [])]
      .flatMap(card => {
        const link = card.querySelector("a.pollAnswer__bookLink");
        const url = siteUrl(link?.getAttribute("href"));
        return url && bookPattern.test(url.pathname) ? [{ card, link, url }] : [];
      });
  }

  function getStatus() {
    const languages = [...new Set([...nomineeCatalogs.values()].flatMap(editions =>
      editions.map(edition => edition.language).filter(Boolean)
    ))];
    if (!scan) {
      return { running: false, applied: false, total: findNominees().length, checked: 0, languages };
    }
    return {
      running: scan.running,
      applied: true,
      total: scan.total,
      language: scan.language,
      languages,
      checked: scan.matched + scan.hidden + scan.unverified,
      matched: scan.matched,
      hidden: scan.hidden,
      unverified: scan.unverified,
      error: scan.error
    };
  }

  function editAttribute(scanRun, element, name, value) {
    const original = element.getAttribute(name);
    scanRun.undo.push(() => {
      if (original === null) element.removeAttribute(name);
      else element.setAttribute(name, original);
    });
    if (value === null) element.removeAttribute(name);
    else element.setAttribute(name, value);
  }

  function gridCoverUrl(coverUrl) {
    const url = new URL(coverUrl);
    if (url.hostname === "i.gr-assets.com" && url.pathname.startsWith("/images/S/compressed.photo.goodreads.com/books/")) {
      url.pathname = url.pathname.replace(/\._S[XY]\d+_(?=\.[a-z]+$)/i, "._SY475_");
    }
    return url.href;
  }

  function replaceCover(scanRun, image, edition) {
    const { width, height } = image.getBoundingClientRect();
    if (width > 0 && height > 0) {
      editAttribute(scanRun, image, "style", image.getAttribute("style"));
      Object.assign(image.style, {
        width: `${width}px`, height: `${height}px`, maxWidth: "100%", objectFit: "contain"
      });
    }

    for (const name of ["srcset", "sizes", "data-src", "data-original"]) {
      editAttribute(scanRun, image, name, null);
    }

    const coverUrl = gridCoverUrl(edition.coverUrl);
    if (coverUrl !== edition.coverUrl) {
      image.addEventListener("error", () => { image.src = edition.coverUrl; }, {
        once: true,
        signal: scanRun.controller.signal
      });
    }
    editAttribute(scanRun, image, "src", coverUrl);
    editAttribute(scanRun, image, "alt", edition.title);
    editAttribute(scanRun, image, "title", edition.title);
  }

  function showSelectedEdition(scanRun, nominee, edition) {
    const { link } = nominee;
    editAttribute(scanRun, link, "href", edition.url);
    editAttribute(scanRun, link, "aria-label", edition.title);
    const image = link.querySelector("img");
    if (image && edition.coverUrl) replaceCover(scanRun, image, edition);

    const caption = document.createElement("span");
    caption.className = "unfolded-edition-title";
    caption.textContent = edition.title;
    link.append(caption);
    scanRun.undo.push(() => caption.remove());
  }

  async function loadNomineeEditions(url, signal) {
    const response = await fetch(url, { credentials: "same-origin", headers: { Accept: "text/html" }, signal });
    const finalUrl = siteUrl(response.url || url.href);
    if (!response.ok || !finalUrl || !bookPattern.test(finalUrl.pathname)) {
      throw new Error("Could not load a nominee.");
    }
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const editionsUrl = browseEditionsUrl(page, finalUrl);
    if (!editionsUrl) throw new Error("Could not find the nominee's editions.");
    const entries = await collectEditions(editionsUrl, { signal });
    const editions = [...entries.values()].map(entry => entry.data);
    if (!editions.some(edition => edition.language)) {
      throw new Error("Goodreads did not provide edition languages.");
    }
    return editions;
  }

  async function searchNominees(scanRun, nominees) {
    const { preferredEdition } = await import(chrome.runtime.getURL("src/editions.js"));
    const pending = new Map();
    const { signal } = scanRun.controller;
    let next = 0;

    async function worker() {
      while (!signal.aborted && next < nominees.length) {
        const nominee = nominees[next++];
        const id = nominee.url.pathname.match(bookPattern)[1];
        try {
          let editions = nomineeCatalogs.get(id);
          if (!editions) {
            if (!pending.has(id)) pending.set(id, loadNomineeEditions(nominee.url, signal));
            editions = await pending.get(id);
            if (signal.aborted) return;
            nomineeCatalogs.set(id, editions);
          }
          const edition = preferredEdition(editions, scanRun.language);
          if (edition) {
            showSelectedEdition(scanRun, nominee, edition);
            scanRun.matched++;
          } else {
            editAttribute(scanRun, nominee.card, "hidden", "");
            scanRun.hidden++;
          }
        } catch {
          if (signal.aborted) return;
          scanRun.unverified++;
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(3, nominees.length) }, worker));
  }

  function start(language) {
    if (typeof language !== "string" || !language.trim() || language.length > 80) {
      throw new Error("Choose an edition language before searching.");
    }
    const selectedLanguage = language.trim();
    if (scan?.language === selectedLanguage) return getStatus();
    if (scan) restore();
    const nominees = findNominees();
    if (!nominees.length) throw new Error("Could not find the All Nominees grid on this page.");

    const scanRun = {
      running: true, language: selectedLanguage, total: nominees.length, matched: 0, hidden: 0, unverified: 0,
      undo: [], controller: new AbortController()
    };
    scan = scanRun;
    searchNominees(scanRun, nominees).catch(() => {
      scanRun.error = "Could not start the search. Restore the list and try again.";
    }).finally(() => {
      scanRun.running = false;
    });
    return getStatus();
  }

  function restore() {
    if (scan) {
      const previous = scan;
      scan = null;
      previous.controller.abort();
      for (const undo of previous.undo.reverse()) undo();
    }
    return getStatus();
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    const action = {
      "awards-status": getStatus,
      "awards-start": start,
      "awards-restore": restore
    }[message?.type];
    if (typeof action !== "function" || !["awards-status", "awards-start", "awards-restore"].includes(message.type)) return;
    try {
      respond({ ok: true, data: action(message.language) });
    } catch (error) {
      respond({ ok: false, error: error.message });
    }
  });
})();
