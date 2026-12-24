import type { Translation } from "../api/client";
import { bindStrings, type ProjectString, type StringIndex } from "../page/match-strings";

import type { LiveText } from "./protocol";

/** A string of the project and every element of the page that shows it. */
export type StringOnPage = { string: ProjectString; ids: number[] };

export function stringsOnPage(texts: readonly LiveText[], index: StringIndex): StringOnPage[] {
  const pageKeys = new Map(
    texts.flatMap(({ id, key, sourcePath }) =>
      key ? [[id, { key, ...(sourcePath ? { sourcePath } : {}) }] as const] : [],
    ),
  );
  const found = new Map<string, StringOnPage>();
  for (const { captureId, key, filePath } of bindStrings({ texts, pageKeys, index, choices: {} })) {
    // A key the page names but the project lacks, or has in several files, has nowhere to save to.
    const named = index.withKey(key).filter((string) => string.filePath === filePath);
    const [string] = named;
    if (!string || named.length > 1) continue;
    const known = found.get(string.id);
    if (known) known.ids.push(captureId);
    else found.set(string.id, { string, ids: [captureId] });
  }
  return [...found.values()];
}

/** What each element shows: the draft being typed, the translation, or the page's own text. */
export function entriesFor(
  strings: readonly StringOnPage[],
  translations: ReadonlyMap<string, Translation>,
  drafts: ReadonlyMap<string, string>,
  showTranslations: boolean,
): { id: number; text: string | null }[] {
  return strings.flatMap(({ string, ids }) => {
    const text = drafts.get(string.id) ?? translations.get(string.id)?.text ?? "";
    const shown = showTranslations && text.trim() !== "" ? text : null;
    return ids.map((id) => ({ id, text: shown }));
  });
}
