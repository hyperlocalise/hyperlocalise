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
import type { ReferenceFile } from "./reference-files-panel";

/** Sample reference files for stories. */
export const storyReferenceFiles: ReferenceFile[] = [
  { id: "file_1", filename: "checkout-brief.pdf", byteSize: 482_000 },
  { id: "file_2", filename: "checkout-layout.svg", byteSize: 12_000 },
  { id: "file_3", filename: "tone-of-voice.md", byteSize: 4_200 },
  { id: "file_4", filename: "product-names.csv", byteSize: 900 },
  { id: "file_5", filename: "brand-fonts.zip", byteSize: 8_400_000 },
];

/** A small PDF of one page with these lines. */
function pdf(lines: readonly string[]) {
  const text = lines
    .map(
      (line, index) =>
        `BT /F1 ${index === 0 ? 22 : 13} Tf 56 ${770 - index * 28} Td (${line}) Tj ET`,
    )
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const table = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  return `${body}xref\n0 6\n0000000000 65535 f \n${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF`;
}

const LAYOUT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480" width="720" height="960" font-family="sans-serif">
<rect width="360" height="480" fill="#f4f5f7"/><rect x="40" y="32" width="280" height="416" rx="20" fill="#fff" stroke="#d5d9e0"/>
<text x="64" y="84" font-size="20" font-weight="700" fill="#1d2433">Checkout</text>
<rect x="64" y="108" width="232" height="44" rx="8" fill="#eef1f6"/><text x="80" y="135" font-size="13" fill="#5b6578">Delivery address</text>
<rect x="64" y="164" width="232" height="44" rx="8" fill="#eef1f6"/><text x="80" y="191" font-size="13" fill="#5b6578">Card number</text>
<rect x="64" y="380" width="232" height="44" rx="22" fill="#2f5bea"/><text x="180" y="407" font-size="14" fill="#fff" text-anchor="middle">Quick Pay</text></svg>`;

const FILES: Record<string, string> = {
  "checkout-brief.pdf": pdf([
    "Checkout brief",
    "Who reads this: people who buy on their phone, often in a hurry.",
    "Quick Pay is a product name. Do not translate it.",
    "Buttons have room for 20 characters.",
    "Address the reader informally in German and French.",
  ]),
  "checkout-layout.svg": LAYOUT,
  "tone-of-voice.md":
    "# Tone of voice\n\nFriendly, never cute\n\n- Say **you**, not *the customer*\n- One idea in each sentence\n",
  "product-names.csv": "name,rule\nQuick Pay,do not translate\nSmart Basket,translate Basket\n",
};

/** The sample with this name, or null for a file that has no viewer. */
export function storyReferenceFileBlob(filename: string) {
  return Object.hasOwn(FILES, filename) ? new Blob([FILES[filename]]) : null;
}
