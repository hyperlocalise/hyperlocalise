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
/** Pages read in one model call. A short file keeps each answer well within the model's limit. */
const PAGES_PER_READ = 5;
/** Model calls at a time for one scan. */
const PARALLEL_READS = 4;
export const MAX_SCANNED_PDF_PAGES = 200;
/** What go-svc takes, as large as an upload. Files from Google Drive can be larger. */
const MAX_SCANNED_PDF_BYTES = 25 * 1024 * 1024;

export type ScannedPdfTextResult =
  | { ok: true; pages: string[][] }
  /** `reason` is written for people and names what they can do. It has no full stop at its end. */
  | { ok: false; reason: string };

type PagesResult = ScannedPdfTextResult & { totalPages?: number };

/**
 * Reads the text of a scanned PDF, a few pages per step so that a retry repeats little. A scan
 * that was read before gives the saved text. Runs in a workflow.
 */
export async function readScannedPdf(input: {
  organizationId: string;
  projectId: string | null;
  storedFileId: string;
}): Promise<ScannedPdfTextResult> {
  const saved = await loadScannedPdfTextStep(input);
  if (saved) {
    return { ok: true, pages: saved };
  }

  const first = await readScannedPdfPagesStep({ ...input, firstPage: 0 });
  if (!first.ok) {
    return first;
  }
  const pages = [...first.pages];
  const totalPages = first.totalPages ?? pages.length;
  const starts: number[] = [];
  for (let start = PAGES_PER_READ; start < totalPages; start += PAGES_PER_READ) {
    starts.push(start);
  }
  for (let index = 0; index < starts.length; index += PARALLEL_READS) {
    const reads = await Promise.all(
      starts
        .slice(index, index + PARALLEL_READS)
        .map((firstPage) => readScannedPdfPagesStep({ ...input, firstPage })),
    );
    for (const read of reads) {
      if (!read.ok) {
        return read;
      }
      pages.push(...read.pages);
    }
  }

  if (pages.every((blocks) => blocks.length === 0)) {
    return {
      ok: false,
      reason:
        "this PDF is a scan, and no text could be read in it. Upload a clearer scan, or a PDF with selectable text",
    };
  }
  return { ok: true, pages: await saveScannedPdfTextStep({ ...input, pages }) };
}

async function loadScannedPdfTextStep(input: { organizationId: string; storedFileId: string }) {
  "use step";
  const { loadScannedPdfText } = await import("@/lib/projects/files/scanned-pdf-text");
  return loadScannedPdfText({
    organizationId: input.organizationId,
    storedFileId: input.storedFileId,
  });
}

async function saveScannedPdfTextStep(input: {
  organizationId: string;
  storedFileId: string;
  pages: string[][];
}) {
  "use step";
  const { saveScannedPdfText } = await import("@/lib/projects/files/scanned-pdf-text");
  return saveScannedPdfText({
    organizationId: input.organizationId,
    storedFileId: input.storedFileId,
    pages: input.pages,
  });
}

/** Failures that trying again cannot fix are returned. Others throw, so the step runs again. */
export async function readScannedPdfPagesStep(input: {
  organizationId: string;
  projectId: string | null;
  storedFileId: string;
  firstPage: number;
}): Promise<PagesResult> {
  "use step";
  const { readScannedPdfPages } = await import("@/lib/agents/scanned-pdf-text");
  const { AI_DISABLED_CODE } = await import("@/lib/ai/ai-disabled");
  const { AI_FEATURES_CHECK_FAILED_CODE, formatAiFeaturesRefusal, isAiFeaturesError } =
    await import("@/lib/billing/ai-features");
  const { getStoredFileContent } = await import("@/lib/file-storage/records");
  const { createGoSvcServerClient } = await import("@/lib/go-svc/go-svc-server-client");

  const { content } = await getStoredFileContent({
    organizationId: input.organizationId,
    fileId: input.storedFileId,
  });
  if (content.byteLength > MAX_SCANNED_PDF_BYTES) {
    return {
      ok: false,
      reason: "this PDF is a scan, and scans can have up to 25 MB. Split it into smaller files",
    };
  }
  const part = await createGoSvcServerClient().pdf.pages({
    content,
    first: input.firstPage,
    count: PAGES_PER_READ,
  });
  if (part.totalPages > MAX_SCANNED_PDF_PAGES) {
    return {
      ok: false,
      reason: `this PDF is a scan of ${part.totalPages} pages, and scans can have up to ${MAX_SCANNED_PDF_PAGES}. Split it into smaller files`,
    };
  }
  const pageCount = Math.min(PAGES_PER_READ, part.totalPages - input.firstPage);
  if (!part.content || pageCount <= 0) {
    return { ok: true, pages: [], totalPages: part.totalPages };
  }
  try {
    const pages = await readScannedPdfPages({
      content: part.content,
      pageCount,
      organizationId: input.organizationId,
      projectId: input.projectId,
      fileId: input.storedFileId,
      firstPage: input.firstPage,
    });
    return { ok: true, pages, totalPages: part.totalPages };
  } catch (error) {
    if (!isAiFeaturesError(error) || error.code === AI_FEATURES_CHECK_FAILED_CODE) {
      throw error;
    }
    return {
      ok: false,
      reason:
        error.code === AI_DISABLED_CODE
          ? "this PDF is a scan, and reading its text needs AI, which is switched off. Upload a PDF with selectable text, or switch AI on"
          : `this PDF is a scan, and reading its text needs AI. ${formatAiFeaturesRefusal(error).replace(/\.$/, "")}`,
    };
  }
}
