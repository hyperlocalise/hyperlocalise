import type {
  DesignFrameExport,
  DesignTextNode,
  FigmaKeyLink,
  TextFitIssue,
} from "./design-context";
import type { FrameSnapshot } from "./frame-preview";
import type { FigmaPageJobBinding } from "./page-binding";
import type { SampleValues } from "./icu-format";
import type { PluralForms } from "./plural-forms";
import type { PseudoOptions } from "./pseudo-localize";
import type { UploadSegmentStats } from "./upload-segments";
import type { UploadOptions } from "./upload-options";
import type { FigmaVariableCollectionSummary, VariableModeSyncResult } from "./variables-model";

export type FigmaSegment = {
  key: string;
  nodeId: string;
  regionIndex: number;
  text: string;
  /** Where the text sits, such as "Checkout › Payment › CTA". */
  context?: string;
  /** Character limit for translations. */
  maxLength?: number;
};

/** The language Apply last wrote onto a page, and the project it came from. */
export type AppliedPageLocale = { projectId: string; locale: string };

export type FigmaFileInfo = {
  fileKey: string;
  fileName: string;
  pageId: string;
  pageName: string;
  appliedLocale?: AppliedPageLocale | null;
};

export type FigmaPageOption = {
  pageId: string;
  pageName: string;
  appliedLocale?: AppliedPageLocale | null;
};

export type PluginSettings = {
  appUrl: string;
  accessToken: string | null;
  refreshToken: string | null;
  connectionToken: string | null;
  /** @deprecated Use connectionToken or accessToken from Integrations / OAuth. */
  personalAccessToken: string | null;
  userEmail: string | null;
  organizationSlug: string;
  organizationName: string | null;
  projectId: string;
  /** Language to translate into (single picker labeled “Translate to”). */
  selectedLocale: string;
  /** Figma page ids selected for upload / translate / apply. */
  selectedPageIds: string[];
  preserveFormatting: boolean;
  lastJobId: string | null;
  appliedLocaleByPage: Record<string, string>;
  /** Where Apply writes translations: a copy of each page per language, or the originals. */
  applyTarget: ApplyTarget;
  /** Languages Apply writes in one run when applying to copies. */
  applyLocales: string[];
  /** Which layers Upload sends and how it names and describes them. */
  uploadOptions: UploadOptions;
  /** Values shown for ICU placeholders and plurals on page copies and previews. */
  sampleValues: SampleValues;
  pseudoOptions: PseudoOptions;
};

/** The text layer selected for plural forms. */
export type PluralSelection = {
  nodeId: string;
  layerName: string;
  text: string;
  forms: PluralForms | null;
};

export type ApplyTarget = "copies" | "originals";

export type FigmaPageJob = {
  jobId: string;
  status: "queued" | "running" | "waiting_for_review" | "succeeded" | "failed" | "cancelled";
  projectId: string;
  sourcePath: string;
  targetLocales: string[];
  lastError: string | null;
  translationsByLocale: Record<string, Record<string, string>>;
};

export type UiToSandboxMessage =
  | { type: "boot" }
  | { type: "storage-set"; settings: PluginSettings }
  | { type: "binding-set"; binding: FigmaPageJobBinding; pageId: string }
  | { type: "binding-clear"; pageId: string }
  | {
      type: "extract";
      pageId: string;
      preserveFormatting: boolean;
      /** When true, ignore the canvas selection and read every text node on the page. */
      wholePage?: boolean;
      /** Set for Upload: filters layers, merges duplicates and names new keys. */
      uploadOptions?: UploadOptions;
    }
  | {
      type: "apply";
      pageId: string;
      translations: Record<string, string>;
      sourceByKey: Record<string, string>;
      /** The project the translations come from. Kept on the page with the locale. */
      projectId: string;
      preserveFormatting: boolean;
      /** Render ICU placeholders and plurals with sample values in this locale. */
      format?: { locale: string; sampleValues: SampleValues; placeholders: boolean };
    }
  | { type: "binding-read"; pageId: string }
  | { type: "design-scan"; pageId: string; selectionOnly: boolean }
  | { type: "design-selection"; pageId: string }
  | { type: "design-link"; links: Array<{ nodeId: string; link: FigmaKeyLink | null }> }
  | { type: "design-frames"; pageId: string }
  | { type: "design-export-frame"; frame: Omit<DesignFrameExport, "contentType" | "imageBase64"> }
  /** Reads a frame for a portable HTML preview bundle. */
  | { type: "design-export-preview"; frameNodeId: string }
  | {
      type: "design-preview";
      pageId: string;
      translations: Array<{ keyId: string; text: string | null }>;
    }
  | { type: "design-restore"; pageId: string }
  | { type: "design-select-nodes"; nodeIds: string[] }
  | { type: "design-file-link-set"; url: string }
  | { type: "resize-ui"; height: number }
  /** Builds (or rebuilds) the language copy of a page from the original. */
  | { type: "locale-copy"; pageId: string; locale: string; localeLabel: string }
  /** Plugin iframes cannot open windows; the sandbox opens the URL in the browser. */
  | { type: "open-external"; url: string }
  | { type: "cancel" }
  /** Rebuilds the pseudo-localized copy of a page from the original. */
  | {
      type: "pseudo-localize";
      pageId: string;
      sourceLocale: string;
      options: PseudoOptions;
      sampleValues: SampleValues;
    }
  | { type: "plural-read" }
  | { type: "plural-set"; nodeId: string; forms: PluralForms }
  | { type: "plural-clear"; nodeId: string }
  | { type: "variables-list" }
  | { type: "variables-extract"; collectionId: string; uploadOptions: UploadOptions }
  | {
      type: "variables-sync";
      collectionId: string;
      translationsByLocale: Record<string, Record<string, string>>;
    };

export type SandboxToUiMessage =
  | {
      type: "ready";
      settings: PluginSettings;
      file: FigmaFileInfo;
      pages: FigmaPageOption[];
      binding: FigmaPageJobBinding | null;
      legacySessionCleared?: boolean;
    }
  | {
      type: "page-changed";
      file: FigmaFileInfo;
      pages: FigmaPageOption[];
      binding: FigmaPageJobBinding | null;
    }
  | { type: "binding-loaded"; pageId: string; binding: FigmaPageJobBinding | null }
  | {
      type: "extracted";
      segments: FigmaSegment[];
      file: FigmaFileInfo;
      /** "selection" when only the selected layers on the page were read. */
      scope: "selection" | "page";
      /** Set for Upload: what the options skipped or merged. */
      stats?: UploadSegmentStats;
    }
  | { type: "applied"; count: number; overflowNodeIds: string[] }
  | { type: "locale-copy-ready"; pageId: string; copyPageId: string; copyPageName: string }
  | {
      type: "design-scanned";
      nodes: DesignTextNode[];
      fileLink: string | null;
      /** Only set for plugins allowed to read `figma.fileKey`. */
      figmaFileKey: string | null;
      /** Layers on the page that still show a translation preview. */
      previewing: number;
    }
  | { type: "design-selection-read"; nodes: DesignTextNode[] }
  | { type: "design-linked"; count: number }
  | {
      type: "design-frames-read";
      frames: Array<Omit<DesignFrameExport, "contentType" | "imageBase64">>;
      /** Linked layers that sit directly on the page, outside any frame. */
      unframed: number;
      /** Layers on the page that still show a translation preview. */
      previewing: number;
    }
  | { type: "design-frame-exported"; frame: DesignFrameExport }
  | {
      type: "design-preview-exported";
      snapshot: FrameSnapshot;
      screenshot: { path: string; bytes: Uint8Array };
      images: Array<{ path: string; bytes: Uint8Array }>;
    }
  | { type: "design-previewed"; applied: number; missing: number; issues: TextFitIssue[] }
  | { type: "design-restored"; count: number }
  | { type: "design-nodes-selected"; count: number }
  | { type: "design-file-link-saved" }
  | { type: "error"; message: string }
  | { type: "pseudo-localized"; copyPageName: string; count: number; overflowNodeIds: string[] }
  | { type: "plural-selection"; selection: PluralSelection | null; reason: string | null }
  | { type: "plural-saved"; selection: PluralSelection }
  | { type: "variables-listed"; collections: FigmaVariableCollectionSummary[] }
  | {
      type: "variables-extracted";
      collection: FigmaVariableCollectionSummary;
      segments: FigmaSegment[];
    }
  | { type: "variables-synced"; result: VariableModeSyncResult };

export const SETTINGS_STORAGE_KEY = "hyperlocalise:figma-plugin:settings:v1";
