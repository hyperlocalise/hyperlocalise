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
import { describePreviewIssues, type PreviewFidelity } from "../frame-preview";
import { buildPreviewBundle, downloadFile } from "../frame-preview-bundle";
import {
  fetchFigmaKeyTranslations,
  matchFigmaKeys,
  searchFigmaKeys,
  syncFigmaFrameVisualContext,
  type FigmaResourceAuth,
  type FigmaSessionProject,
} from "../hyperlocalise-client";
import { localeLabel } from "../locale-label";
import { requestFromSandbox } from "../sandbox-request";
import type { StepProgress } from "../workflow-ui";

type ToastTone = "positive" | "warn" | "critical";

export type DesignContextProps = {
  appUrl: string;
  auth: FigmaResourceAuth;
  project: FigmaSessionProject;
  pageId: string;
  fileName: string;
  locale: string;
  disabled: boolean;
  /** Runs work under the app's shared busy state, token refresh and error toasts. */
  run: (work: () => Promise<void>) => Promise<void>;
  showToast: (message: string, tone?: ToastTone) => void;
  /** Saves an exported preview bundle. Tests replace it. */
  download?: (fileName: string, bytes: Uint8Array) => void;
};

/** What one exported frame could and could not convert. */
export type PreviewExportReport = {
  frameName: string;
  fileName: string;
  fidelity: PreviewFidelity;
  /** Unconverted fonts and effects, or null when there are none. */
  issues: string | null;
  linkedLayers: number;
};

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
  readonly previewReports = signal<PreviewExportReport[]>([]);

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
  private async linkedFrames(verb: string) {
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
          ? `Linked layers must sit inside a frame to ${verb === "syncing" ? "sync" : "export"}.`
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
   * Saves each frame with linked layers as a portable HTML preview (`.hlpreview.zip`) in
   * the project's source language, for the Screenshots library's upload.
   */
  exportPreviews() {
    return this.withProgress(async () => {
      const { project, showToast } = this.props;
      const download = this.props.download ?? downloadFile;
      this.setStep("Finding frames with linked layers…", 5);
      const fileKey = await this.resolveFileKey();
      const { frames, unframed } = await this.linkedFrames("exporting");
      const reports: PreviewExportReport[] = [];
      for (const [index, frame] of frames.entries()) {
        this.setStep(
          `Converting “${frame.name}” (${index + 1}/${frames.length})…`,
          10 + Math.round((index / frames.length) * 85),
        );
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
        download(bundle.fileName, bundle.bytes);
        reports.push({
          frameName: frame.name,
          fileName: bundle.fileName,
          fidelity: bundle.preview.fidelity,
          issues:
            bundle.preview.issues.length > 0 ? describePreviewIssues(bundle.preview.issues) : null,
          linkedLayers: bundle.preview.manifest.nodes.length,
        });
      }
      this.previewReports.value = reports;
      const approximate = reports.filter((report) => report.fidelity !== "high").length;
      const frameWord = reports.length === 1 ? "preview" : "previews";
      const skipped = unframed > 0 ? ` ${unframed} linked layers outside frames were skipped.` : "";
      showToast(
        `Saved ${reports.length} ${frameWord}. In ${project.name}, open Screenshots and choose Upload preview.${
          approximate > 0 ? ` ${approximate} differ from the design; see the list below.` : ""
        }${skipped}`,
        approximate > 0 || unframed > 0 ? "warn" : "positive",
      );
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
