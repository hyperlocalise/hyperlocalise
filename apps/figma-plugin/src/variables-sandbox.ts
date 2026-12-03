/** Figma sandbox side of the Variables tab. Runs only inside `code.ts`. */
import type { FigmaSegment } from "./plugin-messages";
import {
  FIGMA_SEGMENT_KEY_PREFIX,
  FIGMA_SEGMENT_PLUGIN_NAMESPACE,
  mintFigmaSegmentKey,
} from "./segment-file";
import { normalizeSegmentText } from "./segment-normalize";
import { maxLengthFor } from "./upload-segments";
import type { UploadOptions } from "./upload-options";
import {
  findModeForLocale,
  mintVariableKey,
  type FigmaVariableCollectionSummary,
  type VariableModeSyncResult,
} from "./variables-model";

type StringVariable = { variable: Variable; source: string };

function readVariableKey(variable: Variable): string | null {
  const raw = variable.getPluginData(FIGMA_SEGMENT_PLUGIN_NAMESPACE);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as { key?: unknown };
    return typeof parsed.key === "string" && parsed.key.startsWith(FIGMA_SEGMENT_KEY_PREFIX)
      ? parsed.key
      : null;
  } catch {
    return null;
  }
}

function writeVariableKey(variable: Variable, key: string) {
  variable.setPluginData(FIGMA_SEGMENT_PLUGIN_NAMESPACE, JSON.stringify({ key }));
}

/** Library and extended collections are not ours to translate. */
function isLocalCollection(collection: VariableCollection) {
  const extension = (collection as { isExtension?: boolean }).isExtension === true;
  return !collection.remote && !extension;
}

/** String variables with text in the default mode; aliases are skipped. */
async function stringVariables(collection: VariableCollection): Promise<StringVariable[]> {
  const out: StringVariable[] = [];
  for (const id of collection.variableIds) {
    const variable = await figma.variables.getVariableByIdAsync(id);
    if (!variable || variable.remote || variable.resolvedType !== "STRING") {
      continue;
    }
    const value = variable.valuesByMode[collection.defaultModeId];
    if (typeof value === "string" && value.trim()) {
      out.push({ variable, source: value });
    }
  }
  return out;
}

function summarize(
  collection: VariableCollection,
  stringCount: number,
): FigmaVariableCollectionSummary {
  const defaultMode = collection.modes.find((mode) => mode.modeId === collection.defaultModeId);
  return {
    id: collection.id,
    name: collection.name,
    defaultModeName: defaultMode?.name ?? "Default",
    modeNames: collection.modes
      .filter((mode) => mode.modeId !== collection.defaultModeId)
      .map((mode) => mode.name),
    stringCount,
  };
}

async function requireCollection(collectionId: string): Promise<VariableCollection> {
  const collection = await figma.variables.getVariableCollectionByIdAsync(collectionId);
  if (!collection || !isLocalCollection(collection)) {
    throw new Error("Variable collection not found.");
  }
  return collection;
}

export async function listStringCollections(): Promise<FigmaVariableCollectionSummary[]> {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const out: FigmaVariableCollectionSummary[] = [];
  for (const collection of collections) {
    if (!isLocalCollection(collection)) {
      continue;
    }
    const variables = await stringVariables(collection);
    if (variables.length > 0) {
      out.push(summarize(collection, variables.length));
    }
  }
  return out;
}

/** Default-mode text of each string variable, keyed `figma.k.<collection>.<group>.<name>`. */
export async function extractVariableSegments(collectionId: string, options: UploadOptions) {
  const collection = await requireCollection(collectionId);
  const variables = await stringVariables(collection);
  const used = new Set(
    variables.map(({ variable }) => readVariableKey(variable)).filter(Boolean) as string[],
  );
  const segments: FigmaSegment[] = [];
  const seen = new Set<string>();
  for (const { variable, source } of variables) {
    let key = readVariableKey(variable);
    if (!key || seen.has(key)) {
      key =
        mintVariableKey(collection.name, variable.name, options.keyCase, used) ??
        mintFigmaSegmentKey();
      writeVariableKey(variable, key);
    }
    seen.add(key);
    const description = variable.description?.trim();
    const context = options.layerContext
      ? [`Variable ${collection.name} / ${variable.name}`, description].filter(Boolean).join(" — ")
      : "";
    const maxLength = maxLengthFor(source, options.maxLengthPercent);
    segments.push({
      key,
      nodeId: variable.id,
      regionIndex: 0,
      text: normalizeSegmentText(source),
      ...(context ? { context } : {}),
      ...(maxLength ? { maxLength } : {}),
    });
  }
  return { collection: summarize(collection, variables.length), segments };
}

/**
 * Writes each language's translations into a mode named after the language, creating the
 * mode when needed. The default mode holds the source and is never written.
 */
export async function syncVariableModes(
  collectionId: string,
  translationsByLocale: Record<string, Record<string, string>>,
): Promise<VariableModeSyncResult> {
  const collection = await requireCollection(collectionId);
  const variables = await stringVariables(collection);
  const result: VariableModeSyncResult = {
    modesCreated: [],
    modesUpdated: [],
    valuesWritten: 0,
    skippedLocales: [],
  };

  for (const [locale, translations] of Object.entries(translationsByLocale)) {
    const writable = variables.flatMap(({ variable }) => {
      const key = readVariableKey(variable);
      const text = key ? translations[key]?.trim() : "";
      return text ? [{ variable, text }] : [];
    });
    if (writable.length === 0) {
      result.skippedLocales.push({ locale, reason: "no_translations" });
      continue;
    }
    let mode = findModeForLocale(collection.modes, locale);
    if (mode?.modeId === collection.defaultModeId) {
      continue;
    }
    if (mode) {
      result.modesUpdated.push(locale);
    } else {
      try {
        const modeId = collection.addMode(locale);
        mode = { modeId, name: locale };
        result.modesCreated.push(locale);
      } catch {
        // Figma plans cap the number of modes per collection.
        result.skippedLocales.push({ locale, reason: "mode_limit" });
        continue;
      }
    }
    for (const { variable, text } of writable) {
      variable.setValueForMode(mode.modeId, text);
      result.valuesWritten += 1;
    }
  }
  return result;
}
