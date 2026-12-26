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

const YAML_EXTENSION = /\.ya?ml$/i;

export function isYamlFilename(filename: string) {
  return YAML_EXTENSION.test(filename);
}

function normalizeLocale(locale: string) {
  return locale.trim().replaceAll("_", "-").toLowerCase();
}

function languageOf(locale: string) {
  return normalizeLocale(locale).split("-")[0]!;
}

/**
 * Whether a YAML file's top-level key names the source locale, or its language alone (`en:` for
 * en-US). Downloads give such a file the target locale as that key (`yamlRootNamesLocale` in Go).
 */
export function yamlRootNamesLocale(root: string, locale: string) {
  const name = normalizeLocale(root);
  return name !== "" && (name === normalizeLocale(locale) || name === languageOf(locale));
}

/**
 * The source key of each entry in a translated Rails-style YAML file, whose only top-level key is
 * its own locale: `fr.title` to `en.title`. Undefined when the file is not one in the target
 * locale's language.
 */
export function yamlLocaleRootAliases(
  entryKeys: readonly string[],
  sourceRoot: string,
  targetLocale: string,
): Record<string, string> | undefined {
  const root = entryKeys[0]?.split(".", 1)[0];
  if (
    !root ||
    root === sourceRoot ||
    languageOf(root) !== languageOf(targetLocale) ||
    !entryKeys.every((key) => key.startsWith(`${root}.`))
  ) {
    return undefined;
  }
  return Object.fromEntries(
    entryKeys.map((key) => [key, `${sourceRoot}${key.slice(root.length)}`]),
  );
}
