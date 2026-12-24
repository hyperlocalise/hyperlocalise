/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { HubspotStringTree } from "./document";
import type { HubspotFormDefinition, HubspotFormFieldGroup } from "./form-definition";

/**
 * The parts of a form have no id, so the text above their fields has the part's place as its key.
 * These helpers find each part of the source form again in a form in another language, whose parts may
 * have another order.
 */
type FormPair = {
  source: HubspotFormDefinition;
  copy: HubspotFormDefinition;
  /** The source form as we imported it. Parts that changed in HubSpot since then have no match. */
  imported?: HubspotStringTree;
};

function fieldNames(group: HubspotFormFieldGroup): string[] {
  return (group.fields ?? []).flatMap(({ name }) => name?.trim() || []);
}

function importedText({ groups }: HubspotStringTree, index: number) {
  const group = typeof groups === "object" ? groups[index] : undefined;
  return typeof group === "object" ? group.richText : undefined;
}

/** Pairs of places, in the source and in the copy, that hold the same part. */
function matchingGroups({ source, copy, imported }: FormPair): [string, string][] {
  const sourceNames = (source.fieldGroups ?? []).map(fieldNames);
  const copyNames = (copy.fieldGroups ?? []).map(fieldNames);
  const withoutFields = (groups: string[][]) =>
    groups.flatMap((names, index) => (names.length === 0 ? [index] : []));
  const sourceTexts = withoutFields(sourceNames);
  const copyTexts = withoutFields(copyNames);
  return sourceNames.flatMap((names, index): [string, string][] => {
    if (imported && importedText(imported, index) !== source.fieldGroups?.[index]?.richText) {
      return [];
    }
    const place =
      names.length > 0
        ? copyNames.findIndex((others) => others.some((name) => names.includes(name)))
        : sourceTexts.length === copyTexts.length
          ? (copyTexts[sourceTexts.indexOf(index)] ?? -1)
          : -1;
    return place < 0 ? [] : [[String(index), String(place)]];
  });
}

function withGroups(tree: HubspotStringTree, places: [string, string][]): HubspotStringTree {
  const { groups, ...rest } = tree;
  if (!groups || typeof groups === "string") {
    return tree;
  }
  const moved = places.flatMap(([from, to]) => (groups[from] ? [[to, groups[from]]] : []));
  return moved.length > 0 ? { ...rest, groups: Object.fromEntries(moved) } : rest;
}

/** The text of a copy, under the keys that its parts have in the source form. */
export function withSourceGroupKeys(copyTree: HubspotStringTree, forms: FormPair) {
  return withGroups(
    copyTree,
    matchingGroups(forms).map(([source, copy]) => [copy, source]),
  );
}

/** Translations of the source form, under the keys that its parts have in the copy. */
export function withCopyGroupKeys(sourceTree: HubspotStringTree, forms: FormPair) {
  return withGroups(sourceTree, matchingGroups(forms));
}
