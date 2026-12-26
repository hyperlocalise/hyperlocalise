import { buildApplySourceByKey } from "../apply-translations";
import { remapExtractedSegmentsToSource } from "../extract-source";
import {
  collectFigmaPage,
  createFigmaJob,
  FIGMA_JOB_POLL_INTERVAL_MS,
  generateFigmaLocaleJob,
  getFigmaJob,
  isFigmaPageJobPayload,
  pullFigmaSourcePage,
  pullFigmaTranslations,
} from "../hyperlocalise-client";
import { localeLabel } from "../locale-label";
import { pickTranslationsForLocale, projectLocalesMatch } from "../locale-map";
import { isInFlightJobStatus } from "../page-job-ui";
import type { FigmaSegment, FigmaFileInfo } from "../plugin-messages";
import { postPluginMessage, requestFromSandbox } from "../sandbox-request";
import { recordAppliedLocales } from "../settings";
import {
  applyOutcomeMessage,
  countChangedSegments,
  emptyTranslationPullSummary,
  mergeTranslationPullSummaries,
  summarizeTranslationPull,
  type AppToast,
  type FigmaTranslationPullSummary,
  type FigmaUploadPreview,
} from "../workflow-ui";
import { looksLikeIcuMessage } from "../icu-format";
import { PSEUDO_LOCALE } from "../pseudo-localize";
import { emptyUploadStats, type UploadSegmentStats } from "../upload-segments";
import type { PluginStore } from "./plugin-store";

type Extracted = {
  segments: FigmaSegment[];
  file: FigmaFileInfo;
  scope?: "selection" | "page";
  stats?: UploadSegmentStats;
};

type ApplyResult = {
  count: number;
  summary: FigmaTranslationPullSummary;
  /** Layers whose new text spills out of its box or a clipping frame. */
  overflowNodeIds: string[];
  /** Set when the translation went onto a language copy instead of the original page. */
  copyPageName?: string;
};

const EMPTY_APPLY: () => ApplyResult = () => ({
  count: 0,
  summary: emptyTranslationPullSummary(),
  overflowNodeIds: [],
});

function requireConnection(store: PluginStore) {
  const auth = store.auth.value;
  const projectId = store.settings.value.projectId.trim();
  if (!auth || !projectId) {
    throw new Error("Connect and choose a project first.");
  }
  return { auth, projectId, appUrl: store.settings.value.appUrl };
}

/** Someone else may have applied a translation to this page since the plugin opened. */
function requireSourceOnCanvas(store: PluginStore, { appliedLocale }: FigmaFileInfo) {
  if (
    appliedLocale?.projectId === store.settings.value.projectId &&
    !projectLocalesMatch(appliedLocale.locale, store.sourceLocale.value)
  ) {
    throw new Error(store.sourceNotShownMessage.value);
  }
}

/** With `forUpload`, the upload options filter layers, merge duplicates and name new keys. */
async function extractPage(
  store: PluginStore,
  pageId: string,
  forUpload = false,
): Promise<Extracted> {
  const result = await requestFromSandbox(
    {
      type: "extract",
      pageId,
      preserveFormatting: store.settings.value.preserveFormatting,
      ...(forUpload ? { uploadOptions: store.settings.value.uploadOptions } : {}),
    },
    "extracted",
  );
  store.file.value = result.file;
  store.pageRef.current = pageId;
  if (forUpload) {
    requireSourceOnCanvas(store, result.file);
  }
  return result;
}

/** Canvas text may show a target locale; map it back to the stored source by stamp key. */
async function remapToStoredSource(store: PluginStore, pageId: string, extracted: Extracted) {
  const auth = store.auth.value;
  const projectId = store.settings.value.projectId.trim();
  if (!auth || !projectId) {
    return extracted.segments;
  }
  const sourcePage = await pullFigmaSourcePage({
    appUrl: store.settings.value.appUrl,
    auth,
    projectId,
    fileKey: extracted.file.fileKey,
    pageId,
    locale: store.sourceLocale.value,
  });
  return remapExtractedSegmentsToSource(extracted.segments, sourcePage);
}

async function waitForJobCompletion(
  store: PluginStore,
  jobId: string,
  pageId: string,
  onProgress: (polls: number) => void,
) {
  const auth = store.auth.value;
  if (!auth) {
    return null;
  }
  for (let polls = 1; ; polls += 1) {
    if (store.pageRef.current !== pageId) {
      return null;
    }
    const job = await getFigmaJob({ appUrl: store.settings.value.appUrl, auth, jobId });
    store.rememberPageJob(job, pageId);
    onProgress(polls);
    if (!isInFlightJobStatus(job.status)) {
      return job;
    }
    await new Promise((resolve) => {
      window.setTimeout(resolve, FIGMA_JOB_POLL_INTERVAL_MS);
    });
  }
}

async function loadLocaleTranslations(store: PluginStore, pageId: string, locale: string) {
  const { auth, projectId, appUrl } = requireConnection(store);
  const file = store.file.value;
  if (!file) {
    throw new Error("Connect first.");
  }
  const sourceLocale = store.sourceLocale.value;

  if (projectLocalesMatch(locale, sourceLocale)) {
    const sourcePage = await pullFigmaSourcePage({
      appUrl,
      auth,
      projectId,
      fileKey: file.fileKey,
      pageId,
      locale: sourceLocale,
    });
    if (!sourcePage.needsReupload && sourcePage.entries.length > 0) {
      return Object.fromEntries(sourcePage.entries.map((entry) => [entry.key, entry.source]));
    }
  }

  const pulled = await pullFigmaTranslations({
    appUrl,
    auth,
    projectId,
    fileKey: file.fileKey,
    pageId,
    locale,
  });
  if (isFigmaPageJobPayload(pulled)) {
    store.rememberPageJob(pulled, pageId);
    return pickTranslationsForLocale(pulled.translationsByLocale, locale);
  }
  return pickTranslationsForLocale(pulled, locale);
}

/** The original stays as the source design unless the user chose to apply onto originals. */
export function appliesToCopies(store: PluginStore, locale: string) {
  return (
    store.settings.value.applyTarget === "copies" &&
    !projectLocalesMatch(locale, store.sourceLocale.value)
  );
}

/**
 * Writes one locale for a page. Translations are looked up by the original page id; the text
 * is written to the original or to its language copy. Stamped nodes get the translation or
 * reset to stored source.
 */
async function applyLocaleToPage(
  store: PluginStore,
  pageId: string,
  locale: string,
): Promise<ApplyResult> {
  const translations = await loadLocaleTranslations(store, pageId, locale);
  if (store.pageRef.current !== pageId) {
    return EMPTY_APPLY();
  }
  if (!translations) {
    throw new Error("No translations for the selected language.");
  }

  let canvasPageId = pageId;
  let copyPageName: string | undefined;
  if (appliesToCopies(store, locale)) {
    const copy = await requestFromSandbox(
      { type: "locale-copy", pageId, locale, localeLabel: localeLabel(locale) },
      "locale-copy-ready",
    );
    canvasPageId = copy.copyPageId;
    copyPageName = copy.copyPageName;
  }

  const { preserveFormatting, projectId, sampleValues } = store.settings.value;
  const extracted = await requestFromSandbox(
    { type: "extract", pageId: canvasPageId, preserveFormatting, wholePage: true },
    "extracted",
  );
  if (store.pageRef.current !== pageId) {
    return EMPTY_APPLY();
  }
  const sourceByKey = buildApplySourceByKey(await remapToStoredSource(store, pageId, extracted));
  const summary = summarizeTranslationPull(translations, sourceByKey);
  const applied = await requestFromSandbox(
    {
      type: "apply",
      pageId: canvasPageId,
      translations,
      sourceByKey,
      projectId,
      preserveFormatting,
      // Copies are never uploaded, so their placeholders can show sample values.
      format: { locale, sampleValues, placeholders: Boolean(copyPageName) },
    },
    "applied",
  );
  return { count: applied.count, summary, copyPageName, overflowNodeIds: applied.overflowNodeIds };
}

/** First translate for a page: collect its source and generate in one request. */
async function createJobForPage(store: PluginStore, pageId: string, locale: string) {
  const { auth, projectId, appUrl } = requireConnection(store);
  store.pageRef.current = pageId;
  const extracted = await extractPage(store, pageId);
  requireSourceOnCanvas(store, extracted.file);
  if (extracted.segments.length === 0) {
    throw new Error("No text found on the selected page.");
  }
  const created = await createFigmaJob({
    appUrl,
    auth,
    projectId,
    fileKey: extracted.file.fileKey,
    pageId,
    fileName: extracted.file.fileName,
    pageName: extracted.file.pageName,
    sourceLocale: store.sourceLocale.value,
    targetLocales: [locale],
    generate: true,
    segments: extracted.segments,
  });
  store.rememberCreatedJob(created, pageId, { showInFlightUi: true, targetLocales: [locale] });
  return created;
}

/** Page already uploaded: generate the locale from the stored source file. */
async function generateJobForPage(store: PluginStore, pageId: string, locale: string) {
  const { auth, projectId, appUrl } = requireConnection(store);
  const file = store.file.value;
  if (!file) {
    throw new Error("Connect and choose a project first.");
  }
  store.pageRef.current = pageId;
  const created = await generateFigmaLocaleJob({
    appUrl,
    auth,
    projectId,
    fileKey: file.fileKey,
    pageId,
    sourceLocale: store.sourceLocale.value,
    targetLocales: [locale],
  });
  store.rememberCreatedJob(created, pageId, { showInFlightUi: true, targetLocales: [locale] });
  return created;
}

function recordApplied(
  store: PluginStore,
  appliedPageIds: string[],
  pageIds: string[],
  locale: string,
) {
  const recorded = appliedPageIds.length > 0 ? appliedPageIds : pageIds;
  const { appliedLocaleByPage, projectId } = store.settings.value;
  store.pages.value = store.pages.value.map((page) =>
    recorded.includes(page.pageId) ? { ...page, appliedLocale: { projectId, locale } } : page,
  );
  store.updateSettings({
    appliedLocaleByPage: recordAppliedLocales(appliedLocaleByPage, recorded, locale),
  });
}

/** The last uploaded source for a page, or null when it was never uploaded. */
async function storedSourceByKey(store: PluginStore, pageId: string, extracted: Extracted) {
  const auth = store.auth.value;
  const projectId = store.settings.value.projectId.trim();
  if (!auth || !projectId) {
    return null;
  }
  try {
    const sourcePage = await pullFigmaSourcePage({
      appUrl: store.settings.value.appUrl,
      auth,
      projectId,
      fileKey: extracted.file.fileKey,
      pageId,
      locale: store.sourceLocale.value,
    });
    if (sourcePage.needsReupload || sourcePage.entries.length === 0) {
      return null;
    }
    return Object.fromEntries(sourcePage.entries.map((entry) => [entry.key, entry.source]));
  } catch {
    // The change count is a hint; the upload itself does not depend on it.
    return null;
  }
}

export async function openUploadPreview(store: PluginStore) {
  if (store.busy.value != null || store.uploadPreviewLoading.value) {
    return;
  }
  const pageIds = [...store.selectedPageIds.value];
  if (pageIds.length === 0) {
    store.showToast("Select a page to upload.", "warn");
    return;
  }
  if (!store.canUploadSource.value) {
    store.showToast(store.sourceNotShownMessage.value, "warn");
    return;
  }
  store.uploadPreviewLoading.value = true;
  store.errorMessage.value = null;
  store.dismissToast();
  try {
    store.uploadPreview.value = await buildUploadPreview(store, pageIds);
  } catch (error) {
    await store.handleActionError(error);
  } finally {
    store.uploadPreviewLoading.value = false;
  }
}

async function buildUploadPreview(
  store: PluginStore,
  pageIds: string[],
  allowEmpty = false,
): Promise<FigmaUploadPreview> {
  const segmentsByPage: FigmaUploadPreview["segmentsByPage"] = [];
  const selectionScopedPageIds: string[] = [];
  const stats = emptyUploadStats();
  let changedCount: number | null = null;
  for (const pageId of pageIds) {
    const extracted = await extractPage(store, pageId, true);
    segmentsByPage.push({ pageId, segments: extracted.segments });
    if (extracted.scope === "selection") {
      selectionScopedPageIds.push(pageId);
    }
    for (const field of Object.keys(stats) as Array<keyof UploadSegmentStats>) {
      stats[field] += extracted.stats?.[field] ?? 0;
    }
    const stored = await storedSourceByKey(store, pageId, extracted);
    if (stored) {
      changedCount = (changedCount ?? 0) + countChangedSegments(extracted.segments, stored);
    }
  }
  if (!allowEmpty && segmentsByPage.every((entry) => entry.segments.length === 0)) {
    throw new Error("Add text to the selected pages before uploading.");
  }
  const icuCount = segmentsByPage
    .flatMap((entry) => entry.segments)
    .filter((segment) => looksLikeIcuMessage(segment.text)).length;
  return { pageIds, segmentsByPage, selectionScopedPageIds, changedCount, stats, icuCount };
}

/** Upload options change what is sent, so the preview is rebuilt after each change. */
export function changeUploadOptions(
  store: PluginStore,
  patch: Partial<PluginStore["settings"]["value"]["uploadOptions"]>,
) {
  store.updateSettings({
    uploadOptions: { ...store.settings.value.uploadOptions, ...patch },
  });
  const preview = store.uploadPreview.value;
  if (!preview || store.uploadPreviewLoading.value) {
    return Promise.resolve();
  }
  store.uploadPreviewLoading.value = true;
  return buildUploadPreview(store, preview.pageIds, true)
    .then((next) => {
      store.uploadPreview.value = next;
    })
    .catch((error: unknown) => store.handleActionError(error))
    .finally(() => {
      store.uploadPreviewLoading.value = false;
    });
}

export function selectFitIssues(store: PluginStore, nodeIds: string[]) {
  return store.runAction("apply", async () => {
    await requestFromSandbox({ type: "design-select-nodes", nodeIds }, "design-nodes-selected");
  });
}

export function cancelUploadPreview(store: PluginStore) {
  store.uploadPreview.value = null;
}

export function confirmUpload(store: PluginStore) {
  return store.runAction("upload", async () => {
    const preview = store.uploadPreview.value;
    if (!preview) {
      return;
    }
    const { auth, projectId, appUrl } = requireConnection(store);
    const { labels, keepApprovedTranslations } = store.settings.value.uploadOptions;
    store.uploadPreview.value = null;
    for (const { pageId, segments } of preview.segmentsByPage) {
      if (segments.length === 0) {
        continue;
      }
      store.pageRef.current = pageId;
      const extracted = await extractPage(store, pageId, true);
      if (store.pageRef.current !== pageId) {
        return;
      }
      await collectFigmaPage({
        appUrl,
        auth,
        projectId,
        fileKey: extracted.file.fileKey,
        pageId,
        fileName: extracted.file.fileName,
        pageName: extracted.file.pageName,
        segments,
        labels,
        keepApprovedTranslations,
      });
    }
    await store.refreshLocaleStatuses();
    const count = preview.pageIds.length;
    store.showToast(`Uploaded ${count} page file${count === 1 ? "" : "s"}.`);
  });
}

export function copiesOutcomeMessage(label: string, copyNames: string[]) {
  return copyNames.length === 1
    ? `Applied ${label} to “${copyNames[0]}”. The original page is unchanged.`
    : `Applied ${label} to ${copyNames.length} page copies. The originals are unchanged.`;
}

/** Writes each chosen language for the selected pages, onto copies or the originals. */
export function applyTranslations(store: PluginStore) {
  return store.runAction("apply", async () => {
    const setStep = (label: string, value: number) => {
      store.applyProgress.value = { label, value };
    };
    try {
      const locales = [...store.chosenApplyLocales.value];
      const pageIds = [...store.selectedPageIds.value];
      if (locales.length === 0) {
        throw new Error("Choose a language.");
      }
      if (!store.file.value) {
        throw new Error("Connect first.");
      }
      if (pageIds.length === 0) {
        throw new Error("Select a page to apply.");
      }
      store.uploadPreview.value = null;
      store.fitIssues.value = [];

      const messages: Array<{ message: string; tone: AppToast["tone"] }> = [];
      const fitIssues: Array<{ locale: string; nodeIds: string[] }> = [];
      const totalSteps = locales.length * pageIds.length;
      let step = 0;

      for (const locale of locales) {
        const label = localeLabel(locale);
        const toCopies = appliesToCopies(store, locale);
        let segmentTotal = 0;
        const summaries: FigmaTranslationPullSummary[] = [];
        const appliedPageIds: string[] = [];
        const copyNames: string[] = [];
        const overflowNodeIds: string[] = [];

        for (const pageId of pageIds) {
          setStep(
            `Applying ${label}${totalSteps > 1 ? ` (${step + 1}/${totalSteps})` : ""}…`,
            10 + Math.round((step / totalSteps) * 80),
          );
          step += 1;
          store.pageRef.current = pageId;
          const result = await applyLocaleToPage(store, pageId, locale);
          if (store.pageRef.current !== pageId) {
            return;
          }
          summaries.push(result.summary);
          overflowNodeIds.push(...result.overflowNodeIds);
          if (result.count > 0) {
            appliedPageIds.push(pageId);
          }
          if (result.copyPageName) {
            copyNames.push(result.copyPageName);
          }
          segmentTotal += result.count;
        }

        const outcome = applyOutcomeMessage(
          locale,
          pageIds.length,
          segmentTotal,
          localeLabel,
          mergeTranslationPullSummaries(summaries),
        );
        if (outcome.tone === "critical" && locales.length === 1) {
          throw new Error(outcome.message);
        }
        // Copies leave the originals showing the source, so only in-place applies change it.
        if (!toCopies && outcome.tone !== "critical") {
          recordApplied(store, appliedPageIds, pageIds, locale);
        }
        if (overflowNodeIds.length > 0) {
          fitIssues.push({ locale, nodeIds: overflowNodeIds });
        }
        messages.push(
          toCopies && copyNames.length > 0 && segmentTotal > 0
            ? { message: copiesOutcomeMessage(label, copyNames), tone: outcome.tone }
            : outcome,
        );
      }

      setStep("Finishing up…", 95);
      store.fitIssues.value = fitIssues;
      const worst = messages.some((entry) => entry.tone === "critical")
        ? "critical"
        : messages.some((entry) => entry.tone === "warn")
          ? "warn"
          : "positive";
      store.showToast(
        messages.length === 1
          ? messages[0]!.message
          : messages.map((entry) => entry.message).join(" "),
        worst,
      );
    } finally {
      store.applyProgress.value = null;
    }
  });
}

/** Upload (first time), translate with AI, then apply, for each selected page. */
export function translatePages(store: PluginStore) {
  return store.runAction("translate", async () => {
    const setStep = (label: string, value: number) => {
      store.translateProgress.value = { label, value };
    };
    try {
      const pageIds = [...store.selectedPageIds.value];
      const locale = store.settings.value.selectedLocale;
      const pagesUploaded = store.pagesUploaded.value;
      if (pageIds.length === 0) {
        throw new Error("Select a page to translate.");
      }
      if (!locale) {
        throw new Error("Choose a language.");
      }
      if (locale === store.sourceLocale.value) {
        throw new Error("Choose a language to translate into.");
      }
      if (!pagesUploaded && !store.canUploadSource.value) {
        throw new Error(store.sourceNotShownMessage.value);
      }

      let segmentTotal = 0;
      const summaries: FigmaTranslationPullSummary[] = [];
      const appliedPageIds: string[] = [];
      for (const [index, pageId] of pageIds.entries()) {
        setStep(pagesUploaded ? "Starting translation…" : "Uploading source text…", 12);
        const created = pagesUploaded
          ? await generateJobForPage(store, pageId, locale)
          : await createJobForPage(store, pageId, locale);

        setStep("Translating with AI…", 42);
        const job = await waitForJobCompletion(store, created.jobId, pageId, (polls) => {
          const pageShare = (index + polls / (polls + 4)) / pageIds.length;
          setStep("Translating with AI…", Math.min(42 + Math.round(pageShare * 40), 82));
        });
        if (!job) {
          return;
        }
        if (job.status === "failed") {
          throw new Error(job.lastError || "Translation job failed.");
        }
        if (job.status !== "succeeded" && job.status !== "waiting_for_review") {
          throw new Error("Translation did not finish in time.");
        }

        setStep("Applying to your design…", 88);
        const result = await applyLocaleToPage(store, pageId, locale);
        if (store.pageRef.current !== pageId) {
          return;
        }
        summaries.push(result.summary);
        if (result.count > 0) {
          appliedPageIds.push(pageId);
        }
        segmentTotal += result.count;
      }

      const outcome = applyOutcomeMessage(
        locale,
        pageIds.length,
        segmentTotal,
        localeLabel,
        mergeTranslationPullSummaries(summaries),
      );
      if (outcome.tone === "critical") {
        throw new Error(outcome.message);
      }
      recordApplied(store, appliedPageIds, pageIds, locale);
      setStep("Finishing up…", 96);
      try {
        await store.refreshLocaleStatuses();
      } catch {
        // Stale status must not fail a completed translate.
      }
      store.showToast(outcome.message);
    } finally {
      store.translateProgress.value = null;
    }
  });
}

/**
 * Writes pseudo-localized text to a "Pseudo" copy of each selected page, then lists the
 * layers that no longer fit. Runs on the canvas only; nothing is sent to Hyperlocalise.
 */
export function pseudoLocalizePages(store: PluginStore) {
  return store
    .runAction("apply", async () => {
      const pageIds = [...store.selectedPageIds.value];
      if (pageIds.length === 0) {
        throw new Error("Select a page to pseudo-localize.");
      }
      const { pseudoOptions, sampleValues } = store.settings.value;
      store.fitIssues.value = [];
      const overflowNodeIds: string[] = [];
      const copyNames: string[] = [];
      let count = 0;
      for (const [index, pageId] of pageIds.entries()) {
        store.applyProgress.value = {
          label: `Pseudo-localizing${pageIds.length > 1 ? ` (${index + 1}/${pageIds.length})` : ""}…`,
          value: 10 + Math.round((index / pageIds.length) * 80),
        };
        const result = await requestFromSandbox(
          {
            type: "pseudo-localize",
            pageId,
            sourceLocale: store.sourceLocale.value,
            options: pseudoOptions,
            sampleValues,
          },
          "pseudo-localized",
        );
        count += result.count;
        copyNames.push(result.copyPageName);
        overflowNodeIds.push(...result.overflowNodeIds);
      }
      store.applyProgress.value = null;
      if (overflowNodeIds.length > 0) {
        store.fitIssues.value = [{ locale: PSEUDO_LOCALE, nodeIds: overflowNodeIds }];
      }
      if (count === 0) {
        store.showToast("No text to pseudo-localize on the selected pages.", "warn");
        return;
      }
      store.showToast(
        copyNames.length === 1
          ? `Pseudo-localized “${copyNames[0]}”. The original page is unchanged.`
          : `Pseudo-localized ${copyNames.length} page copies. The originals are unchanged.`,
        overflowNodeIds.length > 0 ? "warn" : "positive",
      );
    })
    .finally(() => {
      store.applyProgress.value = null;
    });
}

export function reloadPages(store: PluginStore) {
  store.pagesLoading.value = true;
  postPluginMessage({ type: "boot" });
}
