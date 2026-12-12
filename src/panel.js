import { allFormats, allLanguages, choices, commonLanguages, defaultLanguage, initialFormat, languageEditions, visibleEditions } from "./editions.js";

const get = id => document.getElementById(id);
const refresh = get("refresh");
const findBookEditions = get("find-book-editions");
const language = get("language");
const format = get("format");
const feedback = get("feedback");
const editionProgress = get("edition-progress");
const catalog = get("catalog");
const results = get("results");
const confirmation = get("confirmation");
const awards = get("awards");
const findAwardEditions = get("find-award-editions");
const restoreAwards = get("restore-awards");
const awardsSummary = get("awards-summary");
const reviews = get("reviews");
const prioritizeReviews = get("prioritize-reviews");
const restoreReviews = get("restore-reviews");
const reviewsSummary = get("reviews-summary");
const recommendations = get("recommendations");
const recommendationsSummary = get("recommendations-summary");
const findRecommendations = get("find-recommendations");
const restoreRecommendations = get("restore-recommendations");
const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

let activeTab;
let book;
let editions = [];
let loading = false;
let loaded = false;
let changing = false;
let generation = 0;
let pendingEdition;
let editionTimer;
let shownPages = -1;
let editionRevision = 0;
let partialCatalog = false;
let selectedFormat = null;
let awardsTimer;
let awardsRevision = 0;
let preferredLanguage = defaultLanguage;
let awardsApplied = false;
let reviewsActive = false;
let reviewsUpdating = false;
let reviewsRevision = 0;

function status(message = "", kind = "info") {
  feedback.textContent = message;
  feedback.hidden = !message;
  feedback.dataset.kind = kind;
}

function isBookPage(url) {
  return /^https:\/\/www\.goodreads\.com\/book\/show\/\d+(?:[./?#-]|$)/.test(url || "");
}

function isAwardsPage(url) {
  return /^https:\/\/www\.goodreads\.com\/choiceawards\/[^/?#]+/.test(url || "");
}

async function request(tabId, message) {
  let response;
  try {
    response = await chrome.tabs.sendMessage(tabId, message);
  } catch {
    throw new Error("Reload the Goodreads tab and try again.");
  }
  if (!response?.ok) throw new Error(response?.error || "Goodreads did not return a response.");
  return response.data;
}

function replaceOptions(select, values, emptyLabel, selected) {
  const options = values.map(value => new Option(value, value));
  if (emptyLabel) options.unshift(new Option(emptyLabel, ""));
  select.replaceChildren(...options);
  select.value = selected;
}

function setLanguageOptions(available, selected, includeAll) {
  const values = choices([...commonLanguages, ...available, preferredLanguage, selected]
    .map(value => ({ value })), "value");
  replaceOptions(language, values, includeAll ? "All languages" : "", selected);
}

function resetFormat() {
  const languageMatches = languageEditions(editions, language.value);
  const preferred = initialFormat(languageMatches);
  replaceOptions(format, choices(languageMatches, "format"), "All formats", preferred || allFormats);
}

function showDate(value) {
  const timestamp = Date.parse(value.replace(/(\d)(st|nd|rd|th)\b/gi, "$1") + " UTC");
  return /^\d{4}$/.test(value) || Number.isNaN(timestamp) ? value : dateFormatter.format(timestamp);
}

function render() {
  const current = editions.find(edition => edition.current);
  const currentEdition = get("current-edition");
  currentEdition.hidden = !current;
  if (current) currentEdition.textContent = `Current edition · ${[current.title, current.format].filter(Boolean).join(" · ")}`;

  const matchingLanguage = languageEditions(editions, language.value);
  const matches = visibleEditions(matchingLanguage, format.value);
  const count = matches.length === 1 ? "1 edition" : `${matches.length} editions`;
  get("results-count").textContent = matches.length
    ? `${count} · Newest first`
    : partialCatalog ? "No matching editions found yet."
      : matchingLanguage.length ? "No editions in this format." : "No editions in this language.";
  const cards = matches.map(edition => {
    const card = get("edition-template").content.firstElementChild.cloneNode(true);
    if (edition.coverUrl) {
      const cover = card.querySelector("[data-cover]");
      cover.addEventListener("load", () => { cover.classList.add("is-loaded"); }, { once: true });
      cover.addEventListener("error", () => { cover.classList.remove("is-loaded"); }, { once: true });
      cover.src = edition.coverUrl;
    }

    const link = card.querySelector("[data-title]");
    link.textContent = edition.title;
    link.href = edition.url;
    const label = card.querySelector("[data-format]");
    label.textContent = edition.format || "Format not listed";
    const date = card.querySelector("[data-date]");
    date.textContent = edition.published ? showDate(edition.published) : "";
    const details = card.querySelector("[data-details]");
    details.textContent = [edition.publisher, edition.pages && `${edition.pages} ${edition.pages === "1" ? "page" : "pages"}`].filter(Boolean).join(" · ");
    details.hidden = !details.textContent;
    card.querySelector("[data-current]").hidden = !edition.current;

    const button = card.querySelector("button");
    button.hidden = edition.current;
    button.disabled = changing;
    button.addEventListener("click", () => {
      pendingEdition = edition;
      get("confirmation-edition").textContent = [edition.title, edition.format].filter(Boolean).join(" · ");
      get("confirmation-description").textContent = edition.canSwitch
        ? "Goodreads will update the edition saved to your shelves."
        : "The extension will check whether Goodreads allows this edition on your shelves.";
      confirmation.returnValue = "";
      confirmation.showModal();
    });
    return card;
  });
  results.replaceChildren(...cards);
}

function showBook(data) {
  book = data;
  get("book-title").textContent = book.title;
  get("book-section").hidden = false;
}

function showCatalog(data, previousLanguage = preferredLanguage, previousFormat = null) {
  showBook(data.book);
  editions = data.editions;
  findBookEditions.hidden = true;
  refresh.hidden = false;
  setLanguageOptions(choices(editions, "language"), previousLanguage, true);
  resetFormat();
  if (previousFormat !== null && [...format.options].some(option => option.value === previousFormat)) {
    format.value = previousFormat;
  }
  catalog.hidden = false;
  render();
}

function showAwards(state) {
  awardsApplied = state.applied;
  if (!state.running) setLanguageOptions(state.languages || [], preferredLanguage, false);
  findAwardEditions.textContent = `Find ${preferredLanguage} editions`;
  findAwardEditions.hidden = state.applied;
  findAwardEditions.disabled = !state.total;
  restoreAwards.hidden = !state.applied;
  restoreAwards.disabled = false;
  get("awards-shelf-note").hidden = !state.matched;
  if (state.running) {
    awardsSummary.textContent = `Checked ${state.checked} of ${state.total} nominees…`;
  } else if (state.applied) {
    const found = `${state.matched} ${state.language} ${state.matched === 1 ? "edition" : "editions"}`;
    const hidden = state.hidden === 1 ? "1 book hidden" : `${state.hidden} books hidden`;
    awardsSummary.textContent = [found, hidden, state.unverified && `${state.unverified} could not be checked`]
      .filter(Boolean).join(" · ");
  } else {
    awardsSummary.textContent = state.total
      ? `${state.total} nominees · Covers update on the Goodreads page.`
      : "Open a Choice Awards category with an All Nominees grid.";
  }
  status(state.error || "", state.error ? "error" : "info");
}

async function updateAwards(type = "awards-status") {
  const requestId = generation;
  const revision = ++awardsRevision;
  clearTimeout(awardsTimer);
  try {
    const message = type === "awards-start" ? { type, language: preferredLanguage } : { type };
    const state = await request(activeTab.id, message);
    if (requestId !== generation || revision !== awardsRevision) return;
    if (state.applied && state.language !== preferredLanguage) {
      await updateAwards("awards-restore");
      return;
    }
    showAwards(state);
    if (state.running) awardsTimer = setTimeout(() => updateAwards(), 450);
  } catch (error) {
    if (requestId !== generation || revision !== awardsRevision) return;
    status(error.message, "error");
    findAwardEditions.disabled = false;
    restoreAwards.disabled = false;
  }
}

function showReviews(data) {
  reviewsActive = data.active;
  prioritizeReviews.textContent = `Show ${preferredLanguage} reviews first`;
  prioritizeReviews.hidden = data.active;
  restoreReviews.hidden = !data.active;
  reviewsSummary.hidden = !data.active;
  if (data.active) {
    reviewsSummary.textContent = data.error || (data.loading
      ? `Loading ${data.language} reviews from Goodreads…`
      : data.matched
        ? `${data.matched} of ${data.total ?? data.matched} ${data.language} reviews shown first`
        : `Goodreads found no reviews in ${data.language}.`);
  }
}

async function updateReviews(type = "reviews-status", scroll = false) {
  const requestId = generation;
  const revision = ++reviewsRevision;
  reviewsUpdating = true;
  prioritizeReviews.disabled = true;
  restoreReviews.disabled = true;
  if (type === "reviews-prioritize") {
    reviewsSummary.hidden = false;
    reviewsSummary.textContent = `Loading ${preferredLanguage} reviews from Goodreads…`;
  }
  try {
    const data = await request(activeTab.id, { type, language: preferredLanguage, scroll });
    if (requestId !== generation || revision !== reviewsRevision) return;
    if (data.active && data.language !== preferredLanguage) {
      await updateReviews("reviews-prioritize");
      return;
    }
    showReviews(data);
  } catch (error) {
    if (requestId !== generation || revision !== reviewsRevision) return;
    reviewsSummary.hidden = false;
    reviewsSummary.textContent = error.message;
  } finally {
    if (requestId === generation && revision === reviewsRevision) {
      reviewsUpdating = false;
      prioritizeReviews.disabled = false;
      restoreReviews.disabled = false;
    }
  }
}

function showRecommendations(state) {
  recommendations.hidden = !state.total;
  findRecommendations.textContent = `Find ${preferredLanguage} editions`;
  findRecommendations.hidden = Boolean(state.language);
  findRecommendations.disabled = false;
  restoreRecommendations.hidden = !state.language;
  restoreRecommendations.disabled = false;
  restoreRecommendations.textContent = state.running ? "Cancel search" : "Restore original recommendations";
  const summary = state.language ? [
    state.running ? `Checked ${state.checked} of ${state.total} books…` : `${state.matched} of ${state.total} available in ${state.language}`,
    state.unverified ? `${state.unverified} could not be verified` : ""
  ].filter(Boolean).join(" · ") : "";
  recommendationsSummary.textContent = state.error || summary;
  recommendationsSummary.hidden = !recommendationsSummary.textContent;
}

async function updateRecommendations(type = "recommendations-status") {
  const requestId = generation;
  try {
    const data = await request(activeTab.id, { type, language: preferredLanguage });
    if (requestId !== generation) return;
    if (data.language && data.language !== preferredLanguage) {
      await updateRecommendations("recommendations-restore");
      return;
    }
    showRecommendations(data);
  } catch (error) {
    if (requestId !== generation || type === "recommendations-status") return;
    recommendationsSummary.textContent = error.message;
    recommendationsSummary.hidden = false;
    findRecommendations.disabled = false;
    restoreRecommendations.disabled = false;
  }
}

function showEditionProgress(progress) {
  if (progress.pages === shownPages) return;
  shownPages = progress.pages;
  editionProgress.hidden = false;
  const percent = progress.total ? Math.min(99, Math.floor(100 * progress.scanned / progress.total)) : null;
  editionProgress.textContent = percent === null
    ? (progress.pages ? `Finding editions… ${progress.pages} pages loaded` : "0% · Waiting for the first page from Goodreads…")
    : `Finding editions… ${percent}% · ${progress.scanned} of ${progress.total} editions checked`;
  if (!progress.data) return;
  partialCatalog = true;
  showCatalog(progress.data, language.value, selectedFormat);
  refresh.disabled = true;
}

function finishEditionSearch(data) {
  partialCatalog = false;
  showCatalog(data, language.value, selectedFormat);
  editionProgress.textContent = "Search complete · 100%";
  editionProgress.hidden = false;
  status();
}

function showInterruptedSearch(message) {
  editionProgress.textContent = editionProgress.textContent.replace(/^Finding editions… /, "Search interrupted · ")
    .replace(/^0% · .+$/, "0% · No pages received");
  status(message, "error");
}

function stopEditionSearch() {
  clearTimeout(editionTimer);
  editionRevision++;
  loading = false;
  findBookEditions.disabled = false;
  findBookEditions.textContent = "Find editions";
  refresh.disabled = false;
}

function watchEditionSearch(requestId, tabId, resumed = false) {
  const revision = editionRevision;
  const isCurrent = () => requestId === generation && revision === editionRevision && loading;
  editionTimer = setTimeout(async () => {
    try {
      const result = await request(tabId, { type: "lookup-status" });
      if (!isCurrent()) return;
      if (result.progress) {
        showEditionProgress(result.progress);
        watchEditionSearch(requestId, tabId, resumed);
      } else if (resumed) {
        if (result.data) finishEditionSearch(result.data);
        else {
          showInterruptedSearch("The search stopped. Try finding editions again.");
        }
        stopEditionSearch();
      }
    } catch (error) {
      if (!isCurrent() || !resumed) return;
      showInterruptedSearch(error.message);
      stopEditionSearch();
    }
  }, 450);
}

async function fetchEditions(force = false) {
  if (loading || changing || !isBookPage(activeTab?.url)) return;
  const requestId = generation;
  const revision = editionRevision;
  const isCurrent = () => requestId === generation && revision === editionRevision;
  const tabId = activeTab.id;
  loading = true;
  findBookEditions.disabled = true;
  findBookEditions.textContent = "Finding editions…";
  refresh.disabled = true;
  selectedFormat = force ? format.value : null;
  shownPages = -1;
  status();
  showEditionProgress({ pages: 0 });
  watchEditionSearch(requestId, tabId);
  try {
    const data = await request(tabId, { type: "lookup", force });
    if (!isCurrent()) return;
    finishEditionSearch(data);
    loaded = true;
  } catch (error) {
    if (isCurrent()) {
      showInterruptedSearch(error.message);
    }
  } finally {
    if (isCurrent()) {
      stopEditionSearch();
    }
  }
}

async function load(reset = false) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const samePage = tab?.id === activeTab?.id && tab?.url === activeTab?.url;
  if (samePage && !reset && (loaded || loading)) return;

  const requestId = ++generation;
  clearTimeout(awardsTimer);
  clearTimeout(editionTimer);
  editionProgress.hidden = true;
  shownPages = -1;
  selectedFormat = null;
  partialCatalog = false;
  awardsRevision++;
  awardsApplied = false;
  reviewsRevision++;
  reviewsUpdating = false;
  activeTab = tab;
  loaded = false;
  loading = false;
  if (confirmation.open) {
    pendingEdition = null;
    confirmation.close();
  }
  get("book-section").hidden = true;
  get("current-edition").hidden = true;
  catalog.hidden = true;
  const awardsPage = isAwardsPage(tab?.url);
  const bookPage = isBookPage(tab?.url);
  awards.hidden = !awardsPage;
  refresh.hidden = true;
  refresh.disabled = false;
  findBookEditions.hidden = !bookPage;
  findBookEditions.textContent = "Find editions";
  findBookEditions.disabled = true;
  recommendations.hidden = true;
  reviews.hidden = !bookPage;
  showReviews({ active: false });
  get("language-preference").hidden = !awardsPage && !bookPage;
  if (awardsPage || bookPage) setLanguageOptions([], preferredLanguage, bookPage);
  if (awardsPage) {
    findAwardEditions.textContent = `Find ${preferredLanguage} editions`;
    findAwardEditions.hidden = false;
    findAwardEditions.disabled = true;
    restoreAwards.hidden = true;
    awardsSummary.textContent = "Looking for All Nominees…";
    get("awards-shelf-note").hidden = true;
    status();
    if (tab.status !== "loading") {
      loaded = true;
      await updateAwards();
    }
    return;
  }
  if (!bookPage) {
    status("Open a Goodreads book page or a Choice Awards category.");
    return;
  }
  if (tab.status === "loading") {
    status("Waiting for the book page to load…");
    return;
  }

  loading = true;
  let resumedSearch = false;
  updateReviews();
  updateRecommendations();
  status();
  try {
    const result = await request(tab.id, { type: "lookup-status" });
    if (requestId !== generation) return;
    showBook(result.book);
    if (result.progress) {
      resumedSearch = true;
      showEditionProgress(result.progress);
      watchEditionSearch(requestId, tab.id, true);
    } else if (result.data) {
      showCatalog(result.data, language.value);
    }
    loaded = true;
  } catch (error) {
    if (requestId === generation) status(error.message, "error");
  } finally {
    if (requestId === generation && !resumedSearch) stopEditionSearch();
  }
}

confirmation.addEventListener("close", async () => {
  const edition = pendingEdition;
  pendingEdition = null;
  if (confirmation.returnValue !== "confirm" || !edition || changing) return;

  const requestId = generation;
  const tabId = activeTab.id;
  const wasSearching = loading;
  stopEditionSearch();
  changing = true;
  refresh.disabled = true;
  render();
  status("Switching edition…");
  try {
    const result = await request(tabId, { type: "change-edition", editionId: edition.id });
    if (requestId !== generation) return;
    editionProgress.hidden = true;
    editions = editions.map(item => item.id === edition.id ? result.edition : { ...item, current: false, canSwitch: false });
    render();
    status("Edition updated on Goodreads.");
    try {
      const updated = await request(tabId, { type: "lookup" });
      if (requestId === generation) showCatalog(updated, language.value, format.value);
    } catch {
      // The confirmed change remains visible. The user can retry loading edition actions.
    }
  } catch (error) {
    if (requestId === generation) {
      status(error.message, "error");
      if (wasSearching) {
        loading = true;
        watchEditionSearch(requestId, tabId, true);
      }
    }
  } finally {
    changing = false;
    if (requestId === generation) {
      refresh.disabled = loading;
      render();
    } else if (loaded) {
      render();
    }
  }
});

findAwardEditions.addEventListener("click", () => {
  findAwardEditions.disabled = true;
  updateAwards("awards-start");
});
restoreAwards.addEventListener("click", () => {
  restoreAwards.disabled = true;
  updateAwards("awards-restore");
});

prioritizeReviews.addEventListener("click", () => updateReviews("reviews-prioritize", true));
restoreReviews.addEventListener("click", () => updateReviews("reviews-restore"));
findRecommendations.addEventListener("click", () => {
  findRecommendations.disabled = true;
  updateRecommendations("recommendations-start");
});
restoreRecommendations.addEventListener("click", () => {
  restoreRecommendations.disabled = true;
  updateRecommendations("recommendations-restore");
});
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.tab?.id === activeTab?.id && message?.type === "recommendations-updated") {
    if (isBookPage(activeTab.url) && (!message.data.language || message.data.language === preferredLanguage)) {
      showRecommendations(message.data);
    }
    return;
  }
  if (message?.type !== "reviews-updated" || reviews.hidden || reviewsUpdating || sender.tab?.id !== activeTab?.id) return;
  if (!message.data.active || message.data.language === preferredLanguage) showReviews(message.data);
});

language.addEventListener("change", async () => {
  const selected = language.value;
  // “All languages” is a temporary book filter, not an awards preference.
  const preferenceChanged = selected !== allLanguages && selected !== preferredLanguage;
  if (preferenceChanged) preferredLanguage = selected;

  if (!awards.hidden) {
    findAwardEditions.textContent = `Find ${selected} editions`;
    if (awardsApplied) {
      restoreAwards.disabled = true;
      updateAwards("awards-restore");
    }
  } else {
    selectedFormat = null;
    if (!catalog.hidden) {
      resetFormat();
      render();
    }
    prioritizeReviews.textContent = `Show ${preferredLanguage} reviews first`;
    if (reviewsActive && preferenceChanged) updateReviews("reviews-prioritize");
    if (!recommendations.hidden && preferenceChanged) updateRecommendations("recommendations-restore");
  }

  if (!preferenceChanged) return;
  try {
    await chrome.storage.local.set({ preferredLanguage: selected });
  } catch {
    status("Could not save your preferred edition language.", "error");
  }
});
format.addEventListener("change", () => {
  selectedFormat = format.value;
  render();
});
findBookEditions.addEventListener("click", () => fetchEditions());
refresh.addEventListener("click", () => fetchEditions(true));
chrome.tabs.onActivated.addListener(() => load());
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (tabId === activeTab?.id && (change.url || change.status)) load(change.status === "loading");
});

async function initialize() {
  try {
    const saved = await chrome.storage.local.get({ preferredLanguage: defaultLanguage });
    if (typeof saved.preferredLanguage === "string" && saved.preferredLanguage.trim()) {
      preferredLanguage = saved.preferredLanguage;
    }
  } catch (error) {
    console.error("Could not read the preferred edition language.", error);
  }
  await load();
}

initialize();
