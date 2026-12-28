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
 * HL-1666: what a website gets when it asks which Hyperlab flags to show a visitor, with a key made
 * in the app. Each check calls the evaluation API as the site's own code would.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { saveFormMessages } from "@/components/ui/save-form.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { lifecycleActionsMessages } from "@/packages/hyperlab/editing-experiments/changing-status/lifecycle-actions.messages";
import { variantCardMessages } from "@/packages/hyperlab/editing-experiments/changing-variants/variant-card.messages";
import { experimentPageMessages } from "@/packages/hyperlab/editing-experiments/experiment-page.messages";
import { flagPageMessages } from "@/packages/hyperlab/editing-flags/flag-page.messages";
import { keyStatusBadgeMessages } from "@/packages/hyperlab/managing-keys/key-status-badge.messages";
import { keysSectionMessages } from "@/packages/hyperlab/managing-keys/keys-section.messages";
import { testVisitorDialogMessages } from "@/packages/hyperlab/testing-visitors/test-visitor-dialog.messages";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import { e2eUrl } from "../constants";
import { getE2ePage, openDialog, useE2eBrowser } from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { signInMember } from "../helpers/content-editor-fixture";
import {
  createHyperlabKey,
  evaluateAllFlags,
  evaluateFlag,
  flagOff,
  openHyperlabKeys,
  requestEvaluation,
  revokeHyperlabKey,
  type FlagAnswer,
} from "../helpers/hyperlab-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import {
  changeTranslation,
  createLiveDistribution,
  evenVariants,
  openHyperlab,
  provisionReleasesFixture,
  readLiveStrings,
  readPublicJson,
  seedExperiment,
  signInWithHyperlab,
} from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT = 150_000;
const FLAG = "checkout-cta";
const CONTROL_VALUE = "Buy now";
const TREATMENT_VALUE = "Order today";
/** Enough that a version with a third of the visitors is as good as certain to get one. */
const VISITOR_IDS = Array.from({ length: 40 }, (_, index) => `visitor-${index}`);
const DAY_MS = 24 * 60 * 60 * 1_000;
/** By design, public-api keeps one visitor's answer to "every flag" for a minute. */
const CACHED_ANSWER = { timeout: 75_000, interval: 3_000 };

/** Half of the visitors each, with one flag whose value says which version they got. */
function valueVariants(packs: { control?: string; treatment?: string } = {}) {
  return [
    {
      key: "control",
      isControl: true,
      rolloutPercentage: 5_000,
      distributionId: packs.control,
      flags: [{ newFlagKey: FLAG, payload: CONTROL_VALUE }],
    },
    {
      key: "treatment",
      rolloutPercentage: 5_000,
      distributionId: packs.treatment,
      flags: [{ newFlagKey: FLAG, payload: TREATMENT_VALUE }],
    },
  ];
}

async function createJapanAudience(authorization: string, organizationSlug: string) {
  const { status, body } = await orgRequest(
    authorization,
    organizationSlug,
    "POST",
    "/hyperlab/audiences",
    {
      name: "Visitors in Japan",
      criterion: { type: "attribute", name: "country", match: "exact", value: "JP" },
    },
  );
  expect(status, JSON.stringify(body)).toBe(201);
  return (body.audience as { id: string }).id;
}

/** Creates an always-on flag with this JSON value, and returns its id. */
async function seedConfigFlag(
  authorization: string,
  organizationSlug: string,
  key: string,
  value: unknown,
) {
  const created = await orgRequest(authorization, organizationSlug, "POST", "/hyperlab/flags", {
    key,
    kind: "config",
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const { id } = created.body.flag as { id: string };
  const saved = await orgRequest(
    authorization,
    organizationSlug,
    "PUT",
    `/hyperlab/flags/${id}/config`,
    { value },
  );
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  return id;
}

/** What the flag answers for each visitor. */
async function evaluateVisitors(apiKey: string, details: Record<string, unknown> = {}) {
  const answers = await Promise.all(
    VISITOR_IDS.map((targetingKey) => evaluateFlag(apiKey, FLAG, { targetingKey, ...details })),
  );
  return new Map(VISITOR_IDS.map((id, index) => [id, answers[index]!]));
}

/** The first visitor in this version. */
function visitorIn(answers: Map<string, FlagAnswer>, variant: string) {
  const found = [...answers].find(([, answer]) => answer.variant === variant);
  expect(found, `no visitor got ${variant}`).toBeDefined();
  return found![0];
}

async function openExperiment(page: Page, organizationSlug: string, experimentId: string) {
  await openHyperlab(
    page,
    organizationSlug,
    `experiments/${experimentId}`,
    "page-hyperlab-experiment-detail",
  );
}

/** Starts or ends the experiment that is open, and waits until the server has done it. */
async function changeExperiment(page: Page, action: "start" | "end") {
  const [button, title] =
    action === "start"
      ? [experimentWordsMessages.start, lifecycleActionsMessages.activateTitle]
      : [lifecycleActionsMessages.actionEnd, lifecycleActionsMessages.endTitle];
  const name = uiText(button);
  await page
    .getByTestId("page-hyperlab-experiment-detail")
    .getByRole("button", { name, exact: true })
    .click();
  const confirm = page.getByRole("alertdialog", { name: uiText(title) });
  await confirm.getByRole("button", { name, exact: true }).click();
  // It stays open when the server refuses.
  await confirm.waitFor({ state: "hidden", timeout: 30_000 });
}

describe("Hyperlab evaluation: keys", () => {
  useE2eBrowser();

  // @journey deliver.visitors.key
  it(
    "shows a new key once, and refuses no key, a wrong key and a key that was turned off",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const slug = identity.organizationSlug;
      await seedConfigFlag(authorization, slug, "banner", { text: "Hello" });
      const visitor = { targetingKey: "visitor-1" };

      const { name, secret } = await createHyperlabKey(page, slug);
      expect(secret).toMatch(/^hlk_/);
      await openHyperlabKeys(page, slug);
      const row = page.getByRole("row").filter({ hasText: name });
      await row.getByText(uiText(keyStatusBadgeMessages.statusActive), { exact: true }).waitFor();
      expect(await page.content()).not.toContain(secret);
      const listed = await orgRequest(authorization, slug, "GET", "/hyperlab/keys");
      expect(listed.status).toBe(200);
      expect(JSON.stringify(listed.body)).toContain(name);
      expect(JSON.stringify(listed.body)).not.toContain(secret);

      expect((await evaluateAllFlags(secret, visitor)).get("banner")?.value).toEqual({
        text: "Hello",
      });
      const expectRefused = async (apiKey: string | null) => {
        for (const flagKey of [undefined, "banner"]) {
          const response = await requestEvaluation(apiKey, visitor, flagKey);
          expect(response.status).toBe(401);
          expect(await response.text()).not.toContain("Hello");
        }
      };
      await expectRefused(null);
      await expectRefused(`${secret}x`);

      await revokeHyperlabKey(page, name);
      await row.getByText(uiText(keyStatusBadgeMessages.statusRevoked), { exact: true }).waitFor();
      // Also for the visitor whose answer the server still remembers.
      await expectRefused(secret);
    },
  );

  // @journey deliver.visitors.key
  it("never returns another workspace's flags", { timeout: TEST_TIMEOUT }, async () => {
    const page = getE2ePage();
    const seedWorkspace = async (value: string, onlyHere: string) => {
      const { identity, authorization } = await signInWithHyperlab(page);
      const slug = identity.organizationSlug;
      await seedConfigFlag(authorization, slug, "shared-name", value);
      await seedConfigFlag(authorization, slug, onlyHere, value);
      return createHyperlabKey(page, slug);
    };
    const first = await seedWorkspace("first", "only-first");
    await page.context().clearCookies();
    const second = await seedWorkspace("second", "only-second");

    // The same visitor ID on both sites.
    const visitor = { targetingKey: "visitor-1" };
    const values = async (apiKey: string) =>
      Object.fromEntries(
        [...(await evaluateAllFlags(apiKey, visitor))].map(([key, flag]) => [key, flag.value]),
      );
    expect(await values(first.secret)).toEqual({ "shared-name": "first", "only-first": "first" });
    expect(await values(second.secret)).toEqual({
      "shared-name": "second",
      "only-second": "second",
    });
    const missing = await requestEvaluation(first.secret, visitor, "only-second");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ errorCode: "FLAG_NOT_FOUND" });
  });

  // @journey deliver.visitors.key
  it("says that the visitor's ID is missing", { timeout: TEST_TIMEOUT }, async () => {
    const page = getE2ePage();
    const { identity, authorization } = await signInWithHyperlab(page);
    await seedConfigFlag(authorization, identity.organizationSlug, "banner", "Hello");
    const { secret } = await createHyperlabKey(page, identity.organizationSlug);

    for (const flagKey of [undefined, "banner"]) {
      const response = await requestEvaluation(secret, { country: "JP" }, flagKey);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        errorCode: "TARGETING_KEY_MISSING",
        errorDetails: expect.stringContaining("targetingKey"),
      });
    }
  });
});

describe("Hyperlab evaluation: experiments", () => {
  useE2eBrowser();

  // @journey deliver.visitors.market > deliver.visitors > deliver.visitors.try
  it(
    "keeps each visitor in Japan in one version, as Test visitor says, until the test ends",
    { timeout: 240_000 },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const slug = identity.organizationSlug;
      const { secret } = await createHyperlabKey(page, slug);
      const experimentId = await seedExperiment(authorization, slug, {
        name: "Japan checkout",
        audienceId: await createJapanAudience(authorization, slug),
        variants: valueVariants(),
      });
      await openExperiment(page, slug, experimentId);
      await changeExperiment(page, "start");

      const answers = await evaluateVisitors(secret, { country: "JP" });
      for (const answer of answers.values()) {
        expect(answer).toEqual({
          key: FLAG,
          reason: "TARGETING_MATCH",
          variant: expect.stringMatching(/^(control|treatment)$/),
          value: answer.variant === "control" ? CONTROL_VALUE : TREATMENT_VALUE,
        });
      }
      const controlVisitor = visitorIn(answers, "control");
      const treatmentVisitor = visitorIn(answers, "treatment");
      expect(await evaluateVisitors(secret, { country: "JP" })).toEqual(answers);
      const returning = { targetingKey: treatmentVisitor, country: "JP" };
      expect((await evaluateAllFlags(secret, returning)).get(FLAG)).toEqual(
        answers.get(treatmentVisitor),
      );
      for (const answer of (await evaluateVisitors(secret, { country: "FR" })).values()) {
        expect(answer).toEqual(flagOff(FLAG));
      }
      // A site that does not say where the visitor is.
      expect(await evaluateFlag(secret, FLAG, { targetingKey: treatmentVisitor })).toEqual(
        flagOff(FLAG),
      );

      const dialog = await openDialog(
        page,
        page.getByRole("button", {
          name: uiText(testVisitorDialogMessages.testVisitor),
          exact: true,
        }),
        uiText(testVisitorDialogMessages.testTitle),
      );
      const result = dialog.getByTestId("visitor-result");
      const testVisitor = async (visitorId: string, country: string) => {
        await dialog
          .getByRole("textbox", {
            name: uiText(testVisitorDialogMessages.visitorIdLabel),
            exact: true,
          })
          .fill(visitorId);
        await dialog
          .getByRole("textbox", {
            name: uiText(testVisitorDialogMessages.visitorDetailValue, { name: "country" }),
            exact: true,
          })
          .fill(country);
        await dialog
          .getByRole("button", { name: uiText(testVisitorDialogMessages.runTest), exact: true })
          .click();
      };
      for (const [visitorId, variant, value] of [
        [controlVisitor, "control", CONTROL_VALUE],
        [treatmentVisitor, "treatment", TREATMENT_VALUE],
      ] as const) {
        await testVisitor(visitorId, "JP");
        await result
          .getByText(uiText(testVisitorDialogMessages.resultMatched, { variant }), { exact: true })
          .waitFor();
        await result.getByText(`${FLAG}: ${JSON.stringify(value)}`, { exact: true }).waitFor();
      }
      await testVisitor(treatmentVisitor, "FR");
      await result
        .getByText(uiText(testVisitorDialogMessages.resultOutsideAudience), { exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });

      await changeExperiment(page, "end");
      for (const answer of (await evaluateVisitors(secret, { country: "JP" })).values()) {
        expect(answer).toEqual(flagOff(FLAG));
      }
      const newVisitor = { targetingKey: "after-the-end", country: "JP" };
      expect((await evaluateAllFlags(secret, newVisitor)).get(FLAG)).toEqual(flagOff(FLAG));
      await vi.waitFor(async () => {
        expect((await evaluateAllFlags(secret, returning)).get(FLAG)).toEqual(flagOff(FLAG));
      }, CACHED_ANSWER);
    },
  );

  // @journey deliver.visitors.copy
  it(
    "sends each version's visitors to its own translations",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const project = await provisionReleasesFixture(identity);
      const slug = project.organizationSlug;
      const control = await createLiveDistribution(page, project, { name: "Current copy" });
      await changeTranslation(project, "greeting", { text: "Salut" });
      const treatment = await createLiveDistribution(page, project, { name: "Friendlier copy" });
      await seedExperiment(authorization, slug, {
        name: "Friendlier greeting",
        variants: valueVariants({ control: control.id, treatment: treatment.id }),
        isActive: true,
      });
      const { secret } = await createHyperlabKey(page, slug);

      const answers = await evaluateVisitors(secret);
      for (const [variant, greeting] of [
        ["control", "Bonjour"],
        ["treatment", "Salut"],
      ] as const) {
        const visitorId = visitorIn(answers, variant);
        const flag = (await evaluateAllFlags(secret, { targetingKey: visitorId })).get(FLAG);
        expect(flag).toEqual(answers.get(visitorId));
        // No `baseUrl`: the files are on the Hyperlocalise CDN.
        expect(flag?.metadata).toEqual({
          ota: { hash: expect.any(String), branch: "main", format: "json" },
        });
        // Where the web app serves releases on this stack.
        const manifestUrl = e2eUrl(`/api/ota/${flag!.metadata!.ota!.hash}/manifest.json`);
        expect(await readPublicJson(manifestUrl)).toMatchObject({ languages: ["fr-FR"] });
        expect(await readLiveStrings(manifestUrl)).toHaveProperty("greeting", greeting);
      }
    },
  );

  // @journey deliver.visitors.schedule
  it(
    "gives visitors nothing from a draft or a scheduled experiment",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const slug = identity.organizationSlug;
      await seedExperiment(authorization, slug, {
        name: "Still a draft",
        variants: evenVariants("draft"),
      });
      await seedExperiment(authorization, slug, {
        name: "Starts tomorrow",
        variants: evenVariants("scheduled"),
        startAt: new Date(Date.now() + DAY_MS).toISOString(),
        isActive: true,
      });
      // The same visitors do get this one.
      await seedExperiment(authorization, slug, {
        name: "Running",
        variants: evenVariants("running"),
        isActive: true,
      });
      const { secret } = await createHyperlabKey(page, slug);

      for (const targetingKey of VISITOR_IDS) {
        const flags = await evaluateAllFlags(secret, { targetingKey });
        for (const key of ["draft", "draft-control", "scheduled", "scheduled-control"]) {
          expect(flags.get(key)).toEqual(flagOff(key));
        }
        // Each visitor is in one of its versions, and each version turns on its own flag.
        expect([flags.get("running")?.value, flags.get("running-control")?.value].sort()).toEqual([
          false,
          true,
        ]);
      }
    },
  );

  // @journey deliver.visitors.change
  it(
    "moves the visitors of a removed version to the control, and nobody else",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const slug = identity.organizationSlug;
      const shares = { control: 3_334, blue: 3_333, green: 3_333 };
      const experimentId = await seedExperiment(authorization, slug, {
        name: "Button color",
        variants: Object.entries(shares).map(([key, rolloutPercentage]) => ({
          key,
          isControl: key === "control",
          rolloutPercentage,
          flags: [{ newFlagKey: FLAG, payload: key }],
        })),
        isActive: true,
      });
      const { secret } = await createHyperlabKey(page, slug);
      const before = await evaluateVisitors(secret);
      for (const key of Object.keys(shares)) {
        visitorIn(before, key);
      }

      await openExperiment(page, slug, experimentId);
      const removed = page.getByRole("group", { name: "blue", exact: true });
      const remove = uiText(experimentWordsMessages.deleteVariant);
      await removed.getByRole("button", { name: remove, exact: true }).click();
      const confirm = page.getByRole("alertdialog", {
        name: uiText(variantCardMessages.deleteVariantConfirmTitle, { name: "blue" }),
      });
      await confirm.getByRole("button", { name: remove, exact: true }).click();
      // An open dialog hides the card behind it, so the card would look gone too early.
      await confirm.waitFor({ state: "hidden", timeout: 30_000 });
      await removed.waitFor({ state: "hidden", timeout: 30_000 });

      const after = await evaluateVisitors(secret);
      for (const [visitorId, { variant }] of before) {
        const expected = variant === "blue" ? "control" : variant;
        expect(after.get(visitorId), visitorId).toMatchObject({
          variant: expected,
          value: expected,
        });
      }
    },
  );
});

describe("Hyperlab evaluation: always-on flags", () => {
  useE2eBrowser();

  // @journey deliver.flag
  it(
    "returns a changed JSON value to every visitor within a minute",
    { timeout: 240_000 },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const slug = identity.organizationSlug;
      const oldValue = { freeShippingFrom: 50 };
      const newValue = { freeShippingFrom: 30, countries: ["JP", "FR"] };
      const flagId = await seedConfigFlag(authorization, slug, "shipping", oldValue);
      const { secret } = await createHyperlabKey(page, slug);
      const visitor = { targetingKey: "visitor-1" };
      expect(await evaluateFlag(secret, "shipping", visitor)).toEqual({
        key: "shipping",
        reason: "STATIC",
        value: oldValue,
      });
      // public-api now remembers the old value for this visitor.
      expect((await evaluateAllFlags(secret, visitor)).get("shipping")?.value).toEqual(oldValue);

      await openHyperlab(page, slug, `flags/${flagId}`, "page-hyperlab-flag-detail");
      const editor = page.getByRole("textbox", {
        name: uiText(flagPageMessages.jsonTitle),
        exact: true,
      });
      await vi.waitFor(async () => expect(JSON.parse(await editor.inputValue())).toEqual(oldValue));
      await editor.fill(JSON.stringify(newValue));
      await page
        .getByRole("button", { name: uiText(saveFormMessages.saveChanges), exact: true })
        .click();
      await waitForDone(page, doneMarkMessages.saved);

      expect((await evaluateFlag(secret, "shipping", visitor)).value).toEqual(newValue);
      const all = await evaluateAllFlags(secret, { targetingKey: "visitor-2" });
      expect(all.get("shipping")?.value).toEqual(newValue);
      await vi.waitFor(async () => {
        const returning = await evaluateAllFlags(secret, visitor);
        expect(returning.get("shipping")?.value).toEqual(newValue);
      }, CACHED_ANSWER);
    },
  );
});

describe("Hyperlab evaluation: who may change what visitors get", () => {
  useE2eBrowser();

  // @journey deliver.visitors.key
  it(
    "keeps a translator from creating a key or starting an experiment",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const slug = identity.organizationSlug;
      const { name, secret } = await createHyperlabKey(page, slug);
      const experimentId = await seedExperiment(authorization, slug, {
        name: "Not yet",
        variants: valueVariants(),
      });

      const { identity: translator } = await signInMember(page, identity, "translator");
      const translatorAuthorization = await openMembersPage(page, translator);
      await openHyperlabKeys(page, slug);
      const row = page.getByRole("row").filter({ hasText: name });
      await row.waitFor();
      expect(await row.getByRole("button").count()).toBe(0);
      expect(
        await page
          .getByRole("button", { name: uiText(keysSectionMessages.create), exact: true })
          .count(),
      ).toBe(0);
      await openExperiment(page, slug, experimentId);
      await page.getByText(uiText(experimentPageMessages.readOnlyNotice)).waitFor();
      expect(
        await page
          .getByRole("button", { name: uiText(experimentWordsMessages.start), exact: true })
          .count(),
      ).toBe(0);

      // Hiding a button is not a permission check.
      const newKey = await orgRequest(translatorAuthorization, slug, "POST", "/hyperlab/keys", {
        name: "Mine",
      });
      expect(newKey.status).toBe(403);
      const started = await orgRequest(
        translatorAuthorization,
        slug,
        "PUT",
        `/hyperlab/experiments/${experimentId}`,
        { status: "active" },
      );
      expect(started.status).toBe(403);

      const { body } = await orgRequest(authorization, slug, "GET", "/hyperlab/keys");
      expect((body.keys as { name: string }[]).map((key) => key.name)).toEqual([name]);
      expect(await evaluateFlag(secret, FLAG, { targetingKey: "visitor-1" })).toEqual(
        flagOff(FLAG),
      );
    },
  );
});
