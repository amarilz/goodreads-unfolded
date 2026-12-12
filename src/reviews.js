(() => {
  const { bookPattern, siteUrl } = unfoldedCatalog;
  const duplicateClass = "unfolded-review-duplicate";
  const dates = new Intl.DateTimeFormat("en-US", { dateStyle: "long" });
  const marked = new Set();
  let active;
  let revision = 0;
  let pendingSync;

  function create(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function reviewPath(value) {
    return siteUrl(value)?.pathname.match(/^\/review\/show\/\d+(?=$|\/|[.-])/)?.[0] || "";
  }

  function textFromHtml(html) {
    const template = document.createElement("template");
    template.innerHTML = html.replace(/<br\s*\/?>|<\/p>/gi, "$&\n");
    template.content.querySelectorAll("script, style").forEach(element => element.remove());
    return template.content.textContent.trim();
  }

  function renderReview(review) {
    const card = create("article", "", "unfolded-review-card");
    const title = create("h4", review.creator?.name || "Goodreads reviewer");
    const path = reviewPath(review.shelving?.webUrl);
    if (path) {
      const link = create("a", title.textContent);
      link.href = path;
      title.replaceChildren(link);
    }
    const timestamp = new Date(Number(review.createdAt));
    const date = Number(review.createdAt) && !Number.isNaN(timestamp.getTime()) ? dates.format(timestamp) : "";
    const rating = Number(review.preciseRating || review.rating);
    const metadata = [rating > 0 && `${rating}/5`, date].filter(Boolean).join(" · ");
    const body = create("p", textFromHtml(review.text), "unfolded-review-body");
    card.append(title);
    if (metadata) card.append(create("p", metadata, "unfolded-review-meta"));
    if (review.spoilerStatus) {
      const details = create("details");
      details.append(create("summary", "Show spoiler"), body);
      card.append(details);
      return card;
    }

    card.append(body);
    const fullText = body.textContent;
    if (fullText.length > 560) {
      const preview = fullText.slice(0, 360).trimEnd() + "…";
      body.id = `unfolded-review-text-${encodeURIComponent(review.id)}`;
      body.textContent = preview;
      const toggle = create("button", "Read full review", "unfolded-review-toggle");
      toggle.type = "button";
      toggle.setAttribute("aria-controls", body.id);
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", () => {
        const expand = toggle.getAttribute("aria-expanded") === "false";
        body.textContent = expand ? fullText : preview;
        toggle.textContent = expand ? "Show less" : "Read full review";
        toggle.setAttribute("aria-expanded", String(expand));
      });
      card.append(toggle);
    }
    return card;
  }

  function reviewHost() {
    const community = document.querySelector("#ReviewsSection .ReviewsSection__listHeader ~ .ReviewsList");
    return community || [...document.querySelectorAll(".ReviewsList")].find(list => list.querySelector("article.ReviewCard"));
  }

  function clearDuplicates() {
    for (const card of marked) card.classList.remove(duplicateClass);
    marked.clear();
  }

  function syncPage() {
    if (!active?.section) return;
    const host = reviewHost();
    if (host && host.previousElementSibling !== active.section) {
      host.before(active.section);
    } else if (!host && !active.section.isConnected) {
      document.querySelector("#ReviewsSection, .BookPage__reviewsSection")?.append(active.section);
    }

    clearDuplicates();
    if (!host || !active.section.isConnected) return;
    const displayedPaths = new Set([...active.entries.values()].map(review => reviewPath(review.shelving?.webUrl)).filter(Boolean));
    for (const article of host.querySelectorAll("article.ReviewCard")) {
      const link = article.querySelector('a[href*="/review/show/"]');
      if (displayedPaths.has(reviewPath(link?.getAttribute("href")))) {
        article.classList.add(duplicateClass);
        marked.add(article);
      }
    }
  }

  function status() {
    if (!active) return { active: false };
    return {
      active: true,
      language: active.language,
      matched: active.entries.size,
      total: active.total,
      loading: active.loading,
      error: active.error
    };
  }

  function publishStatus() {
    chrome.runtime.sendMessage({ type: "reviews-updated", data: status() }).catch(() => {
      // The panel may be closed while a review page is loading.
    });
  }

  function render(view) {
    const section = view.section || create("section", "", "unfolded-review-section");
    section.setAttribute("aria-label", `${view.language} reviews`);
    const heading = create("h3", `${view.language} reviews`);
    const summary = create("p", view.error || (view.entries.size
      ? `${view.entries.size} of ${view.total ?? view.entries.size} Goodreads reviews loaded`
      : "Goodreads found no reviews in this language."), "unfolded-review-meta");
    const cards = [...view.entries.values()].map(renderReview);
    section.replaceChildren(heading, summary, ...cards);
    if (view.next) {
      const more = create("button", view.loading ? "Loading…" : "Load more reviews", "unfolded-review-more");
      more.type = "button";
      more.disabled = view.loading;
      more.addEventListener("click", async () => {
        await loadMore(view);
        publishStatus();
      });
      section.append(more);
    }
    view.section = section;
    syncPage();
  }

  async function loadMore(view) {
    if (active !== view || view.loading) return;
    view.loading = true;
    view.error = "";
    if (view.section) render(view);
    try {
      const page = await view.fetchReviewPage({
        workId: view.workId, languageCode: view.code, after: view.next, signal: view.controller.signal, fetcher: fetch
      });
      if (active !== view) return;
      for (const review of page.entries) view.entries.set(review.id, review);
      view.total = page.total;
      view.next = page.next !== view.next ? page.next : "";
    } catch (error) {
      if (active === view) view.error = error.message || "Could not load Goodreads reviews.";
    } finally {
      if (active === view) {
        view.loading = false;
        if (!view.error || view.section) render(view);
      }
    }
  }

  const observer = new MutationObserver(changes => {
    if (!active?.section || !changes.some(change => {
      const parent = change.target.nodeType === Node.ELEMENT_NODE ? change.target : change.target.parentElement;
      return parent?.closest(".ReviewsList") ||
        [...change.addedNodes, ...change.removedNodes].some(node => node.nodeType === Node.ELEMENT_NODE &&
          (node.matches(".ReviewsList, #ReviewsSection") || node.querySelector(".ReviewsList, #ReviewsSection")));
    })) return;
    clearTimeout(pendingSync);
    pendingSync = setTimeout(syncPage, 100);
  });

  function reset() {
    const previous = active;
    active = null;
    observer.disconnect();
    clearTimeout(pendingSync);
    previous?.controller.abort();
    previous?.section?.remove();
    clearDuplicates();
  }

  async function prioritize(language, scroll) {
    if (typeof language !== "string" || !language.trim() || language.length > 80) {
      throw new Error("Choose a preferred language first.");
    }

    const requestId = ++revision;
    const [{ reviewLanguageCode }, { findReviewWorkId, fetchReviewPage }] = await Promise.all([
      import(chrome.runtime.getURL("src/review-language.js")),
      import(chrome.runtime.getURL("src/review-source.js"))
    ]);
    if (requestId !== revision) return status();
    const code = reviewLanguageCode(language);
    if (!code) throw new Error(`Could not recognize the review language "${language}".`);
    const bookId = location.pathname.match(bookPattern)?.[1];
    let state;
    try {
      state = JSON.parse(document.getElementById("__NEXT_DATA__")?.textContent || "{}").props?.pageProps?.apolloState;
    } catch {
      throw new Error("Goodreads did not provide the book data for reviews.");
    }
    const workId = findReviewWorkId(state, bookId);
    if (!workId) throw new Error("Could not identify this book for the Goodreads review filter.");

    reset();
    const view = {
      language, code, workId, fetchReviewPage, controller: new AbortController(),
      entries: new Map(), next: "", loading: false
    };
    active = view;
    observer.observe(document.body, { childList: true, subtree: true });
    await loadMore(view);
    if (active === view && scroll && view.section) {
      view.section.scrollIntoView({ block: "start" });
    }
    return status();
  }

  function restore() {
    revision++;
    reset();
    return status();
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    const task = message?.type === "reviews-prioritize" ? () => prioritize(message.language, message.scroll)
      : message?.type === "reviews-restore" ? restore
      : message?.type === "reviews-status" ? status : null;
    if (!task) return;
    Promise.resolve().then(task).then(
      data => respond({ ok: true, data }),
      error => respond({ ok: false, error: error.message })
    );
    return true;
  });
})();
