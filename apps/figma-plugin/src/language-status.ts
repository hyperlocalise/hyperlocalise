import type { FigmaLocaleStatus } from "./figma-locale-status";

export type LanguageStatusTone = "ready" | "progress" | "attention" | "none";

export type LanguageStatusSummary = {
  label: string;
  tone: LanguageStatusTone;
};

function countLabel(count: number, total: number, word: string) {
  return total > 1 ? `${word} on ${count} of ${total} pages` : word;
}

/** One line per language for the selected pages, in a localisation manager's terms. */
export function summarizeLanguageStatus(
  entry: FigmaLocaleStatus | undefined,
  pageIds: string[],
  isSource = entry?.isSource ?? false,
): LanguageStatusSummary {
  const total = pageIds.length;
  const statuses = pageIds.map(
    (pageId) => entry?.pages.find((page) => page.pageId === pageId)?.status ?? "missing",
  );
  const count = (match: (status: string) => boolean) => statuses.filter(match).length;

  if (total === 0) {
    return { label: "Select pages", tone: "none" };
  }

  if (isSource) {
    const uploaded = count((status) => status === "succeeded");
    if (uploaded === 0) {
      return { label: "Not uploaded", tone: "attention" };
    }
    return uploaded === total
      ? { label: "Uploaded", tone: "ready" }
      : { label: countLabel(uploaded, total, "Uploaded"), tone: "attention" };
  }

  const failed = count((status) => status === "failed" || status === "cancelled");
  const inProgress = count((status) => status === "queued" || status === "running");
  const reviewed = count((status) => status === "succeeded");
  const needsReview = count((status) => status === "waiting_for_review");
  const ready = reviewed + needsReview;

  if (failed > 0) {
    return { label: countLabel(failed, total, "Failed"), tone: "attention" };
  }
  if (inProgress > 0) {
    return { label: countLabel(inProgress, total, "Translating"), tone: "progress" };
  }
  if (ready === 0) {
    return { label: "Not started", tone: "none" };
  }
  const partlyTranslated = pageIds.some((pageId) => {
    const page = entry?.pages.find((item) => item.pageId === pageId);
    return (page?.translatedCount ?? 0) > 0 && page!.translatedCount! < (page!.stringCount ?? 0);
  });
  if (partlyTranslated) {
    return { label: "Partly translated", tone: "progress" };
  }
  if (ready < total) {
    return { label: countLabel(ready, total, "Ready"), tone: "progress" };
  }
  return needsReview > 0
    ? { label: "Ready · not reviewed", tone: "ready" }
    : { label: "Ready", tone: "ready" };
}
