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
import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vite-plus/test";

import { useE2eBrowser } from "../fixtures/browser";
import {
  checkRoundTrip,
  FRENCH,
  rewrite,
  ROUND_TRIP_TIMEOUT_MS,
  textCheck,
  type RoundTripCase,
} from "../helpers/file-round-trip";
import { pdfFile } from "../helpers/pdf-file";

const SRT = `1
00:00:01,000 --> 00:00:03,500
Hello, <i>Tom</i>
& "Ana"

2
00:00:04,000 --> 00:00:05,250
Goodbye
`;

const VTT = `WEBVTT - Tour

NOTE Recorded in Sydney

intro
00:00:01.000 --> 00:00:03.500 align:start
Hello, <i>Tom</i>
&amp; "Ana"

00:00:04.000 --> 00:00:05.250
Goodbye
`;

const SBV = `0:00:01.000,0:00:03.500
Hello, <i>Tom</i>
& "Ana"

0:00:04.000,0:00:05.250
Goodbye
`;

const MDX = `---
title: Getting started
---

import { Note } from "./note";

{/* Checked by the docs team */}

# Welcome

Save your work often.

<Note type="tip">Take a break.</Note>

\`\`\`js
const greeting = "Welcome";
\`\`\`
`;

const MDX_WELCOME = "md.mdx/root/heading/text[0]";
const MDX_BREAK = "md.mdx/root/jsx/Note[ec76b3e495a2]/flow/text[0]";

const ASCIIDOC = `= Welcome
:toc:

// Checked by the docs team
Save your work often.

----
const greeting = "Hello";
----

* Take a break.
`;

const TXT = `Welcome to "the" guide,
Tom & Ana.


Save your work often.
`;

/** A one-page PDF with each line of text as its own block. */
function pdfDocument(lines: readonly string[]): Buffer {
  const text = lines.map((line, i) => `BT /F1 14 Tf 72 ${720 - i * 72} Td (${line}) Tj ET`);
  const stream = text.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

const CASES: RoundTripCase[] = [
  ...(
    [
      ["srt", SRT, `Hello, <i>Tom</i>\n& "Ana"`],
      ["vtt", VTT, `Hello, <i>Tom</i>\n&amp; "Ana"`],
      ["sbv", SBV, `Hello, <i>Tom</i>\n& "Ana"`],
    ] as const
  ).map(([extension, content, hello]): RoundTripCase => {
    const bonjour = hello.replace("Hello", "Bonjour").replace("Ana", "Zoé");
    return {
      name: `.${extension} subtitles`,
      filename: `tour.${extension}`,
      content,
      strings: { [`${extension}.0001`]: hello, [`${extension}.0002`]: "Goodbye" },
      downloads: {
        [FRENCH]: {
          translations: { [`${extension}.0001`]: bonjour },
          filename: `tour-fr-FR.${extension}`,
          // Everything but the text is the same, the timings too.
          check: textCheck(rewrite(content, [[hello, bonjour]])),
        },
      },
    };
  }),
  {
    name: "MDX",
    filename: "guide.mdx",
    content: MDX,
    strings: {
      "md.frontmatter/title": "Getting started",
      [MDX_WELCOME]: "Welcome",
      "md.mdx/root/flow/text[5]": "Save your work often.",
      [MDX_BREAK]: "Take a break.",
    },
    downloads: {
      [FRENCH]: {
        translations: { [MDX_WELCOME]: "Bienvenue", [MDX_BREAK]: "Faites une pause." },
        filename: "guide-fr-FR.mdx",
        check: textCheck(
          rewrite(MDX, [
            ["# Welcome", "# Bienvenue"],
            ["Take a break.", "Faites une pause."],
          ]),
        ),
      },
    },
  },
  {
    name: "AsciiDoc",
    filename: "guide.adoc",
    content: ASCIIDOC,
    strings: {
      "adoc.title": "Welcome",
      "adoc.paragraph": "Save your work often.",
      "adoc.list_item": "Take a break.",
    },
    downloads: {
      [FRENCH]: {
        translations: { "adoc.title": "Bienvenue", "adoc.list_item": "Faites une pause." },
        filename: "guide-fr-FR.adoc",
        check: textCheck(
          rewrite(ASCIIDOC, [
            ["= Welcome", "= Bienvenue"],
            ["Take a break.", "Faites une pause."],
          ]),
        ),
      },
    },
  },
  {
    name: "plain text",
    filename: "guide.txt",
    content: TXT,
    strings: {
      "txt.0001": `Welcome to "the" guide,\nTom & Ana.`,
      "txt.0002": "Save your work often.",
    },
    downloads: {
      [FRENCH]: {
        translations: { "txt.0001": `Bienvenue dans "le" guide,\nTom & Zoé.` },
        filename: "guide-fr-FR.txt",
        check: textCheck(
          rewrite(TXT, [
            [`Welcome to "the" guide,\nTom & Ana.`, `Bienvenue dans "le" guide,\nTom & Zoé.`],
          ]),
        ),
      },
    },
  },
  {
    // The download is a copy of the source PDF with translations written into its text blocks.
    name: "PDF",
    filename: "guide.pdf",
    content: pdfDocument(["Welcome to the guide", "Save your work often"]),
    strings: { "page-1#1": "Welcome to the guide", "page-1#2": "Save your work often" },
    downloads: {
      [FRENCH]: {
        translations: { "page-1#1": "Bienvenue à tous" },
        filename: "guide-fr-FR.pdf",
        check: async (content) => {
          const { totalPages, text } = await extractText(
            await getDocumentProxy(new Uint8Array(content)),
            { mergePages: true },
          );
          expect(totalPages).toBe(1);
          expect(text).toContain("Bienvenue à tous");
          expect(text).toContain("Save your work often");
          expect(text).not.toContain("Welcome");
        },
      },
    },
  },
];

/** AI reads the text, and the download has it on plain pages. The page without text stays a picture. */
const SCANNED_PDF: RoundTripCase = {
  name: "scanned PDF",
  filename: "scan.pdf",
  content: pdfFile({
    pages: [{ scan: ["Rental agreement", "Rent is due monthly"] }, undefined, { scan: ["Signed"] }],
  }),
  strings: {
    "page-1#1": "Rental agreement",
    "page-1#2": "Rent is due monthly",
    "page-3#1": "Signed",
  },
  downloads: {
    [FRENCH]: {
      translations: { "page-1#1": "Contrat de location", "page-3#1": "Signé" },
      filename: "scan-fr-FR.pdf",
      check: async (content) => {
        const { text } = await extractText(await getDocumentProxy(new Uint8Array(content)), {
          mergePages: false,
        });
        expect(text.map((page) => page.replace(/\s+/g, " ").trim())).toEqual([
          "Contrat de location Rent is due monthly",
          "",
          "Signé",
        ]);
      },
    },
  },
};

describe("round trips of subtitles and documents", () => {
  useE2eBrowser();

  // @journey files.format.documents
  it.each(CASES)("$name", checkRoundTrip, ROUND_TRIP_TIMEOUT_MS);

  // @journey files.format.scanned
  it(
    "reads and translates a scanned PDF",
    () => checkRoundTrip(SCANNED_PDF),
    ROUND_TRIP_TIMEOUT_MS,
  );
});
