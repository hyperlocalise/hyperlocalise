/**
 * Fails when Go or TypeScript code names a billing line item that is not in
 * proto/billing/v1/line-items.json. The billing service refuses an ID it does not know, so that
 * usage would never be billed.
 *
 * It finds string literals given to a name that contains "lineItem", for example
 * `lineItemId: "ai.chat.tokens"` or `const chatLineItem = "ai.chat.tokens"`. Tests and generated
 * code are skipped.
 *
 * Usage: node scripts/check-line-items.mjs
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const listPath = "proto/billing/v1/line-items.json";
const skipped = /(?:_test\.go|\.pb\.go|\.(?:test|stories)\.tsx?)$|(?:^|\/)gen\//;

// "TimelineItem" also contains "lineItem", so a lowercase "l" has to start the name.
const name = /(?<![\w$])(?:lineItem|[\w$]*LineItem)[\w$]*/;
const literal = /["'`](?<id>[^"'`\n]*)["'`]/;
const usage = new RegExp(`${name.source}["']?\\s*(?::\\s*string\\s*|\\sstring\\s*)?(?::=|:|===?|=)\\s*${literal.source}`, "g");

/** Returns each line item named in source, with its line number. */
export function findLineItems(source) {
  return [...source.matchAll(usage)].map((match) => ({
    id: match.groups.id,
    line: source.slice(0, match.index).split("\n").length,
  }));
}

function main() {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const known = JSON.parse(readFileSync(join(root, listPath), "utf8"));
  // Exit code 1 from git grep means no matches, which is not an error here.
  let files = [];
  try {
    files = execFileSync("git", ["grep", "-lE", "[lL]ineItem", "--", "*.go", "*.ts", "*.tsx"], {
      cwd: root,
      encoding: "utf8",
    })
      .trim()
      .split("\n");
  } catch (error) {
    if (error.status !== 1) throw error;
  }

  let failed = false;
  for (const file of files.filter((path) => !skipped.test(path))) {
    for (const { id, line } of findLineItems(readFileSync(join(root, file), "utf8"))) {
      if (!Object.hasOwn(known, id)) {
        failed = true;
        console.error(`${file}:${line}: line item "${id}" is not in ${listPath}`);
      }
    }
  }
  if (failed) {
    console.error("Add the line item to the billing service first, then update the list.");
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
