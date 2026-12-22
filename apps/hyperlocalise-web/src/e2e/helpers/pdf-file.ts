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
const PAGE_SIZE = "[0 0 612 792]";
/** The two password checks of a locked PDF are 32 bytes each, written in hexadecimal. */
const PASSWORD_CHECK = "5a".repeat(32);

/**
 * A PDF of one page.
 *
 * - `text` is its one line, in ASCII without brackets or backslashes. Without it, the page only
 *   holds a drawn box, as a scan holds only a picture.
 * - `isLocked` makes it ask for a password. No password opens it, because its password checks are
 *   made up. A reader refuses it before it reads the page, so the page is not really encrypted.
 */
export function pdfFile({ text, isLocked = false }: { text?: string; isLocked?: boolean }) {
  const drawing = text ? `BT /F1 12 Tf 72 720 Td (${text}) Tj ET` : "72 600 200 100 re f";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox ${PAGE_SIZE} /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>`,
    `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`,
  ];
  if (isLocked) {
    objects.push(
      `<< /Filter /Standard /V 1 /R 2 /O <${PASSWORD_CHECK}> /U <${PASSWORD_CHECK}> /P -4 >>`,
    );
  }

  let file = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = file.length;
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const tableOffset = file.length;
  const size = objects.length + 1;
  const encryption = isLocked
    ? ` /Encrypt ${objects.length} 0 R /ID [<${PASSWORD_CHECK}> <${PASSWORD_CHECK}>]`
    : "";
  file += [
    `xref\n0 ${size}`,
    "0000000000 65535 f ",
    ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
    `trailer\n<< /Size ${size} /Root 1 0 R${encryption} >>`,
    `startxref\n${tableOffset}\n%%EOF\n`,
  ].join("\n");
  return Buffer.from(file, "latin1");
}

/** A file that starts as a PDF does and then holds nothing a reader can use. */
export function damagedPdfFile() {
  return Buffer.from("%PDF-1.4\nThe rest of this file was lost.", "latin1");
}
