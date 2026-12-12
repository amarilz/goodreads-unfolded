(() => {
  const { bookPattern, siteUrl, cleanText, loadBookEditions, gridCoverUrl } = unfoldedCatalog;
  const carouselSelector = 'main section.Carousel[data-testid="carousel"]';
  const catalogs = new Map();
  let grid;
  let scan;
  let queued = false;

  function readGrid() {
    for (const carousel of document.querySelectorAll(carouselSelector)) {
      const header = carousel.querySelector(':scope > [data-testid="header"]');
      const items = carousel.querySelector('ul.CarouselGroup[data-testid="items"]');
      if (items?.children.length && /^Readers also enjoyed$/i.test(cleanText(header))) {
        carousel.classList.add("unfolded-recommendations-grid");
        return items;
      }
    }
    return null;
  }

  function recommendations() {
    return [...(grid?.children || [])].flatMap(card => {
      const link = card.querySelector("a.BookCard__stretchedLink");
      const url = siteUrl(link?.getAttribute("href"));
      const id = url?.pathname.match(bookPattern)?.[1];
      return id ? [{ card, link, url, id }] : [];
    });
  }

  function state() {
    return scan ? {
      total: scan.total, running: !scan.done, language: scan.language,
      checked: scan.checked, matched: scan.matched, unverified: scan.unverified, error: scan.error
    } : { total: recommendations().length };
  }

  function notify() {
    chrome.runtime.sendMessage({ type: "recommendations-updated", data: state() }).catch(() => {});
  }

  function restore() {
    if (scan) {
      scan.controller.abort();
      for (const undo of scan.undo.reverse()) undo();
      scan = undefined;
    }
    return state();
  }

  function arrangeRecommendations() {
    queued = false;
    const items = readGrid();
    if (grid !== items) {
      restore();
      catalogs.clear();
      grid = items;
      notify();
    }
    for (const link of grid?.querySelectorAll('a.BookCard__stretchedLink[tabindex="-1"]') || []) {
      link.tabIndex = 0;
    }
  }

  function setAttribute(run, element, name, value) {
    const original = element.getAttribute(name);
    run.undo.push(() => {
      if (original === null) element.removeAttribute(name);
      else element.setAttribute(name, original);
    });
    if (value === null) element.removeAttribute(name);
    else element.setAttribute(name, value);
  }

  function applyEdition(run, item, edition) {
    if (!edition) {
      setAttribute(run, item.card, "hidden", "");
      return;
    }
    setAttribute(run, item.link, "href", edition.url);
    setAttribute(run, item.link, "aria-label", edition.title);
    const title = item.card.querySelector('[data-testid="title"]');
    if (title) {
      const original = title.textContent;
      run.undo.push(() => { title.textContent = original; });
      title.textContent = edition.title;
    }
    const image = item.card.querySelector(".BookCard__cover img");
    if (image && edition.coverUrl) {
      const coverUrl = gridCoverUrl(edition.coverUrl);
      if (coverUrl !== edition.coverUrl) {
        image.addEventListener("error", () => { image.src = edition.coverUrl; }, {
          once: true,
          signal: run.controller.signal
        });
      }
      setAttribute(run, image, "data-unfolded-edition-cover", "");
      setAttribute(run, image, "srcset", null);
      setAttribute(run, image, "sizes", null);
      setAttribute(run, image, "src", coverUrl);
    } else if (image) {
      setAttribute(run, image, "hidden", "");
    }
  }

  async function search(run, items) {
    const { preferredEdition } = await import(chrome.runtime.getURL("src/editions.js"));
    const { signal } = run.controller;
    const pending = new Map();
    let next = 0;

    async function worker() {
      while (!signal.aborted && next < items.length) {
        const item = items[next++];
        let edition;
        try {
          let editions = catalogs.get(item.id);
          if (!editions) {
            if (!pending.has(item.id)) {
              pending.set(item.id, loadBookEditions(item.url, AbortSignal.any([signal, AbortSignal.timeout(45_000)])));
            }
            editions = await pending.get(item.id);
            if (signal.aborted) return;
            catalogs.set(item.id, editions);
          }
          edition = preferredEdition(editions, run.language);
        } catch {
          if (signal.aborted) return;
          run.unverified++;
        }
        if (signal.aborted || scan !== run || item.card.parentElement !== grid || !grid?.isConnected) return;
        applyEdition(run, item, edition);
        if (edition) run.matched++;
        run.checked++;
        notify();
      }
    }

    await Promise.all(Array.from({ length: Math.min(3, items.length) }, worker));
  }

  function start(language) {
    if (typeof language !== "string" || !language.trim() || language.length > 80) {
      throw new Error("Choose an edition language before searching.");
    }
    arrangeRecommendations();
    restore();
    const items = recommendations();
    if (!items.length) throw new Error("No related books are available on this page.");
    const run = {
      language: language.trim(), total: items.length, checked: 0, matched: 0, unverified: 0,
      undo: [], controller: new AbortController()
    };
    scan = run;
    search(run, items).catch(() => {
      run.error = "Could not check the related books. Restore the list and try again.";
    }).finally(() => {
      if (scan !== run) return;
      run.done = true;
      notify();
    });
    return state();
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    try {
      if (message?.type === "recommendations-status") respond({ ok: true, data: state() });
      if (message?.type === "recommendations-start") respond({ ok: true, data: start(message.language) });
      if (message?.type === "recommendations-restore") respond({ ok: true, data: restore() });
    } catch (error) {
      respond({ ok: false, error: error.message });
    }
  });

  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(arrangeRecommendations);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["tabindex"]
  });
  arrangeRecommendations();
})();
