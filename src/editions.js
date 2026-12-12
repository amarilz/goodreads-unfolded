const months = "january february march april may june july august september october november december".split(" ");

export const defaultLanguage = "English";
export const commonLanguages = [
  "Arabic", "Chinese", "Czech", "Danish", "Dutch", "English", "Finnish", "French", "German",
  "Greek", "Hindi", "Hungarian", "Indonesian", "Italian", "Japanese", "Korean", "Norwegian",
  "Polish", "Portuguese", "Romanian", "Russian", "Spanish", "Swedish", "Turkish", "Ukrainian"
];
export const allFormats = "";
export const allLanguages = "";

function normalize(value) {
  return value?.trim().toLowerCase() || "";
}

export function publicationOrder(value) {
  const text = normalize(value).replace(/(\d)(st|nd|rd|th)\b/g, "$1");
  const iso = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(text);
  if (iso) return Number(iso[1]) * 10000 + Number(iso[2] || 0) * 100 + Number(iso[3] || 0);

  const year = Number(/\b\d{4}\b/.exec(text)?.[0]);
  if (!year) return 0;
  const monthIndex = months.findIndex(month => new RegExp(`\\b(?:${month}|${month.slice(0, 3)})\\b`).test(text));
  const day = monthIndex < 0 ? 0 : Number(/\b([1-9]|[12]\d|3[01])\b/.exec(text)?.[0] || 0);
  return year * 10000 + (monthIndex + 1) * 100 + day;
}

export function languageEditions(editions, language) {
  return editions.filter(edition => !language || normalize(edition.language) === normalize(language));
}

export function choices(editions, key) {
  const values = new Map();
  for (const edition of editions) {
    const value = edition[key]?.trim();
    if (value) values.set(normalize(value), value);
  }
  return [...values.values()].sort((a, b) => a.localeCompare(b, "en"));
}

export function initialFormat(editions) {
  return choices(editions, "format").find(format => normalize(format) === "paperback") || allFormats;
}

export function visibleEditions(editions, format) {
  return editions
    .filter(edition => !format || normalize(edition.format) === normalize(format))
    .sort((left, right) => publicationOrder(right.published) - publicationOrder(left.published));
}

export function preferredEdition(editions, language) {
  const matches = languageEditions(editions, language);
  return visibleEditions(matches, initialFormat(matches))[0] ?? null;
}
