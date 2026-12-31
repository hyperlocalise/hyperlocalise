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
import { describe, expect, it } from "vite-plus/test";

import { lint } from "../test/lint.ts";

const RULE = "require-language-cue";

describe("hyperlocalise/require-language-cue", () => {
  it("allows the shared component, and codes that are not shown as text", () => {
    expect(
      lint(
        RULE,
        `import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
        const a = <Language locale={job.targetLocale} />;
        const b = <LanguageList locales={targetLocales} />;
        const c = <SelectItem value={locale} label={formatLocaleDisplayName(intl, locale)} />;
        const d = files.join(", ");
        const e = locales.join("|");
        const f = <p>{locales.length}</p>;
        const g = <FieldError>{errors.sourceLocale}</FieldError>;`,
      ),
    ).toEqual([]);
  });

  it("reports flags taken straight from the helper", () => {
    expect(lint(RULE, `import { getLocaleFlagEmoji } from "@/lib/i18n/locales";`)).toHaveLength(1);
  });

  it("reports a code or a bare name as text", () => {
    expect(
      lint(
        RULE,
        `const a = <Badge>{locale}</Badge>;
        const b = <td>{row.targetLocale}</td>;
        const c = <>{job?.locale}</>;
        const d = <Text>{formatLocaleDisplayName(intl, locale)}</Text>;
        const e = <Chip>{languageName(code)}</Chip>;
        const f = <td>{job.targetLocale ?? <NoValue />}</td>;`,
      ),
    ).toHaveLength(6);
  });

  it("reports a code as an option's label", () => {
    expect(
      lint(
        RULE,
        `const a = locales.map((locale) => ({ value: locale, label: locale }));
        const b = { value: entry.locale, label: entry.locale };`,
      ),
    ).toHaveLength(2);
  });

  it("reports a code inside a message", () => {
    expect(
      lint(
        RULE,
        `const a = <FormattedMessage {...m.source} values={{ locale: job.sourceLocale }} />;`,
      ),
    ).toHaveLength(1);
  });

  it("reports codes joined with commas", () => {
    expect(
      lint(
        RULE,
        `const a = job.failedLocales.join(", "); const b = localeIds.join(", ");
        const c = intl.formatList(job.locales, { type: "unit" });`,
      ),
    ).toHaveLength(3);
  });
});
