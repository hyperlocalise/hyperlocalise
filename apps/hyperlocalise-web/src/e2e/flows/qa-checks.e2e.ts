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
/*
 * One string for each QA check that the other flows leave out, in the editor and in a scan. Scans
 * use the `hl` release pinned in lib/translation/sandbox-cli-version.ts, and the editor uses
 * go-svc's current code, so these tests also show when the two disagree.
 */

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { qaSettingsDialogMessages } from "@/packages/qa/setting-checks/qa-settings-dialog.messages";
import { qaCustomChecksMessages } from "@/packages/qa/setting-checks/adding-checks/qa-custom-checks.messages";
import { contentEditorFormatChecksMessages } from "../../packages/content-editor/showing-checks/format-checks.messages";
import { qaCleanScanMessages } from "@/packages/qa/reviewing-findings/qa-clean-scan.messages";
import { qaCheckMessages } from "@/packages/qa/setting-checks/qa-check-label.messages";
import { db, schema } from "@/lib/database/client";
import { uneditedMatchMessage } from "@/lib/qa/unedited-match";
import { memoryMatchScore } from "@/lib/reporting/memory-match-index";
import type {
  TranslationQaCheckType,
  TranslationQaSeverity,
} from "@/packages/qa/setting-checks/qa-check";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  saveDraft,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { openPanelByTitle } from "../helpers/editor-actions";
import {
  changeQaSettings,
  chooseQaLevel,
  qaLevelField,
  changeTranslation,
  expectListedFindings,
  filterFindings,
  runScan,
} from "../helpers/qa-findings-fixture";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import {
  attachMemory,
  seedGlossary,
  seedMemory,
  seedMemoryEntries,
} from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const CHECKED = { timeout: 30_000, interval: 500 };
/** Each test scans a project, one of them three times. */
const TEST_TIMEOUT_MS = 420_000;

type ExpectedCheck = {
  checkType: TranslationQaCheckType;
  severity: TranslationQaSeverity;
  /** go-svc and the CLI write it. The app has no message to import for it. */
  message: string;
};

type Mistake = ExpectedCheck & {
  key: string;
  sourceText: string;
  /** Left out, the string is untranslated. */
  text?: string;
  correctText: string;
  /** Text that only this string's row shows, when that is not its source text. */
  rowText?: string;
};

const PUNCTUATION: ExpectedCheck = {
  checkType: "punctuation_mismatch",
  severity: "warning",
  message: "The ending punctuation differs from the source.",
};

const SAME_AS_SOURCE: ExpectedCheck = {
  checkType: "same_as_source",
  severity: "warning",
  message: "Target value matches source.",
};

const MISSING: Mistake = {
  key: "cart.empty",
  sourceText: "Empty the cart",
  correctText: "Vider le panier",
  checkType: "not_localized",
  severity: "error",
  message: "Target value is empty.",
};

const ONLY_SPACES: Mistake = {
  key: "window.close",
  sourceText: "Close the window",
  text: "   ",
  correctText: "Fermer la fenêtre",
  checkType: "whitespace_only",
  severity: "warning",
  message: "Target value contains only whitespace.",
};

/** One mistake for each check that is on by default, with the severity the docs give it. */
const MISTAKES: readonly Mistake[] = [
  MISSING,
  ONLY_SPACES,
  {
    key: "support.contact",
    sourceText: "Contact support",
    text: "Contact support",
    correctText: "Contacter l’assistance",
    ...SAME_AS_SOURCE,
  },
  {
    key: "order.ready",
    sourceText: "Your order is ready",
    text: "Votre commande est\nprête",
    correctText: "Votre commande est prête",
    checkType: "escaped_char_mismatch",
    severity: "warning",
    message: "Target introduces escaped characters (\\n) that are not in the source.",
  },
  {
    key: "upload.count",
    sourceText: "{count, plural, one {# file} other {# files}}",
    rowText: "files",
    text: "{count, plural, one {# fichier} few {# fichiers} other {# fichiers}}",
    correctText: "{count, plural, one {# fichier} other {# fichiers}}",
    checkType: "unreachable_plural_case",
    severity: "warning",
    message: 'Locale fr-FR never selects plural case "few".',
  },
  {
    key: "changes.saved",
    sourceText: "Your changes are saved.",
    text: "Vos modifications sont enregistrées",
    correctText: "Vos modifications sont enregistrées.",
    ...PUNCTUATION,
  },
];

const CAPITALIZATION: Mistake = {
  key: "account.create",
  sourceText: "Create an account",
  text: "créer un compte",
  correctText: "Créer un compte",
  checkType: "character_case_mismatch",
  severity: "warning",
  message: "The translation starts with different capitalization than the source.",
};

const CORRECT = {
  key: "settings.save",
  sourceText: "Save your changes",
  text: "Enregistrez vos modifications",
} as const satisfies SeededString;

/** A project with the default QA checks. */
async function provisionProject(strings: readonly SeededString[], targetLocales?: string[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(admin, strings, { targetLocales });
  return { page, project, file };
}

/** A scan's findings as `key locale check severity: message`, sorted. */
async function readFindings(runId: string) {
  const { translationQaFindings: findings } = schema;
  const rows = await db
    .select({
      key: findings.key,
      locale: findings.targetLocale,
      checkType: findings.checkType,
      severity: findings.severity,
      message: findings.message,
    })
    .from(findings)
    .where(eq(findings.runId, runId));
  return rows.map(({ key, locale, ...check }) => findingLine(key, check, locale)).toSorted();
}

function findingLine(
  key: string,
  { checkType, severity, message }: Omit<ExpectedCheck, "checkType"> & { checkType: string },
  locale = "fr-FR",
) {
  return `${key} ${locale} ${checkType} ${severity}: ${message}`;
}

const findingLines = (mistakes: readonly Mistake[]) =>
  mistakes.map((mistake) => findingLine(mistake.key, mistake)).toSorted();

/** Opens the editor's QA panel, which follows the open string. */
async function openQaPanel(page: Page) {
  await editorRow(page, "").first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  // The editor remembers an open panel, and a click on its tab would close it.
  await openPanelByTitle(page, "qa");
}

/** Opens a string and waits until the QA panel shows this problem and no other, or none. */
async function expectEditorProblem(page: Page, rowText: string, problem: ExpectedCheck | null) {
  await openRow(editorRow(page, rowText));
  // The panel also lists the string's QA history, which keeps the findings of earlier scans.
  const checks = page.locator("[data-qa-details]").getByTestId("editor-format-checks");
  const withStatus = (status: "statusPass" | "statusWarn" | "statusFail") =>
    checks.getByRole("listitem").filter({
      has: page.getByText(uiText(contentEditorFormatChecksMessages[status]), { exact: true }),
    });
  await vi.waitFor(async () => {
    expect(await checks.getAttribute("aria-busy", { timeout: 1_000 })).toBe("false");
    const warnings = await withStatus("statusWarn").allInnerTexts();
    const errors = await withStatus("statusFail").allInnerTexts();
    const problems = [...warnings, ...errors];
    if (!problem) {
      // go-svc reports a passed format check, so an empty panel has not loaded.
      expect(await withStatus("statusPass").count()).toBeGreaterThan(0);
      expect(problems, `problems on "${rowText}"`).toEqual([]);
      return;
    }
    const found = (problem.severity === "error" ? errors : warnings).filter((text) =>
      text.includes(problem.message),
    );
    expect(found, `${problem.checkType} on "${rowText}"`).toHaveLength(1);
    expect(problems, `problems on "${rowText}"`).toHaveLength(1);
  }, CHECKED);
}

describe("QA checks", () => {
  useE2eBrowser();

  // @journey qa.check
  it(
    "find each mistake in the editor and in a scan, and none once it is corrected",
    async () => {
      const { page, project, file } = await provisionProject([
        ...MISTAKES,
        CAPITALIZATION,
        CORRECT,
      ]);
      const expectInEditor = async (mistakes: readonly Mistake[], correct: readonly string[]) => {
        await openContentEditor(page, project, file.sourcePath);
        await openQaPanel(page);
        for (const mistake of mistakes) {
          await expectEditorProblem(page, mistake.rowText ?? mistake.sourceText, mistake);
        }
        for (const rowText of correct) await expectEditorProblem(page, rowText, null);
      };

      // Capitalization is off by default.
      await expectInEditor(MISTAKES, [CAPITALIZATION.sourceText, CORRECT.sourceText]);
      const first = await runScan(page, project);
      expect(await readFindings(first.id)).toEqual(findingLines(MISTAKES));
      for (const { key, checkType } of MISTAKES) {
        // The pinned release also lists the only-spaces string as untranslated.
        if (checkType === "not_localized") continue;
        await filterFindings(page, "check", uiText(qaCheckMessages[checkType]));
        await expectListedFindings(page, [key]);
      }

      await changeQaSettings(page, project, "tabChecks", async (dialog) => {
        await chooseQaLevel(
          qaLevelField(dialog, uiText(qaCheckMessages.character_case_mismatch)),
          qaSettingsDialogMessages.levelWarning,
        );
      });
      await expectInEditor([CAPITALIZATION], []);
      const second = await runScan(page, project);
      expect(await readFindings(second.id)).toEqual(findingLines([...MISTAKES, CAPITALIZATION]));

      // The untranslated string is corrected in the editor. The others already have a translation
      // to replace.
      const corrected = [...MISTAKES, CAPITALIZATION];
      for (const { key, text, correctText } of corrected) {
        if (text !== undefined) await changeTranslation(file.keyIds[key]!, correctText);
      }
      await openContentEditor(page, project, file.sourcePath);
      await saveDraft(page, editorRow(page, MISSING.sourceText), MISSING.correctText);
      await vi.waitFor(async () => {
        const saved = await readTranslations(project.projectId);
        expect(
          Object.fromEntries(Object.entries(saved).map(([key, { text }]) => [key, text])),
        ).toEqual({
          ...Object.fromEntries(corrected.map(({ key, correctText }) => [key, correctText])),
          [CORRECT.key]: CORRECT.text,
        });
      }, SAVED);

      const last = await runScan(page, project);
      expect(await readFindings(last.id)).toEqual([]);
      expect(last.findingCount).toBe(0);
      await page
        .getByText(uiText(qaCleanScanMessages.title), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectInEditor(
        [],
        [...corrected, CORRECT].map((string) =>
          "rowText" in string && string.rowText ? string.rowText : string.sourceText,
        ),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.check.language
  it(
    "accept the ending punctuation of French, Japanese and Arabic, and still find a missing one",
    async () => {
      const saved = "Your changes are saved.";
      const question = "Do you want to continue?";
      const label = "Choose a language:";
      const unfinished = "Your profile is ready.";
      const { page, project, file } = await provisionProject(
        [
          { key: "saved", sourceText: saved, text: "Vos modifications sont enregistrées." },
          // French puts a narrow non-breaking space before "?" and a non-breaking one before ":".
          { key: "question", sourceText: question, text: "Voulez-vous continuer\u202f?" },
          { key: "label", sourceText: label, text: "Choisissez une langue\u00a0:" },
          { key: "unfinished", sourceText: unfinished, text: "Votre profil est prêt" },
        ],
        ["fr-FR", "ja-JP", "ar"],
      );
      const status = "needs_review" as const;
      await seedTranslations(project, "ja-JP", {
        saved: { text: "変更を保存しました。", status },
        question: { text: "続けますか？", status },
        label: { text: "言語を選択：", status },
        unfinished: { text: "プロフィールの準備ができました", status },
      });
      await seedTranslations(project, "ar", {
        saved: { text: "تم حفظ التغييرات.", status },
        question: { text: "هل تريد المتابعة؟", status },
        label: { text: "اختر لغة:", status },
        unfinished: { text: "ملفك جاهز", status },
      });

      const locales = ["fr-FR", "ja-JP", "ar"];
      for (const locale of locales) {
        await openContentEditor(page, project, file.sourcePath, undefined, locale);
        await openQaPanel(page);
        await expectEditorProblem(page, unfinished, PUNCTUATION);
        for (const correct of [saved, question, label]) {
          await expectEditorProblem(page, correct, null);
        }
      }

      const run = await runScan(page, project);
      expect(await readFindings(run.id)).toEqual(
        locales.map((locale) => findingLine("unfinished", PUNCTUATION, locale)).toSorted(),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // Not in a scan: the pinned release is older than this check.
  // @journey qa.check.tag-space
  it(
    "find a missing and an extra space beside a tag, and accept French punctuation",
    async () => {
      const problem = (difference: string): ExpectedCheck => ({
        checkType: "tag_spaces",
        severity: "warning",
        message: `The spaces around tags differ from the source: ${difference}.`,
      });
      const missing = "Open <b>Settings</b> now";
      const extra = "Read the <b>guide</b> first";
      const french = "Save <b>now</b>!";
      const { page, project, file } = await provisionProject([
        { key: "missing", sourceText: missing, text: "Ouvrez<b>Paramètres</b> maintenant" },
        { key: "extra", sourceText: extra, text: "Lisez d’abord le <b> guide</b>" },
        { key: "french", sourceText: french, text: "Enregistrez <b>maintenant</b>\u00a0!" },
      ]);

      await openContentEditor(page, project, file.sourcePath);
      await openQaPanel(page);
      // A row shows a tag as a chip, so its text has only the words.
      await expectEditorProblem(page, "Settings", problem("missing space before <b>"));
      await expectEditorProblem(page, "guide", problem("extra space after <b>"));
      await expectEditorProblem(page, "Save", null);

      await changeQaSettings(page, project, "tabChecks", async (dialog) => {
        await chooseQaLevel(
          qaLevelField(dialog, uiText(qaCheckMessages.tag_spaces)),
          qaSettingsDialogMessages.levelOff,
        );
      });
      await openContentEditor(page, project, file.sourcePath);
      await openQaPanel(page);
      await expectEditorProblem(page, "Settings", null);
    },
    TEST_TIMEOUT_MS,
  );

  // Not in a scan: the pinned release is older than this check.
  // @journey qa.check.stray
  it(
    "find what an AI model left in a translation, and accept a glossary term in another script",
    async () => {
      const stray = (message: string): ExpectedCheck => ({
        checkType: "stray_text",
        severity: "warning",
        message,
      });
      const { page, project, file } = await provisionProject([
        { key: "script", sourceText: "Open the shop", text: "Ouvrir la boutique 商店" },
        {
          key: "notes",
          sourceText: "There is no text in the source.",
          text: "La source ne contient rien : no source text.",
        },
        { key: "symbols", sourceText: "Confirm the order", text: "Confirmer la commande】" },
        { key: "term", sourceText: "Follow us on WeChat", text: "Suivez-nous sur 微信" },
        { key: "fine", sourceText: "Pay now", text: "Payer maintenant" },
      ]);
      const glossary = await seedGlossary(project.organizationId, {
        concepts: { WeChat: { "en-US": "WeChat", "fr-FR": "微信" } },
      });
      await attachGlossary(project, glossary.id);
      // A French dictionary has none of the stray words either, and this test is not about it.
      await changeQaSettings(page, project, "tabChecks", async (dialog) => {
        await chooseQaLevel(
          qaLevelField(dialog, uiText(qaCheckMessages.spelling)),
          qaSettingsDialogMessages.levelOff,
        );
      });

      await openContentEditor(page, project, file.sourcePath);
      await openQaPanel(page);
      await expectEditorProblem(
        page,
        "Open the shop",
        stray("Target has Han characters, which neither the target language nor the source uses."),
      );
      await expectEditorProblem(
        page,
        "There is no text",
        stray("Target has an AI model's notes or marks in it."),
      );
      await expectEditorProblem(
        page,
        "Confirm the order",
        stray(
          "Target has stray symbols: broken characters, repeated symbols or brackets out of place.",
        ),
      );
      await expectEditorProblem(page, "Follow us", null);
      await expectEditorProblem(page, "Pay now", null);

      await changeQaSettings(page, project, "tabChecks", async (dialog) => {
        await chooseQaLevel(
          qaLevelField(dialog, uiText(qaCheckMessages.stray_text)),
          qaSettingsDialogMessages.levelOff,
        );
      });
      await openContentEditor(page, project, file.sourcePath);
      await openQaPanel(page);
      await expectEditorProblem(page, "Open the shop", null);
    },
    TEST_TIMEOUT_MS,
  );

  // Not in a scan: the pinned release is older than the checks of game text.
  // @journey files.format.games
  it(
    "find the plural forms that a translation of Unity or Unreal text leaves out",
    async () => {
      const POLISH = "pl-PL";
      const status = "needs_review" as const;
      const unity = "{0:plural:{} gem|{} gems} in your bag";
      const unreal = "{Count} {Count}|plural(one=arrow,other=arrows)";
      const { page, project, file } = await provisionProject(
        [
          { key: "unity.wrong", sourceText: `First bag: ${unity}` },
          { key: "unity.correct", sourceText: `Second bag: ${unity}` },
          { key: "unreal.wrong", sourceText: `First quiver: ${unreal}` },
          { key: "unreal.correct", sourceText: `Second quiver: ${unreal}` },
        ],
        [POLISH],
      );
      await seedTranslations(project, POLISH, {
        "unity.wrong": {
          text: "Pierwsza torba: {0:plural:{} klejnot|{} klejnoty} w torbie",
          status,
        },
        "unity.correct": {
          text: "Druga torba: {0:plural:{} klejnot|{} klejnoty|{} klejnotów} w torbie",
          status,
        },
        "unreal.wrong": {
          text: "Pierwszy kołczan: {Count} {Count}|plural(one=strzała,other=strzały)",
          status,
        },
        // Spell check must not read the names of the forms: "few" and "many" are not in the source.
        "unreal.correct": {
          text: "Drugi kołczan: {Count} {Count}|plural(one=strzała,few=strzały,many=strzał,other=strzały)",
          status,
        },
      });
      const missingForms = (message: string): ExpectedCheck => ({
        checkType: "format",
        severity: "error",
        message,
      });

      await openContentEditor(page, project, file.sourcePath, undefined, POLISH);
      await openQaPanel(page);
      await expectEditorProblem(
        page,
        "First bag",
        missingForms(
          `Unity needs 3 plural forms for {0} in locale ${POLISH}, separated by |. The translation has 2.`,
        ),
      );
      await expectEditorProblem(page, "Second bag", null);
      await expectEditorProblem(
        page,
        "First quiver",
        missingForms(`Locale ${POLISH} needs plural cases "few", "many".`),
      );
      await expectEditorProblem(page, "Second quiver", null);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.check.same
  it(
    "warn about a brand name and a placeholder that equal their source",
    async () => {
      // The docs make no exception: any translation identical to its source is reported, and a
      // reviewer can ignore it as a brand or product term.
      const brand = "Atlas Horizon";
      const placeholders = "{first} {last}";
      const { page, project, file } = await provisionProject([
        { key: "brand", sourceText: brand, text: brand },
        { key: "placeholders", sourceText: placeholders, text: placeholders },
        CORRECT,
      ]);

      await openContentEditor(page, project, file.sourcePath);
      await openQaPanel(page);
      await expectEditorProblem(page, brand, SAME_AS_SOURCE);
      await expectEditorProblem(page, "first", SAME_AS_SOURCE);
      await expectEditorProblem(page, CORRECT.sourceText, null);

      const run = await runScan(page, project);
      expect(await readFindings(run.id)).toEqual([
        findingLine("brand", SAME_AS_SOURCE),
        findingLine("placeholders", SAME_AS_SOURCE),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.check.custom
  it(
    "find the text that a project's own check forbids, in the editor and in a scan",
    async () => {
      const forbidden = "Compare our cloud with others";
      const allowed = "Move your files to our cloud";
      const { page, project, file } = await provisionProject([
        { key: "compare", sourceText: forbidden, text: "Comparez notre cloud avec la concurrence" },
        { key: "move", sourceText: allowed, text: "Déplacez vos fichiers vers notre cloud" },
      ]);
      const custom: ExpectedCheck = {
        checkType: "custom_check",
        severity: "warning",
        message: "No competitor names: Say “others” instead.",
      };

      await changeQaSettings(page, project, "tabChecks", async (dialog) => {
        const button = (message: Parameters<typeof uiText>[0]) =>
          dialog.getByRole("button", { name: uiText(message), exact: true });
        const field = (message: Parameters<typeof uiText>[0]) =>
          dialog.getByRole("textbox", { name: uiText(message), exact: true });
        await button(qaCustomChecksMessages.add).click();
        await field(qaCustomChecksMessages.name).fill("No competitor names");
        await field(qaCustomChecksMessages.patternText).fill("concurrence");
        await field(qaCustomChecksMessages.message).fill("Say “others” instead.");
        await button(qaCustomChecksMessages.applyAdd).click();
      });

      await openContentEditor(page, project, file.sourcePath);
      await openQaPanel(page);
      await expectEditorProblem(page, forbidden, custom);
      await expectEditorProblem(page, allowed, null);
      const run = await runScan(page, project);
      expect(await readFindings(run.id)).toEqual([findingLine("compare", custom)]);

      await changeTranslation(file.keyIds.compare!, "Comparez notre cloud avec les autres");
      const last = await runScan(page, project);
      expect(await readFindings(last.id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.check.unedited
  it(
    "warn about a close memory match that nobody edited, once an admin turns the check on",
    async () => {
      const close = "Your invoice is ready to download";
      const translated = "Votre facture est prête à être téléchargée";
      const copied = "Your invoices are ready to download";
      const known = "The invoice is ready to download";
      const { page, project, file } = await provisionProject([
        { key: "invoices", sourceText: copied, text: translated },
        // The other memory entry says that this one is right.
        { key: "known", sourceText: known, text: translated },
      ]);
      const memory = await seedMemory(project.organizationId);
      await seedMemoryEntries(memory.id, { [close]: translated, [known]: translated });
      await attachMemory(project, memory.id);
      const unedited: ExpectedCheck = {
        checkType: "unedited_match",
        severity: "warning",
        message: uneditedMatchMessage({
          sourceText: close,
          matchPercent: memoryMatchScore(copied, close),
        }),
      };

      // Off by default.
      const first = await runScan(page, project);
      expect(await readFindings(first.id)).toEqual([]);

      await changeQaSettings(page, project, "tabChecks", async (dialog) => {
        await chooseQaLevel(
          qaLevelField(dialog, uiText(qaCheckMessages.unedited_match)),
          qaSettingsDialogMessages.levelWarning,
        );
      });
      await openContentEditor(page, project, file.sourcePath);
      await openQaPanel(page);
      await expectEditorProblem(page, copied, unedited);
      await expectEditorProblem(page, known, null);
      const second = await runScan(page, project);
      expect(await readFindings(second.id)).toEqual([findingLine("invoices", unedited)]);

      await changeTranslation(
        file.keyIds.invoices!,
        "Vos factures sont prêtes à être téléchargées",
      );
      const last = await runScan(page, project);
      expect(await readFindings(last.id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
