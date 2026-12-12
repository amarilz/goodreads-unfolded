import { allFormats, allLanguages, choices, defaultLanguage, initialFormat, languageEditions, visibleEditions } from "./editions.js";

const get = id => document.getElementById(id);
const refresh = get("refresh");
const language = get("language");
const format = get("format");
const feedback = get("feedback");
const catalog = get("catalog");
const results = get("results");
const confirmation = get("confirmation");
const dateFormatter = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

let activeTab;
let book;
let editions = [];
let loading = false;
let loaded = false;
let changing = false;
let generation = 0;
let pendingEdition;

function status(message = "", kind = "info") {
  feedback.textContent = message;
  feedback.hidden = !message;
  feedback.dataset.kind = kind;
}

function isBookPage(url) {
  return /^https:\/\/www\.goodreads\.com\/book\/show\/\d+(?:[./?#-]|$)/.test(url || "");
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
  select.replaceChildren(new Option(emptyLabel, ""), ...values.map(value => new Option(value, value)));
  select.value = selected;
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
    : matchingLanguage.length ? "No editions in this format." : "No editions in this language.";
  const cards = matches.map(edition => {
    const card = get("edition-template").content.firstElementChild.cloneNode(true);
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
    button.hidden = !edition.canSwitch || edition.current;
    button.disabled = changing;
    button.addEventListener("click", () => {
      pendingEdition = edition;
      get("confirmation-edition").textContent = [edition.title, edition.format].filter(Boolean).join(" · ");
      confirmation.returnValue = "";
      confirmation.showModal();
    });
    return card;
  });
  results.replaceChildren(...cards);
}

function showCatalog(data, previousLanguage = defaultLanguage, previousFormat = null) {
  ({ book, editions } = data);
  get("book-title").textContent = book.title;
  get("book-section").hidden = false;
  const languages = new Set(choices(editions, "language"));
  languages.add(defaultLanguage);
  const availableLanguages = [...languages].sort((a, b) => a.localeCompare(b, "en"));
  replaceOptions(language, availableLanguages, "All languages", languages.has(previousLanguage) || previousLanguage === allLanguages ? previousLanguage : defaultLanguage);
  resetFormat();
  if (previousFormat !== null && [...format.options].some(option => option.value === previousFormat)) {
    format.value = previousFormat;
  }
  catalog.hidden = false;
  render();
}

async function load(force = false) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const samePage = tab?.id === activeTab?.id && tab?.url === activeTab?.url;
  if (samePage && !force && (loaded || loading)) return;

  const requestId = ++generation;
  activeTab = tab;
  loaded = false;
  loading = false;
  if (confirmation.open) {
    pendingEdition = null;
    confirmation.close();
  }
  get("book-section").hidden = true;
  catalog.hidden = true;
  refresh.hidden = !isBookPage(tab?.url);
  refresh.disabled = false;
  if (refresh.hidden) {
    status("Open a book page on Goodreads to find its editions.");
    return;
  }
  if (tab.status === "loading") {
    status("Waiting for the book page to load…");
    return;
  }

  loading = true;
  refresh.disabled = true;
  status("Loading editions from Goodreads…");
  try {
    const data = await request(tab.id, { type: "lookup" });
    if (requestId !== generation) return;
    showCatalog(data);
    status(data.editions.some(edition => edition.canSwitch || edition.current)
      ? "" : "To switch editions, sign in to Goodreads and add the book to one of your shelves.");
    loaded = true;
  } catch (error) {
    if (requestId === generation) status(error.message, "error");
  } finally {
    if (requestId === generation) {
      loading = false;
      refresh.disabled = false;
    }
  }
}

confirmation.addEventListener("close", async () => {
  const edition = pendingEdition;
  pendingEdition = null;
  if (confirmation.returnValue !== "confirm" || !edition || changing) return;

  const requestId = generation;
  const tabId = activeTab.id;
  const currentLanguage = language.value;
  const currentFormat = format.value;
  changing = true;
  refresh.disabled = true;
  render();
  status("Switching edition…");
  try {
    const result = await request(tabId, { type: "change-edition", editionId: edition.id });
    if (requestId !== generation) return;
    editions = editions.map(item => item.id === edition.id ? result.edition : { ...item, current: false, canSwitch: false });
    render();
    status("Edition updated on Goodreads.");
    try {
      const updated = await request(tabId, { type: "lookup" });
      if (requestId === generation) showCatalog(updated, currentLanguage, currentFormat);
    } catch {
      // The confirmed change remains visible. The user can retry loading edition actions.
    }
  } catch (error) {
    if (requestId === generation) status(error.message, "error");
  } finally {
    changing = false;
    if (requestId === generation) {
      refresh.disabled = false;
      render();
    } else if (loaded) {
      render();
    }
  }
});

language.addEventListener("change", () => { resetFormat(); render(); });
format.addEventListener("change", render);
refresh.addEventListener("click", () => load(true));
chrome.tabs.onActivated.addListener(() => load());
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (tabId === activeTab?.id && (change.url || change.status === "complete")) load();
});

load();
