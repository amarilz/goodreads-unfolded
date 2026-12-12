const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
const aliases = new Map([
  ["chinese", "zh"], ["simplified chinese", "zh"], ["traditional chinese", "zh"],
  ["norwegian", "no"], ["norwegian bokmål", "no"], ["bokmål, norwegian; norwegian bokmål", "no"],
  ["farsi", "fa"], ["modern greek", "el"], ["greek, modern (1453-)", "el"]
]);
let codesByName;

function baseCode(code) {
  const language = code?.toLowerCase().split(/[-_]/)[0] || "";
  if (!/^[a-z]{2,3}$/.test(language) || language === "und") return "";
  const canonical = new Intl.Locale(language).language;
  return ["nb", "nn"].includes(canonical) ? "no" : canonical;
}

export function reviewLanguageCode(name) {
  const label = name?.trim().toLowerCase();
  if (!label || label === "und") return "";
  if (aliases.has(label)) return aliases.get(label);
  if (/^[a-z]{2}(?:[-_][a-z0-9]+)*$/.test(label)) return baseCode(label);

  if (!codesByName) {
    codesByName = new Map();
    const alphabet = "abcdefghijklmnopqrstuvwxyz";
    for (const first of alphabet) {
      for (const second of alphabet) {
        const code = first + second;
        const displayName = languageNames.of(code)?.toLowerCase();
        if (displayName && displayName !== code) codesByName.set(displayName, baseCode(code));
      }
    }
  }
  return codesByName.get(label) || "";
}
