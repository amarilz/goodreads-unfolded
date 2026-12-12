import { execFileSync } from "node:child_process";

const tag = process.argv[2];
if (!/^v\d+\.\d+\.\d+$/.test(tag || "")) {
  throw new Error("Pass a release tag in the form v1.2.3.");
}

const git = args => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
let previousTag = "";
try {
  previousTag = git(["describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", `${tag}^`]);
} catch {
  // The first release includes all history up to its tag.
}

const sections = new Map([
  ["feat", "Features"],
  ["fix", "Bug fixes"],
  ["perf", "Performance"],
  ["refactor", "Refactoring"],
  ["docs", "Documentation"],
  ["test", "Tests"],
  ["build", "Build"],
  ["ci", "CI"],
  ["chore", "Maintenance"]
]);
const changes = new Map();
const range = previousTag ? `${previousTag}..${tag}` : tag;
for (const subject of git(["log", "--no-merges", "--format=%s", range]).split("\n")) {
  const match = /^(\w+)(?:\([^)]+\))?(!)?:\s+(.+)$/.exec(subject);
  if (!match) continue;
  const [, type, breaking, description] = match;
  if (!sections.has(type)) continue;
  if (!changes.has(type)) changes.set(type, []);
  changes.get(type).push(breaking ? `**Breaking:** ${description}` : description);
}

console.log("## Install in Chrome\n");
console.log(`1. Download and extract \`goodreads-unfolded-${tag}.zip\`.`);
console.log("2. Open `chrome://extensions` and turn on **Developer mode**.");
console.log("3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.\n");

for (const [type, heading] of sections) {
  if (!changes.has(type)) continue;
  console.log(`## ${heading}\n`);
  changes.get(type).forEach(description => console.log(`- ${description}`));
  console.log();
}

const repository = process.env.GITHUB_REPOSITORY;
if (previousTag && repository) {
  console.log(`[Full changelog](https://github.com/${repository}/compare/${previousTag}...${tag})`);
}
