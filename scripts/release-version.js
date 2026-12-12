import { readFileSync } from "node:fs";

const readVersion = name => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8")).version;
const version = readVersion("manifest.json");

if (typeof version !== "string" ||
    !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version) ||
    version === "0.0.0" ||
    version.split(".").some(part => Number(part) > 65535)) {
  throw new Error(`Invalid Chrome release version in manifest.json: ${version}`);
}
if (readVersion("package.json") !== version) {
  throw new Error("manifest.json and package.json must have the same version.");
}
console.log(version);
