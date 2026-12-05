import {
  collectFigmaPage,
  isFigmaPageJobPayload,
  pullFigmaSourcePage,
  pullFigmaTranslations,
} from "../hyperlocalise-client";
import { localeLabel } from "../locale-label";
import { pickTranslationsForLocale, projectLocalesMatch } from "../locale-map";
import { requestFromSandbox } from "../sandbox-request";
import { variablePageName, type VariableModeSyncResult } from "../variables-model";
import type { PluginStore } from "./plugin-store";

function requireVariablesContext(store: PluginStore) {
  const auth = store.auth.value;
  const projectId = store.settings.value.projectId.trim();
  const file = store.file.value;
  if (!auth || !projectId || !file) {
    throw new Error("Connect and choose a project first.");
  }
  return { auth, projectId, file, appUrl: store.settings.value.appUrl };
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export async function loadVariableCollections(store: PluginStore) {
  store.variablesLoading.value = true;
  try {
    const { collections } = await requestFromSandbox(
      { type: "variables-list" },
      "variables-listed",
    );
    store.variableCollections.value = collections;
    const ids = new Set(collections.map((collection) => collection.id));
    const kept = store.selectedCollectionIds.value.filter((id) => ids.has(id));
    store.selectedCollectionIds.value =
      kept.length > 0 || collections.length !== 1 ? kept : [collections[0]!.id];
  } catch (error) {
    await store.handleActionError(error);
  } finally {
    store.variablesLoading.value = false;
  }
}

export function toggleVariableCollection(store: PluginStore, collectionId: string) {
  const current = store.selectedCollectionIds.value;
  store.selectedCollectionIds.value = current.includes(collectionId)
    ? current.filter((id) => id !== collectionId)
    : [...current, collectionId];
}

/** Sends the default-mode text of each chosen collection as its own file. */
export function sendVariableCollections(store: PluginStore) {
  return store.runAction("variables", async () => {
    const { auth, projectId, file, appUrl } = requireVariablesContext(store);
    const ids = [...store.selectedCollectionIds.value];
    if (ids.length === 0) {
      throw new Error("Choose a variable collection.");
    }
    const options = store.settings.value.uploadOptions;
    let strings = 0;
    for (const collectionId of ids) {
      const extracted = await requestFromSandbox(
        { type: "variables-extract", collectionId, uploadOptions: options },
        "variables-extracted",
      );
      if (extracted.segments.length === 0) {
        continue;
      }
      await collectFigmaPage({
        appUrl,
        auth,
        projectId,
        fileKey: file.fileKey,
        pageId: collectionId,
        fileName: file.fileName,
        pageName: variablePageName(extracted.collection.name),
        segments: extracted.segments,
        labels: options.labels,
        keepApprovedTranslations: options.keepApprovedTranslations,
      });
      strings += extracted.segments.length;
    }
    if (strings === 0) {
      throw new Error("The chosen collections have no string variables with text.");
    }
    store.showToast(
      `Sent ${plural(strings, "variable")} from ${plural(ids.length, "collection")}.`,
    );
  });
}

async function translationsForCollection(store: PluginStore, collectionId: string) {
  const { auth, projectId, file, appUrl } = requireVariablesContext(store);
  const sourceLocale = store.sourceLocale.value;
  const source = await pullFigmaSourcePage({
    appUrl,
    auth,
    projectId,
    fileKey: file.fileKey,
    pageId: collectionId,
    locale: sourceLocale,
  }).catch(() => null);
  if (!source || source.needsReupload || source.entries.length === 0) {
    return null;
  }
  const byLocale: Record<string, Record<string, string>> = {};
  const targets = store.translateToOptions.value
    .map((option) => option.value)
    .filter((locale) => !projectLocalesMatch(locale, sourceLocale));
  for (const locale of targets) {
    try {
      const pulled = await pullFigmaTranslations({
        appUrl,
        auth,
        projectId,
        fileKey: file.fileKey,
        pageId: collectionId,
        locale,
      });
      const map = isFigmaPageJobPayload(pulled) ? pulled.translationsByLocale : pulled;
      byLocale[locale] = pickTranslationsForLocale(map, locale) ?? {};
    } catch {
      // A language with nothing translated yet is reported as skipped by the sandbox.
      byLocale[locale] = {};
    }
  }
  return byLocale;
}

export function syncResultMessage(results: VariableModeSyncResult[]) {
  const created = new Set(results.flatMap((result) => result.modesCreated));
  const updated = new Set(results.flatMap((result) => result.modesUpdated));
  const values = results.reduce((sum, result) => sum + result.valuesWritten, 0);
  const limited = new Set(
    results.flatMap((result) =>
      result.skippedLocales
        .filter((entry) => entry.reason === "mode_limit")
        .map((entry) => entry.locale),
    ),
  );
  const parts = [`Wrote ${plural(values, "translation")}`];
  if (created.size > 0) {
    parts.push(`added ${plural(created.size, "mode")}`);
  }
  if (updated.size > 0) {
    parts.push(`updated ${plural(updated.size, "mode")}`);
  }
  let message = `${parts.join(", ")}.`;
  if (limited.size > 0) {
    message += ` Your Figma plan has no room for more modes, so ${[...limited]
      .map((locale) => localeLabel(locale))
      .join(", ")} ${limited.size === 1 ? "was" : "were"} skipped.`;
  }
  return { message, tone: limited.size > 0 || values === 0 ? "warn" : "positive" } as const;
}

/** Writes each language's translations into a mode named after it, one collection at a time. */
export function syncVariableTranslations(store: PluginStore) {
  return store.runAction("variables", async () => {
    const ids = [...store.selectedCollectionIds.value];
    if (ids.length === 0) {
      throw new Error("Choose a variable collection.");
    }
    const results: VariableModeSyncResult[] = [];
    const notSent: string[] = [];
    for (const collectionId of ids) {
      const translationsByLocale = await translationsForCollection(store, collectionId);
      if (!translationsByLocale) {
        const name = store.variableCollections.value.find((entry) => entry.id === collectionId);
        notSent.push(name?.name ?? collectionId);
        continue;
      }
      const { result } = await requestFromSandbox(
        { type: "variables-sync", collectionId, translationsByLocale },
        "variables-synced",
      );
      results.push(result);
    }
    if (results.length === 0) {
      throw new Error(`Send ${notSent.join(", ")} to Hyperlocalise first.`);
    }
    const outcome = syncResultMessage(results);
    store.showToast(
      notSent.length > 0
        ? `${outcome.message} ${notSent.join(", ")} ${notSent.length === 1 ? "was" : "were"} never sent.`
        : outcome.message,
      notSent.length > 0 ? "warn" : outcome.tone,
    );
    await loadVariableCollections(store);
  });
}
