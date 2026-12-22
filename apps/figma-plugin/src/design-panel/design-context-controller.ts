import { batch, computed, signal } from "@preact/signals";

import {
  figmaDesignUrl,
  matchSummaryMessage,
  parseFigmaFileLink,
  planKeyLinks,
  previewSummaryMessage,
  type DesignTextNode,
  type FigmaDesignKey,
  type TextFitIssue,
} from "../design-context";
import {
  describePreviewIssues,
  PREVIEW_BUNDLE_MAX_BYTES,
  type PreviewFidelity,
} from "../frame-preview";
import { buildPreviewBundle, downloadFile } from "../frame-preview-bundle";
import {
  fetchFigmaKeyTranslations,
  matchFigmaKeys,
  searchFigmaKeys,
  syncFigmaFrameVisualContext,
  uploadFigmaPreview,
  type FigmaPreviewUploadResult,
  type FigmaResourceAuth,
  type FigmaSessionProject,
} from "../hyperlocalise-client";
import { localeLabel } from "../locale-label";
import { requestFromSandbox } from "../sandbox-request";
import type { StepProgress } from "../workflow-ui";

type ToastTone = "positive" | "warn" | "critical";

export type DesignContextProps = {
  appUrl: string;
  /** The go-svc origin HTML previews are sent to. */
  apiUrl: string;
  /** Null until the workspace has loaded; links to the app are then left out. */
  organizationSlug: string | null;
  auth: FigmaResourceAuth;
  project: FigmaSessionProject;
  pageId: string;
  fileName: string;
  locale: string;
  disabled: boolean;
  /** Runs work under the app's shared busy state, token refresh and error toasts. */
  run: (work: () => Promise<void>) => Promise<void>;
  showToast: (message: string, tone?: ToastTone) => void;
  openExternal: (url: string) => void;
  /** Saves a preview bundle that cannot be sent. Tests replace it. */
  download?: (fileName: string, bytes: Uint8Array) => void;
};

/** What one frame could and could not convert, and what became of its preview. */
export type PreviewReport = {
  frameNodeId: string;
  frameName: string;
  fileName: string;
  fidelity: PreviewFidelity;
  /** Unconverted fonts and effects, or null when there are none. */
  issues: string | null;
  linkedLayers: number;
  outcome: FigmaPreviewUploadResult;
};

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** The toast for a run: what was sent, saved or refused, and whether to read the list. */
function previewSendSummary(
  reports: PreviewReport[],
  projectName: string,
  unframed: number,
): { message: string; tone: ToastTone } {
  const count = (status: FigmaPreviewUploadResult["status"]) =>
    reports.filter((report) => report.outcome.status === status).length;
  const sent = count("sent");
  const saved = count("unsupported");
  const refused = count("refused");
  const needsLook = reports.some(
    ({ outcome, fidelity }) =>
      outcome.status !== "sent" ||
      outcome.unresolved.length > 0 ||
      outcome.warnings.length > 0 ||
      fidelity !== "high",
  );
  const parts = [
    ...(sent > 0 ? [`Sent ${plural(sent, "preview", "previews")} to ${projectName}.`] : []),
    ...(saved > 0 ? [`Saved ${plural(saved, "file", "files")} instead of sending.`] : []),
    ...(refused > 0 ? [`${plural(refused, "preview was", "previews were")} refused.`] : []),
    ...(needsLook ? ["See the list below."] : []),
    ...(unframed > 0 ? [`${unframed} linked layers outside frames were skipped.`] : []),
  ];
  const tone =
    refused > 0 && sent === 0 ? "critical" : needsLook || unframed > 0 ? "warn" : "positive";
  return { message: parts.join(" "), tone };
}

/**
 * State and actions for Design context: link text layers to existing keys, sync frames to the
 * editor as visual context, and preview translations to check fit.
 */
export class DesignContextController {
  props: DesignContextProps;

  readonly fileLinkDraft = signal("");
  readonly figmaFileKey = signal<string | null>(null);
  /** Only Sync needs the file link, so the field appears once Sync asks for it. */
  readonly askFileLink = signal(false);
  readonly progress = signal<StepProgress | null>(null);
  readonly issues = signal<TextFitIssue[]>([]);
  /** Survives a plugin reopen, so Restore stays reachable for an earlier preview. */
  readonly previewing = signal(false);
  readonly linking = signal<DesignTextNode | null>(null);
  readonly query = signal("");
  readonly results = signal<FigmaDesignKey[]>([]);
  readonly previewReports = signal<PreviewReport[]>([]);

  readonly showFileLink = computed(
    () =>
      !this.figmaFileKey.value &&
      (this.askFileLink.value || this.fileLinkDraft.value.trim().length > 0),
  );
  readonly overflowCount = computed(
    () => this.issues.value.filter((issue) => issue.overflow).length,
  );
  readonly overLimitCount = computed(
    () => this.issues.value.filter((issue) => issue.overLimit).length,
  );

  /** The project's Screenshots page, where people connect strings by hand. */
  screenshotsUrl() {
    const { appUrl, organizationSlug, project } = this.props;
    if (!organizationSlug) {
      return null;
    }
    return `${appUrl}/org/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(project.id)}/screenshots`;
  }

  constructor(props: DesignContextProps) {
    this.props = props;
  }

  /** Reads the saved file link and any unfinished preview for the current page. */
  async loadPage(isCancelled: () => boolean) {
    try {
      const scan = await requestFromSandbox(
        { type: "design-scan", pageId: this.props.pageId, selectionOnly: true },
        "design-scanned",
      );
      if (isCancelled()) {
        return;
      }
      batch(() => {
        this.figmaFileKey.value = scan.figmaFileKey;
        this.fileLinkDraft.value = scan.fileLink ?? "";
        this.previewing.value = scan.previewing > 0;
      });
    } catch {
      // The scan is best effort; actions report their own errors.
    }
  }

  resetForPage() {
    batch(() => {
      this.issues.value = [];
      this.linking.value = null;
      this.previewReports.value = [];
    });
  }

  private withProgress(work: () => Promise<void>) {
    return this.props.run(async () => {
      try {
        await work();
      } finally {
        this.progress.value = null;
      }
    });
  }

  private setStep(label: string, value: number) {
    this.progress.value = { label, value };
  }

  private async resolveFileKey() {
    const known = this.figmaFileKey.value;
    if (known) {
      return known;
    }
    const draft = this.fileLinkDraft.value;
    const parsed = parseFigmaFileLink(draft);
    if (!parsed) {
      this.askFileLink.value = true;
      throw new Error("Paste this file's link below (Share → Copy link), then sync again.");
    }
    await requestFromSandbox(
      { type: "design-file-link-set", url: draft.trim() },
      "design-file-link-saved",
    );
    return parsed;
  }

  match() {
    return this.withProgress(async () => {
      const { appUrl, auth, project, pageId, showToast } = this.props;
      this.setStep("Reading text layers…", 15);
      const scan = await requestFromSandbox(
        { type: "design-scan", pageId, selectionOnly: true },
        "design-scanned",
      );
      if (scan.nodes.length === 0) {
        throw new Error("No text layers on this page.");
      }
      this.setStep("Matching layers to project keys…", 45);
      const unlinked = scan.nodes.filter((node) => !node.link);
      const matches =
        unlinked.length > 0
          ? await matchFigmaKeys({
              appUrl,
              auth,
              projectId: project.id,
              texts: unlinked.map((node) => ({
                nodeId: node.nodeId,
                text: node.text,
                layerName: node.layerName,
              })),
            })
          : [];
      const plan = planKeyLinks(scan.nodes, matches);
      if (plan.links.length > 0) {
        this.setStep("Linking layers…", 85);
        await requestFromSandbox({ type: "design-link", links: plan.links }, "design-linked");
      }
      const tone = plan.summary.ambiguous + plan.summary.unmatched > 0 ? "warn" : "positive";
      showToast(matchSummaryMessage(plan.summary), tone);
    });
  }

  /** Top-level frames with linked layers, refused while a translation preview is on the canvas. */
  private async linkedFrames(verb: "syncing" | "sending previews") {
    const { frames, unframed, previewing } = await requestFromSandbox(
      { type: "design-frames", pageId: this.props.pageId },
      "design-frames-read",
    );
    if (previewing > 0) {
      this.previewing.value = true;
      throw new Error(`Restore source before ${verb}, so the editor shows the source design.`);
    }
    if (frames.length === 0) {
      throw new Error(
        unframed > 0
          ? `Linked layers must sit inside a frame to ${verb === "syncing" ? "sync" : "send"}.`
          : "No linked layers on this page. Use Link to strings first.",
      );
    }
    return { frames, unframed };
  }

  sync() {
    return this.withProgress(async () => {
      const { appUrl, auth, project, fileName, showToast } = this.props;
      this.setStep("Finding frames with linked layers…", 5);
      const fileKey = await this.resolveFileKey();
      const { frames, unframed } = await this.linkedFrames("syncing");
      let keyCount = 0;
      let skippedKeys = 0;
      for (const [index, frame] of frames.entries()) {
        this.setStep(
          `Syncing “${frame.name}” (${index + 1}/${frames.length})…`,
          10 + Math.round((index / frames.length) * 85),
        );
        const exported = await requestFromSandbox(
          { type: "design-export-frame", frame },
          "design-frame-exported",
        );
        const result = await syncFigmaFrameVisualContext({
          appUrl,
          auth,
          projectId: project.id,
          fileKey,
          figmaUrl: figmaDesignUrl(fileKey, fileName, frame.nodeId),
          frame: exported.frame,
        });
        keyCount += result.boundCount;
        skippedKeys += result.skippedCount ?? 0;
      }
      const frameWord = frames.length === 1 ? "frame" : "frames";
      const skipped = unframed > 0 ? ` ${unframed} linked layers outside frames were skipped.` : "";
      const stale =
        skippedKeys > 0
          ? ` ${skippedKeys} linked ${skippedKeys === 1 ? "key is" : "keys are"} no longer in ${project.name}; use Link to strings or relink those layers.`
          : "";
      showToast(
        `Synced ${frames.length} ${frameWord} for ${keyCount} keys. Linguists now see them in the editor.${skipped}${stale}`,
        unframed > 0 || skippedKeys > 0 ? "warn" : "positive",
      );
    });
  }

  /**
   * Sends each frame with linked layers as an HTML preview (`.hlpreview.zip`) in the
   * project's source language. A frame sent before is updated. A preview that cannot be
   * sent, because of its size or the project, is saved instead.
   */
  sendPreviews() {
    return this.withProgress(async () => {
      const { apiUrl, auth, project, showToast } = this.props;
      const download = this.props.download ?? downloadFile;
      this.setStep("Finding frames with linked layers…", 5);
      const fileKey = await this.resolveFileKey();
      const { frames, unframed } = await this.linkedFrames("sending previews");
      this.previewReports.value = [];
      let isNative = true;
      for (const [index, frame] of frames.entries()) {
        const position = `“${frame.name}” (${index + 1}/${frames.length})…`;
        const progress = (step: number) => 10 + Math.round(((index + step) / frames.length) * 85);
        this.setStep(`Converting ${position}`, progress(0));
        const exported = await requestFromSandbox(
          { type: "design-export-preview", frameNodeId: frame.nodeId },
          "design-preview-exported",
        );
        const bundle = buildPreviewBundle({
          snapshot: exported.snapshot,
          screenshot: exported.screenshot,
          images: exported.images,
          fileKey,
          locale: project.sourceLocale,
          capturedAt: new Date().toISOString(),
        });
        let outcome: FigmaPreviewUploadResult;
        if (!isNative) {
          outcome = { status: "unsupported", reason: "not_native" };
        } else if (bundle.bytes.byteLength > PREVIEW_BUNDLE_MAX_BYTES) {
          outcome = { status: "unsupported", reason: "too_large" };
        } else {
          this.setStep(`Sending ${position}`, progress(0.5));
          outcome = await uploadFigmaPreview({
            apiUrl,
            auth,
            projectId: project.id,
            bytes: bundle.bytes,
          });
        }
        if (outcome.status === "unsupported") {
          isNative = outcome.reason !== "not_native";
          download(bundle.fileName, bundle.bytes);
        }
        // Listed as they finish, so an error later on does not hide what was sent.
        this.previewReports.value = [
          ...this.previewReports.value,
          {
            frameNodeId: frame.nodeId,
            frameName: frame.name,
            fileName: bundle.fileName,
            fidelity: bundle.preview.fidelity,
            issues:
              bundle.preview.issues.length > 0
                ? describePreviewIssues(bundle.preview.issues)
                : null,
            linkedLayers: bundle.preview.manifest.nodes.length,
            outcome,
          },
        ];
      }
      const summary = previewSendSummary(this.previewReports.value, project.name, unframed);
      showToast(summary.message, summary.tone);
    });
  }

  preview() {
    return this.withProgress(async () => {
      const { appUrl, auth, project, pageId, locale, showToast } = this.props;
      if (!locale) {
        throw new Error("Choose a language to preview.");
      }
      this.setStep("Loading translations…", 20);
      const scan = await requestFromSandbox(
        { type: "design-scan", pageId, selectionOnly: false },
        "design-scanned",
      );
      const keyIds = [...new Set(scan.nodes.flatMap((node) => (node.link ? [node.link.id] : [])))];
      if (keyIds.length === 0) {
        throw new Error("No linked layers on this page. Use Link to strings first.");
      }
      const translations = await fetchFigmaKeyTranslations({
        appUrl,
        auth,
        projectId: project.id,
        locale,
        keyIds,
      });
      this.setStep("Writing the preview…", 70);
      const result = await requestFromSandbox(
        {
          type: "design-preview",
          pageId,
          translations: translations.map((entry) => ({ keyId: entry.keyId, text: entry.text })),
        },
        "design-previewed",
      );
      batch(() => {
        this.issues.value = result.issues;
        this.previewing.value = true;
      });
      const summary = previewSummaryMessage({
        localeLabel: localeLabel(locale),
        applied: result.applied,
        missing: result.missing,
        issues: result.issues,
      });
      showToast(summary.message, summary.tone);
    });
  }

  restore() {
    return this.props.run(async () => {
      const result = await requestFromSandbox(
        { type: "design-restore", pageId: this.props.pageId },
        "design-restored",
      );
      batch(() => {
        this.issues.value = [];
        this.previewing.value = false;
      });
      this.props.showToast(`Restored ${result.count} layers to their original text.`);
    });
  }

  selectIssues() {
    return this.props.run(async () => {
      await requestFromSandbox(
        { type: "design-select-nodes", nodeIds: this.issues.value.map((issue) => issue.nodeId) },
        "design-nodes-selected",
      );
    });
  }

  startLinking() {
    return this.props.run(async () => {
      const { nodes } = await requestFromSandbox(
        { type: "design-selection", pageId: this.props.pageId },
        "design-selection-read",
      );
      if (nodes.length !== 1) {
        throw new Error("Select one text layer to link.");
      }
      const node = nodes[0]!;
      batch(() => {
        this.linking.value = node;
        this.query.value = node.text.slice(0, 80);
        this.results.value = [];
      });
    });
  }

  search() {
    return this.props.run(async () => {
      const query = this.query.value.trim();
      if (!query) {
        return;
      }
      const { appUrl, auth, project, showToast } = this.props;
      const keys = await searchFigmaKeys({ appUrl, auth, projectId: project.id, query });
      this.results.value = keys;
      if (keys.length === 0) {
        showToast("No keys match that search.", "warn");
      }
    });
  }

  linkTo(key: FigmaDesignKey | null) {
    return this.props.run(async () => {
      const node = this.linking.value;
      if (!node) {
        return;
      }
      await requestFromSandbox(
        {
          type: "design-link",
          links: [
            {
              nodeId: node.nodeId,
              link: key
                ? { id: key.id, key: key.key, sourcePath: key.sourcePath, maxLength: key.maxLength }
                : null,
            },
          ],
        },
        "design-linked",
      );
      this.props.showToast(key ? `Linked to ${key.key}.` : "Layer unlinked.");
      this.cancelLinking();
    });
  }

  cancelLinking() {
    batch(() => {
      this.linking.value = null;
      this.results.value = [];
    });
  }
}
