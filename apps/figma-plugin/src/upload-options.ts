/** How Upload picks layers and builds strings. Saved with the plugin settings. */
export type KeyNaming = "id" | "pattern";
export type KeyCase = "snake" | "camel";

export type UploadOptions = {
  /** Skip layers that are hidden, or sit inside a hidden layer. */
  skipHidden: boolean;
  /** Skip layers that are locked, or sit inside a locked layer. */
  skipLocked: boolean;
  /** Skip text with no letters (prices, numbers, symbols) and layers named with a leading `#`. */
  skipUntranslatable: boolean;
  /** Identical texts become one string, so translators see "Submit" once. */
  mergeDuplicates: boolean;
  /** Send "Page › Frame › Layer" as each string's context. */
  layerContext: boolean;
  /** Character limit as a percentage of the source length, such as 130. Null for no limit. */
  maxLengthPercent: number | null;
  /** Labels added to every uploaded string. */
  labels: string[];
  /** When a string's text changes, keep its approved translations approved. */
  keepApprovedTranslations: boolean;
  /** Keys for new layers: a random id, or built from the page, frame and layer names. */
  keyNaming: KeyNaming;
  keyPattern: string;
  keyCase: KeyCase;
};

export const DEFAULT_KEY_PATTERN = "[%page].[%frame].[%element]";
export const DEFAULT_VARIABLE_KEY_PATTERN = "[%collection].[%group].[%variable]";

export const DEFAULT_UPLOAD_OPTIONS: UploadOptions = {
  skipHidden: true,
  skipLocked: false,
  skipUntranslatable: true,
  // Off by default: on a page uploaded before, the other layers' keys leave the file.
  mergeDuplicates: false,
  layerContext: true,
  maxLengthPercent: null,
  labels: [],
  keepApprovedTranslations: false,
  keyNaming: "id",
  keyPattern: DEFAULT_KEY_PATTERN,
  keyCase: "snake",
};

const MAX_LABELS = 20;
const MAX_LABEL_LENGTH = 64;
const MAX_LENGTH_PERCENT_MIN = 50;
const MAX_LENGTH_PERCENT_MAX = 1_000;

/** Labels use letters, digits, `_` and `-`, like string tags in Hyperlocalise. */
export function normalizeLabel(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}_-]+/gu, "")
    .slice(0, MAX_LABEL_LENGTH);
}

export function parseLabels(value: string | readonly unknown[]): string[] {
  const raw = typeof value === "string" ? value.split(",") : value;
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") {
      continue;
    }
    const label = normalizeLabel(entry);
    if (!label || seen.has(label.toLowerCase())) {
      continue;
    }
    seen.add(label.toLowerCase());
    labels.push(label);
    if (labels.length >= MAX_LABELS) {
      break;
    }
  }
  return labels;
}

export function normalizeMaxLengthPercent(value: unknown): number | null {
  const parsed = typeof value === "string" ? Number.parseInt(value.trim(), 10) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) {
    return null;
  }
  const rounded = Math.round(parsed);
  if (rounded < MAX_LENGTH_PERCENT_MIN) {
    return null;
  }
  return Math.min(rounded, MAX_LENGTH_PERCENT_MAX);
}

function bool(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

export function mergeUploadOptions(value: unknown): UploadOptions {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_UPLOAD_OPTIONS, labels: [] };
  }
  const candidate = value as Partial<Record<keyof UploadOptions, unknown>>;
  const defaults = DEFAULT_UPLOAD_OPTIONS;
  return {
    skipHidden: bool(candidate.skipHidden, defaults.skipHidden),
    skipLocked: bool(candidate.skipLocked, defaults.skipLocked),
    skipUntranslatable: bool(candidate.skipUntranslatable, defaults.skipUntranslatable),
    mergeDuplicates: bool(candidate.mergeDuplicates, defaults.mergeDuplicates),
    layerContext: bool(candidate.layerContext, defaults.layerContext),
    maxLengthPercent:
      candidate.maxLengthPercent == null
        ? null
        : normalizeMaxLengthPercent(candidate.maxLengthPercent),
    labels: Array.isArray(candidate.labels) ? parseLabels(candidate.labels) : [],
    keepApprovedTranslations: bool(
      candidate.keepApprovedTranslations,
      defaults.keepApprovedTranslations,
    ),
    keyNaming: candidate.keyNaming === "pattern" ? "pattern" : "id",
    keyPattern:
      typeof candidate.keyPattern === "string" && candidate.keyPattern.trim()
        ? candidate.keyPattern.trim().slice(0, 200)
        : defaults.keyPattern,
    keyCase: candidate.keyCase === "camel" ? "camel" : "snake",
  };
}
