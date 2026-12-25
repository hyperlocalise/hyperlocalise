/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import {
  applyHtmlIngestTranslations,
  extractHtmlIngestEntries,
} from "@/lib/projects/files/html-ingest-entries";

import {
  buildNotionSourceFile,
  composeNotionTranslation,
  htmlToInline,
  inlineToHtml,
  isNotionStoredFile,
  notionBlocksLeftOut,
  notionSubpages,
  notionFrame,
  planNotionEdits,
  stableNotionMarkdown,
} from "./page-markdown";

const PAGE = "https://www.notion.so/Prices-0123456789abcdef0123456789abcdef";
const PAGE_ID = "01234567-89ab-cdef-0123-456789abcdef";
const PAGE_FR = "https://www.notion.so/Prix-ffffffffffffffffffffffffffffffff";
const FILE =
  "https://prod-files-secure.s3.us-west-2.amazonaws.com/a/b/plan.png?X-Amz-Date=1&X-Amz-Signature=2";

const page = (markdown: string) => ({ title: "Guide", properties: [], markdown });
const texts = (markdown: string) =>
  Object.values(extractHtmlIngestEntries(buildNotionSourceFile(page(markdown)))).slice(1);

/** Translates every text of a page to upper case, keeping what stands for tags. */
function shout(
  markdown: string,
  options?: Partial<Parameters<typeof composeNotionTranslation>[0]>,
) {
  const source = page(markdown);
  const file = buildNotionSourceFile(source);
  const entries = Object.fromEntries(
    Object.entries(extractHtmlIngestEntries(file)).map(([key, text]) => [
      key,
      // oxlint-disable-next-line no-control-regex
      text.replaceAll(/\x1e[^\x1f]*\x1f|&[a-z]+;|[^\x1e&]+/g, (part) =>
        part.startsWith("\x1e") || part.startsWith("&") ? part : part.toUpperCase(),
      ),
    ]),
  );
  return composeNotionTranslation({
    source,
    file: applyHtmlIngestTranslations(file, entries),
    ...options,
  });
}

describe("the source file of a Notion page", () => {
  it("has each text once, without marks, tags, code and equations", () => {
    expect(
      texts(
        [
          "# Buttons {color}",
          '<h2 color="blue">Colors</h2>',
          "Start with a verb.",
          "- One\n  - Two\n1. Three\n- [x] Four",
          "> Quoted",
          '<callout icon="💡">\nMind the gap\n\n- In a callout\n</callout>',
          '<toggle heading="h2">\nMore\n\nHidden text\n</toggle>',
          "| Name | Note |\n| --- | --- |\n| a \\| b | |",
          "<table>\n<tr>\n<td>Cell</td>\n</tr>\n</table>",
          "```js\nconst a = 1;\n```",
          "$$\nE = mc^2\n$$",
          "---",
          `<image source="${FILE}">Floor plan</image>`,
          "![Second plan](https://example.com/b.png)",
          '<synced-block url="https://www.notion.so/x">\nShared text\n</synced-block>',
          `<page url="${PAGE}">Prices</page>`,
          "<table-of-contents />\n\n<p />",
        ].join("\n\n"),
      ),
    ).toEqual([
      "Buttons {color}",
      "Colors",
      "Start with a verb.",
      "One",
      "Two",
      "Three",
      "Four",
      "Quoted",
      "Mind the gap",
      "In a callout",
      "More",
      "Hidden text",
      "Name",
      "Note",
      "a | b",
      "Cell",
      "Floor plan",
      "Second plan",
      "Shared text",
    ]);
  });

  it("stays the same when only the signatures of files change", () => {
    const other = FILE.replaceAll(/=\d/g, "=9");
    expect(buildNotionSourceFile(page(`![Plan](${other})`))).toBe(
      buildNotionSourceFile(page(`![Plan](${FILE})`)),
    );
    expect(stableNotionMarkdown(`![Plan](${other})`)).toBe(
      stableNotionMarkdown(`![Plan](${FILE})`),
    );
  });
});

describe("inline text", () => {
  it.each([
    ["**bold** and *soft*, ***both***", "<b>bold</b> and <i>soft</i>, <b><i>both</i></b>"],
    ["~~old~~ _new_ snake_case", String.raw`<s>old</s> <i>new</i> snake\_case`],
    ["<b>bold</b> <u>line</u>", "<b>bold</b> <u>line</u>"],
    ["`a < b` costs \\$5 \\<now\\>", "`a < b` costs \\$5 \\<now\\>"],
    ["[the **docs**](https://example.com/a_(b))", "[the <b>docs</b>](https://example.com/a_(b))"],
    ['<span color="red">hot</span>', '<span color="red">hot</span>'],
    ['Ask <mention url="user://1">Ana</mention>', 'Ask <mention url="user://1">Ana</mention>'],
    ['On <date start="2026-01-02" />', 'On <date start="2026-01-02" />'],
    ["Area $a^2 + b$ of it", "Area $a^2 + b$ of it"],
    ["one\\\ntwo", "one\\\ntwo"],
    ["2 * 3 &amp; 4 &lt; 5", String.raw`2 \* 3 & 4 \< 5`],
    ["**not closed", String.raw`**not closed`],
  ])("reads and writes %s", (source, written) => {
    const html = inlineToHtml(source);
    expect(htmlToInline(html, "p")).toBe(written);
    // Reading what was written gives the same text, so the page isn't changed over and over.
    expect(inlineToHtml(written)).toBe(html);
  });

  it("keeps text that looks like a mark as text", () => {
    expect(htmlToInline("- 5 degrees", "p")).toBe(String.raw`\- 5 degrees`);
    expect(htmlToInline("1. Januar", "p")).toBe(String.raw`1\. Januar`);
    expect(htmlToInline("a<br>b | c", "td")).toBe(String.raw`a<br />b \| c`);
    // Code is taken as it stands, so an escape would become a part of it.
    for (const cell of ["`a|b`", "`a\\|b`"]) {
      expect(htmlToInline(inlineToHtml(cell), "td")).toBe(cell);
    }
  });
});

describe("composeNotionTranslation", () => {
  it("changes the texts and nothing around them", () => {
    const { title, markdown, leftOut } = shout(
      [
        "## Use **verbs**",
        "- One\n  - Two",
        '<callout icon="💡" color="blue_bg">\nMind the gap\n</callout>',
        "| a | b |\n| --- | --- |\n| c | d |",
        "```js\nconst a = 1;\n```",
      ].join("\n\n"),
    );
    expect(title).toBe("GUIDE");
    expect(markdown).toBe(
      [
        "## USE <b>VERBS</b>",
        "- ONE\n  - TWO",
        '<callout icon="💡" color="blue_bg">\nMIND THE GAP\n</callout>',
        "| A | B |\n| --- | --- |\n| C | D |",
        "```js\nconst a = 1;\n```",
      ].join("\n\n"),
    );
    expect(leftOut).toEqual([]);
  });

  it("mentions subpages instead of moving them, and links to their translations", () => {
    const own = "https://www.notion.so/11111111111111111111111111111111";
    const { markdown } = shout(
      `See [prices](${PAGE}).\n\n<page url="${PAGE}">Prices</page>\n\n<page url="${own}">Guide (fr)</page>\n\n<database url="https://www.notion.so/22222222222222222222222222222222">Tasks</database>`,
      {
        mapLink: (url) => (url === PAGE ? PAGE_FR : url),
        ownPageIds: new Set(["11111111-1111-1111-1111-111111111111"]),
      },
    );
    expect(markdown).toBe(
      `SEE [PRICES](${PAGE_FR}).\n\n<mention url="${PAGE_FR}">Prices</mention>\n\n<mention url="https://www.notion.so/22222222222222222222222222222222" type="database">Tasks</mention>`,
    );
  });

  it("marks the files to upload, unwraps shared blocks and names what can't be copied", () => {
    const { upload, markdown, leftOut } = shout(
      `<synced-block url="https://www.notion.so/x">\nShared\n</synced-block>\n\n![Plan](${FILE})\n\n![Logo](https://example.com/l.png)\n\n<meeting-notes>\nText\n</meeting-notes>\n\n<link-preview url="https://example.com" />`,
    );
    expect(upload).toEqual({
      markdown: "SHARED\n\nHLFILE1HL\n\n![LOGO](https://example.com/l.png)",
      media: [{ marker: "HLFILE1HL", kind: "image", url: FILE, caption: "PLAN" }],
    });
    expect(markdown).toContain(`![PLAN](${FILE})`);
    expect(leftOut).toEqual(["meeting-notes", "link-preview"]);
  });

  it("translates the texts of a row", () => {
    const source = {
      title: "Tea",
      properties: [{ name: "Note & more", text: "Hot <1>" }],
      markdown: "",
    };
    const file = buildNotionSourceFile(source).replace("Hot &lt;1&gt;", "Chaud &lt;1&gt;");
    expect(composeNotionTranslation({ source, file }).properties).toEqual([
      { name: "Note & more", text: "Chaud <1>" },
    ]);
  });
});

describe("planNotionEdits", () => {
  it("edits only the texts that differ, and finds a text that is there twice", () => {
    const live = "# Titre\n\nOui\n\nNon\n\nOui";
    const edits = planNotionEdits(live, "# Titre\n\nOui\n\nNon\n\nSi");
    expect(edits).toEqual([{ old_str: "Non\n\nOui", new_str: "Non\n\nSi" }]);
    expect(planNotionEdits(live, live)).toEqual([]);
    expect(planNotionEdits("**Oui**", "<b>Oui</b>")).toEqual([]);
  });

  it("gives up when a block was added, removed or changed its kind", () => {
    expect(planNotionEdits("Oui", "Oui\n\nNon")).toBeNull();
    expect(planNotionEdits("Oui", "- Oui")).toBeNull();
  });
});

describe("notionFrame", () => {
  const box = (icon: string, picture: string, text: string) =>
    `<callout icon="${icon}">\n${text}\n</callout>\n\n![${text}](${picture})`;

  it("differs with an icon or a picture, and not with the texts", () => {
    const frame = notionFrame(box("💡", FILE, "Hello"));
    expect(notionFrame(box("💡", `${FILE}3`, "Bonjour"))).toBe(frame);
    expect(notionFrame(box("⚠️", FILE, "Hello"))).not.toBe(frame);
    expect(notionFrame(box("💡", FILE.replace("plan", "map"), "Hello"))).not.toBe(frame);
  });
});

describe("reading a page", () => {
  it("lists its subpages and what a translation can't have", () => {
    expect(notionSubpages(`Text\n\n<page url="${PAGE}">Prices</page>`)).toEqual([
      { id: PAGE_ID, title: "Prices" },
    ]);
    expect(notionBlocksLeftOut("<custom-block />\n\n<custom-block />")).toEqual(["custom-block"]);
  });

  it("knows the files that Notion stores", () => {
    expect(isNotionStoredFile(FILE)).toBe(true);
    expect(isNotionStoredFile("https://example.com/a.png")).toBe(false);
  });
});

it("knows the files that Notion stores from those of hosts with a similar name", () => {
  expect(isNotionStoredFile(FILE)).toBe(true);
  expect(isNotionStoredFile("https://prod-files-secure.s3.amazonaws.com/a.png")).toBe(true);
  expect(isNotionStoredFile("https://prod-files-secure.s3-evilamazonaws.com/a.png")).toBe(false);
  expect(isNotionStoredFile("https://prod-files-secure.s3.evil.com/amazonaws.com")).toBe(false);
});
