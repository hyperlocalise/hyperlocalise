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
/**
 * HL-2104: language mapping for over-the-air releases. A rule sends an app that asks for one
 * language to the texts of another, from the next release on. Each rule is checked in the published
 * manifest and with the JavaScript SDK, which is what decides the language in an app.
 */
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import type { OtaManifestSnapshot } from "@/lib/database/schema/ota";

import {
  getE2ePage,
  loginAsAdmin,
  openDialog,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { seedTranslations, signInMember } from "../helpers/content-editor-fixture";
import { openMembersPage } from "../helpers/members";
import { startOtaApp } from "../helpers/ota-app";
import {
  createLiveDistribution,
  distributionRequest,
  distributionsUrl,
  evenVariants,
  openReleases,
  openReview,
  provisionReleasesFixture,
  publishDistribution,
  readPublicJson,
  RELEASE_TIMEOUT_MS,
  type ReleasesFixture,
  seedExperiment,
} from "../helpers/releases-fixture";
import { chooseProperty } from "../helpers/property-menu";
import { uiText } from "../helpers/ui-text";
import { getLocaleLabel } from "@/lib/i18n/locales";
import { distributionChangeDialogsMessages as impactMessages } from "@/packages/releases/changing-distributions/distribution-change-dialogs.messages";
import { distributionDeliveryMessages as messages } from "@/packages/releases/delivering-languages/distribution-delivery.messages";
import { releaseReviewDialogMessages as reviewMessages } from "@/packages/releases/reviewing-releases/release-review-dialog.messages";

const TEST_TIMEOUT = 150_000;
/** What an app asks for. Without a rule it gets `es-ES`, the usual region of the same language. */
const LATIN_AMERICA = "es-419";
const TEXTS = { "es-ES": "Hola", "es-MX": "Qué onda", "pt-BR": "Oi" } as const;
type Locale = keyof typeof TEXTS;
const LOCALES = Object.keys(TEXTS) as Locale[];

/** A live distribution with a different greeting in each language, and an app that reads it. */
async function startMappedApp(page: Page, options: { exportCodes?: Record<string, string> } = {}) {
  const owner = await loginAsAdmin(page);
  const project = await provisionReleasesFixture(owner, {
    targetLocales: LOCALES,
    strings: [{ key: "greeting", sourceText: "Hello" }],
  });
  for (const locale of LOCALES) {
    await seedTranslations(project, locale, {
      greeting: { text: TEXTS[locale], status: "approved" },
    });
  }
  if (options.exportCodes) {
    await db
      .update(schema.projects)
      .set({ localeCodeMapping: options.exportCodes })
      .where(eq(schema.projects.id, project.projectId));
  }
  const { id, manifestUrl } = await createLiveDistribution(page, project, {
    name: "Mapped",
    locales: LOCALES,
  });
  const [distribution] = await db
    .select({ hash: schema.otaDistributions.publicHash })
    .from(schema.otaDistributions)
    .where(eq(schema.otaDistributions.id, id));
  const app = startOtaApp(
    { manifestUrl, hash: distribution!.hash },
    { bundled: { "ja-JP": { greeting: "Bundled" } } },
  );
  return { owner, project, id, manifestUrl, app };
}

type OtaApp = ReturnType<typeof startOtaApp>;

async function expectAppGets(app: OtaApp, requested: string, locale: Locale) {
  await app.ota.refresh();
  expect(await app.ota.getMessages(requested), requested).toEqual({ greeting: TEXTS[locale] });
}

async function readMapping(manifestUrl: string) {
  return (await readPublicJson<OtaManifestSnapshot>(manifestUrl)).language_mapping;
}

function openMapping(page: Page, project: ReleasesFixture, id: string) {
  return openReleases(page, project, { distribution: id, view: "mapping" });
}

/** Its header also says "Saved" or "Removed" after a change. */
const mappingRow = (page: Page, alias: string) =>
  page
    .getByRole("region", { name: uiText(messages.openMapping), exact: true })
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${alias}`) }) });

/** Fills in the dialog of a new or saved rule and presses Save. Nothing says it was accepted. */
async function submitRule(page: Page, rule: { edits?: string; alias?: string; target?: Locale }) {
  const { edits, alias, target } = rule;
  const dialog = await openDialog(
    page,
    page.getByRole("button", {
      name: uiText(edits ? messages.editLabel : messages.addMapping, { alias: edits ?? "" }),
      exact: true,
    }),
    uiText(edits ? messages.editTitle : messages.addTitle),
  );
  if (alias) {
    await dialog.getByRole("textbox", { name: uiText(messages.aliasLabel) }).fill(alias);
  }
  if (target) {
    await chooseProperty(dialog, uiText(messages.targetLabel), target);
  }
  await dialog.getByRole("button", { name: uiText(messages.save), exact: true }).click();
  return dialog;
}

async function saveRule(page: Page, rule: Parameters<typeof submitRule>[1]) {
  const dialog = await submitRule(page, rule);
  await dialog.waitFor({ state: "hidden", timeout: RELEASE_TIMEOUT_MS });
}

type Answer = { locale: Locale | null; step: keyof typeof STEPS };
const STEPS = {
  mapping: messages.stepMapping,
  project: messages.stepProject,
  language: messages.stepLanguage,
  bundled: messages.stepBundled,
} as const;

/** Tests a locale on the open mapping page and checks what it says for now and after a release. */
async function expectTester(page: Page, requested: string, now: Answer, next: Answer) {
  const tester = page.getByRole("region", { name: uiText(messages.testTitle) });
  await tester.getByLabel(uiText(messages.testLabel)).fill(requested);
  await tester.getByRole("button", { name: uiText(messages.testButton) }).click();
  const results = tester.getByRole("definition");
  await vi.waitFor(
    async () => {
      const [asked, live, after] = await results.allTextContents();
      expect(asked).toBe(requested);
      for (const [shown, { locale, step }] of [
        [live, now],
        [after, next],
      ] as const) {
        expect(shown).toContain(locale ?? uiText(messages.resultBundled));
        expect(shown).toContain(uiText(STEPS[step]));
      }
    },
    { timeout: RELEASE_TIMEOUT_MS, interval: 250 },
  );
}

describe("Over-the-air language mapping", () => {
  useE2eBrowser();

  // @journey deliver.app.mapping
  it(
    "sends apps to another language from the next release on, also after a change and a removal",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { project, id, manifestUrl, app } = await startMappedApp(page);
      const closest: Answer = { locale: "es-ES", step: "language" };
      const mexican: Answer = { locale: "es-MX", step: "mapping" };
      const brazilian: Answer = { locale: "pt-BR", step: "mapping" };
      await expectAppGets(app, LATIN_AMERICA, "es-ES");

      await openMapping(page, project, id);
      await saveRule(page, { alias: LATIN_AMERICA, target: "es-MX" });
      const rule = mappingRow(page, LATIN_AMERICA);
      await rule.getByText(uiText(messages.nextRelease), { exact: true }).waitFor();
      await expectTester(page, LATIN_AMERICA, closest, mexican);
      expect(await readMapping(manifestUrl)).toEqual({});
      await expectAppGets(app, LATIN_AMERICA, "es-ES");

      await publishDistribution(page, project, id);
      // Apps write a code either way, and the SDK looks it up as written.
      expect(await readMapping(manifestUrl)).toEqual({ [LATIN_AMERICA]: "es-MX", es_419: "es-MX" });
      await expectAppGets(app, LATIN_AMERICA, "es-MX");
      await expectAppGets(app, "es_419", "es-MX");
      await expectAppGets(app, "es-AR", "es-ES");

      await openMapping(page, project, id);
      await rule.getByText(uiText(messages.statusLive), { exact: true }).waitFor();
      await saveRule(page, { edits: LATIN_AMERICA, target: "pt-BR" });
      await rule.getByText(uiText(messages.nextRelease), { exact: true }).waitFor();
      await expectTester(page, LATIN_AMERICA, mexican, brazilian);
      await expectAppGets(app, LATIN_AMERICA, "es-MX");
      await publishDistribution(page, project, id);
      expect(await readMapping(manifestUrl)).toEqual({ [LATIN_AMERICA]: "pt-BR", es_419: "pt-BR" });
      await expectAppGets(app, LATIN_AMERICA, "pt-BR");

      await openMapping(page, project, id);
      const button = (label: typeof messages.removeLabel | typeof messages.undoRemoveLabel) =>
        page.getByRole("button", { name: uiText(label, { alias: LATIN_AMERICA }), exact: true });
      // Undo gives the live rule back, so nothing waits for a release.
      await button(messages.removeLabel).click();
      await button(messages.undoRemoveLabel).click();
      await rule.getByText(uiText(messages.statusLive), { exact: true }).waitFor();
      await button(messages.removeLabel).click();
      await button(messages.undoRemoveLabel).waitFor();
      await rule.getByText(uiText(messages.statusRemoved)).waitFor();
      await expectTester(page, LATIN_AMERICA, brazilian, closest);
      await expectAppGets(app, LATIN_AMERICA, "pt-BR");
      await publishDistribution(page, project, id);
      expect(await readMapping(manifestUrl)).toEqual({});
      await expectAppGets(app, LATIN_AMERICA, "es-ES");
    },
  );

  // @journey deliver.app.mapping > deliver.app.language
  it(
    "follows a rule before an export code, and an export code before the closest language",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { project, id, manifestUrl, app } = await startMappedApp(page, {
        exportCodes: { "es-MX": LATIN_AMERICA },
      });
      const exported: Answer = { locale: "es-MX", step: "project" };
      expect(await readMapping(manifestUrl)).toEqual({ [LATIN_AMERICA]: "es-MX" });
      await expectAppGets(app, LATIN_AMERICA, "es-MX");
      await openMapping(page, project, id);
      const rule = mappingRow(page, LATIN_AMERICA);
      await rule.getByText(uiText(messages.statusProject)).waitFor();
      await expectTester(page, LATIN_AMERICA, exported, exported);

      await saveRule(page, { alias: LATIN_AMERICA, target: "pt-BR" });
      await rule
        .getByText(uiText(messages.overrides, { code: LATIN_AMERICA, locale: "es-MX" }))
        .waitFor();
      await publishDistribution(page, project, id);
      expect(await readMapping(manifestUrl)).toEqual({ [LATIN_AMERICA]: "pt-BR", es_419: "pt-BR" });
      await expectAppGets(app, LATIN_AMERICA, "pt-BR");

      // The rule stays in the manifest, and apps skip it while its language is off.
      await distributionRequest(page, project, "PATCH", `/${id}/locales/pt-BR`, { enabled: false });
      expect(await readMapping(manifestUrl)).toMatchObject({ [LATIN_AMERICA]: "pt-BR" });
      await expectAppGets(app, LATIN_AMERICA, "es-ES");
      await openMapping(page, project, id);
      await rule.getByText(uiText(messages.targetOff), { exact: true }).waitFor();
      const closest: Answer = { locale: "es-ES", step: "language" };
      await expectTester(page, LATIN_AMERICA, closest, closest);

      const bundled: Answer = { locale: null, step: "bundled" };
      await expectTester(page, "ja-JP", bundled, bundled);
      expect(await app.ota.getMessages("ja-JP")).toEqual({ greeting: "Bundled" });
    },
  );

  // @journey deliver.app.mapping > deliver.release
  it(
    "refuses a second spelling of a rule, and a release while a rule has no language",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { project, id, manifestUrl, app } = await startMappedApp(page);
      await openMapping(page, project, id);
      await saveRule(page, { alias: LATIN_AMERICA, target: "es-MX" });
      const dialog = await submitRule(page, { alias: "ES_419", target: "pt-BR" });
      await dialog
        .getByText(uiText(messages.aliasDuplicate, { alias: "ES_419", existing: LATIN_AMERICA }))
        .waitFor();
      await dialog.getByRole("button", { name: uiText(messages.cancel) }).click();
      await page
        .getByRole("button", { name: uiText(formDialogMessages.discard), exact: true })
        .click();
      const response = await page.request.post(
        distributionsUrl(project, `/${id}/language-mapping`),
        {
          data: { alias: "Es_419", target: "pt-BR" },
        },
      );
      expect(response.status()).toBe(409);
      expect(await response.json()).toMatchObject({ error: "duplicate_alias" });
      await publishDistribution(page, project, id);

      await distributionRequest(page, project, "PATCH", `/${id}`, { locales: ["es-ES", "pt-BR"] });
      await openReleases(page, project, { distribution: id });
      const review = await openReview(page, "Mapped");
      await review.getByText(uiText(reviewMessages.blockedMappingTarget)).waitFor();
      expect(
        await review
          .getByRole("button", { name: uiText(reviewMessages.publish, { count: 2 }) })
          .isDisabled(),
      ).toBe(true);
      const blocked = await page.request.post(distributionsUrl(project, `/${id}/release`), {
        data: {},
      });
      expect(blocked.status()).toBe(409);
      expect(await blocked.json()).toMatchObject({ error: "mapping_target_removed" });
      await expectAppGets(app, LATIN_AMERICA, "es-MX");

      await openMapping(page, project, id);
      const rule = mappingRow(page, LATIN_AMERICA);
      await rule.getByText(uiText(messages.statusUnmatched)).waitFor();
      await saveRule(page, { edits: LATIN_AMERICA, target: "pt-BR" });
      await publishDistribution(page, project, id);
      expect(await readPublicJson(manifestUrl)).toMatchObject({
        languages: ["es-ES", "pt-BR"],
        language_mapping: { [LATIN_AMERICA]: "pt-BR", es_419: "pt-BR" },
      });
      await expectAppGets(app, LATIN_AMERICA, "pt-BR");
    },
  );

  // @journey deliver.app.mapping
  it(
    "shows the rules to a translator, who cannot change them",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { owner, project, id } = await startMappedApp(page);
      const rulesPath = `/${id}/language-mapping`;
      await distributionRequest(page, project, "POST", rulesPath, {
        alias: LATIN_AMERICA,
        target: "es-MX",
      });

      await signInMember(page, owner, "translator");
      await openMapping(page, project, id);
      await mappingRow(page, LATIN_AMERICA).waitFor();
      await waitForSettledPage(page);
      for (const name of [
        uiText(messages.addMapping),
        uiText(messages.editLabel, { alias: LATIN_AMERICA }),
        uiText(messages.removeLabel, { alias: LATIN_AMERICA }),
      ]) {
        expect(await page.getByRole("button", { name }).count(), name).toBe(0);
      }
      const change = { alias: LATIN_AMERICA, target: "pt-BR", replaces: LATIN_AMERICA };
      const refused = [
        await page.request.post(distributionsUrl(project, rulesPath), { data: change }),
        await page.request.delete(distributionsUrl(project, `${rulesPath}/${LATIN_AMERICA}`)),
      ];
      expect(refused.map((response) => response.status())).toEqual([403, 403]);
      const [saved] = await db
        .select({ rules: schema.otaDistributions.languageMapping })
        .from(schema.otaDistributions)
        .where(eq(schema.otaDistributions.id, id));
      expect(saved!.rules).toEqual({ [LATIN_AMERICA]: "es-MX" });
    },
  );

  // @journey deliver.app > deliver.app.language > deliver.app.language.affected
  it(
    "says which apps and experiments a language is turned off for, before anything changes",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { owner, project, id, app } = await startMappedApp(page);
      await distributionRequest(page, project, "POST", `/${id}/language-mapping`, {
        alias: LATIN_AMERICA,
        target: "es-ES",
      });
      await publishDistribution(page, project, id);
      const experiment = "Warmer greeting";
      await seedExperiment(await openMembersPage(page, owner), project.organizationSlug, {
        name: experiment,
        variants: evenVariants("warmer", { treatment: id }),
        isActive: true,
      });

      await openReleases(page, project, { distribution: id, view: "delivery" });
      /** Presses a language's switch, and reads what the dialog says before anyone confirms. */
      const askToTurnOff = async (locale: Locale) => {
        const language = getLocaleLabel(locale);
        const available = page.getByRole("switch", {
          name: uiText(messages.switchLabel, { language }),
          exact: true,
        });
        const dialog = await openDialog(
          page,
          available,
          uiText(messages.disableTitle, { language }),
        );
        await dialog.getByText(uiText(messages.affectedRequests), { exact: true }).waitFor();
        const experiments = dialog.getByRole("region", {
          name: uiText(impactMessages.experimentsHeading),
          exact: true,
        });
        await experiments.getByText(experiment, { exact: true }).waitFor();
        const press = (label: typeof messages.cancel | typeof messages.disableConfirm) =>
          dialog.getByRole("button", { name: uiText(label, { language }), exact: true }).click();
        return { available, dialog, press };
      };
      const requests = async (dialog: Locator, expected: Record<string, Locale | null>) => {
        const shown = await dialog.getByRole("listitem").allTextContents();
        for (const [requested, locale] of Object.entries(expected)) {
          // A flag stands before each language, and the name of the one that apps will get after it.
          const matching = locale
            ? shown.filter((text) => text.includes(` ${requested} `) && text.includes(locale))
            : shown.filter((text) =>
                text.endsWith(` ${uiText(messages.requestBundled, { requested })}`),
              );
          expect(matching, `${requested} in ${shown.join(", ")}`).toHaveLength(1);
        }
      };

      // Only apps in Brazil read Portuguese, and no other language comes close.
      const brazilian = await askToTurnOff("pt-BR");
      await requests(brazilian.dialog, { "pt-BR": null, pt: null });
      await brazilian.press(messages.cancel);
      await brazilian.dialog.waitFor({ state: "hidden" });
      expect(await brazilian.available.isChecked()).toBe(true);
      await expectAppGets(app, "pt-BR", "pt-BR");

      // Everyone who gets Spanish of Spain will get the Mexican texts, by rule or by language.
      const affected = { "es-ES": "es-MX", es: "es-MX", [LATIN_AMERICA]: "es-MX" } as const;
      const spanish = await askToTurnOff("es-ES");
      await requests(spanish.dialog, affected);
      for (const requested of Object.keys(affected)) {
        await expectAppGets(app, requested, "es-ES");
      }
      await spanish.press(messages.disableConfirm);
      await spanish.dialog.waitFor({ state: "hidden" });
      await expect.poll(() => spanish.available.isChecked()).toBe(false);
      for (const [requested, locale] of Object.entries(affected)) {
        await expectAppGets(app, requested, locale);
      }
      await expectAppGets(app, "pt-BR", "pt-BR");
    },
  );
});
