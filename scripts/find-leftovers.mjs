/**
 * Finds code in src/ that a change left behind: exports that no other file names, and CSS custom
 * properties that nothing reads. It compares names as text, so a shared name can hide a leftover.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const EXPORT =
  /^export (?:default )?(?:async )?(?:function|const|class|type|interface) (?<name>\w+)/gm;
const CUSTOM_PROPERTY = /(?<name>--[\w-]+)\s*:/g;

const sources = globSync(["src/**/*.{ts,tsx,css}", "index.html"], { cwd: ROOT })
  .sort()
  .map((path) => {
    const text = readFileSync(join(ROOT, path), "utf8");
    return { path, text, words: new Set(text.match(/[\w-]+/g)) };
  });

const namesIn = (text, pattern) =>
  new Set(Array.from(text.matchAll(pattern), (match) => match.groups.name));

const leftovers = [];
for (const { path, text } of sources) {
  if (path.endsWith(".css")) {
    for (const name of namesIn(text, CUSTOM_PROPERTY)) {
      const read = new RegExp(`var\\(\\s*${name}(?![\\w-])`);
      if (!sources.some((source) => read.test(source.text))) {
        leftovers.push(`${path}: ${name} is never read. Delete it.`);
      }
    }
  } else {
    for (const name of namesIn(text, EXPORT)) {
      if (!sources.some((source) => source.path !== path && source.words.has(name))) {
        leftovers.push(`${path}: no other file uses ${name}. Remove "export", or delete it.`);
      }
    }
  }
}

if (leftovers.length > 0) {
  console.error(leftovers.map((leftover) => `Error: ${leftover}`).join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Checked ${sources.length} files for leftovers.`);
}
