import { mintPatternKey } from "./key-naming";
import { DEFAULT_VARIABLE_KEY_PATTERN, type KeyCase } from "./upload-options";

/** A local variable collection with string variables, as the Variables tab lists it. */
export type FigmaVariableCollectionSummary = {
  id: string;
  name: string;
  defaultModeName: string;
  /** Mode names other than the default, such as `de` or `fr-CA`. */
  modeNames: string[];
  stringCount: number;
};

export type VariableModeSyncResult = {
  modesCreated: string[];
  modesUpdated: string[];
  valuesWritten: number;
  /** Languages left out: no translations yet, or the Figma plan's mode limit was reached. */
  skippedLocales: Array<{ locale: string; reason: "no_translations" | "mode_limit" }>;
};

/** Variables upload as their own file, one per collection, keyed by the collection id. */
export function variablePageName(collectionName: string): string {
  return `Variables — ${collectionName}`;
}

/** `button/primary/label` in "Copy" → collection Copy, group button/primary, variable label. */
export function variableKeyParts(collectionName: string, variableName: string) {
  const path = variableName.split("/").map((part) => part.trim());
  const variable = path.pop() ?? variableName;
  return { collection: collectionName, group: path.join(" "), variable };
}

export function mintVariableKey(
  collectionName: string,
  variableName: string,
  keyCase: KeyCase,
  used: Set<string>,
): string | null {
  return mintPatternKey(
    DEFAULT_VARIABLE_KEY_PATTERN,
    variableKeyParts(collectionName, variableName),
    keyCase,
    used,
  );
}

/** The existing mode for a language: same name, case and `_`/`-` ignored. */
export function findModeForLocale<T extends { name: string }>(
  modes: readonly T[],
  locale: string,
): T | undefined {
  const wanted = locale.trim().toLowerCase().replace(/_/g, "-");
  return modes.find((mode) => mode.name.trim().toLowerCase().replace(/_/g, "-") === wanted);
}
