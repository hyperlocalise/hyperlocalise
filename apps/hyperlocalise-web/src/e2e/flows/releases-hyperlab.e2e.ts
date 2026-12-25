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
 * HL-1495 and HL-1534: how a project's Releases page and the workspace's experiments, audiences and
 * flags affect each other, for people who may change them, who may only read them, and who do not
 * have Hyperlab.
 */
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";
import { experimentIssuesMessages } from "@/packages/hyperlab/running-experiments/experiment-issues.messages";
import { packSelectMessages } from "@/packages/hyperlab/running-experiments/pack-select.messages";
import { criterionBuilderMessages } from "@/packages/hyperlab/building-audiences/criterion-builder.messages";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { distributionChangeDialogsMessages as changeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-change-dialogs.messages";
import { distributionDetailMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-detail.messages";
import { distributionSettingsDialogMessages as settingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/distribution-settings-dialog.messages";
import { releaseDistributionsTabMessages as tabMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/release-distributions-tab.messages";
import { releaseReviewDialogMessages as reviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/release-review-dialog.messages";
import { releasesOverviewMessages as overviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/releases/_components/releases-overview.messages";
import { experimentsPageMessages } from "@/packages/hyperlab/browsing-experiments/experiments-page.messages";
import { audiencePageMessages } from "@/packages/hyperlab/building-audiences/audience-page.messages";
import { audienceReviewDialogMessages } from "@/packages/hyperlab/building-audiences/reviewing-changes/audience-review-dialog.messages";
import { variantDraftCardMessages } from "@/packages/hyperlab/creating-experiments/choosing-content/variant-draft-card.messages";
import { createExperimentPageMessages } from "@/packages/hyperlab/creating-experiments/create-experiment-page.messages";
import { variantCardMessages } from "@/packages/hyperlab/editing-experiments/changing-variants/variant-card.messages";
import { experimentPageMessages } from "@/packages/hyperlab/editing-experiments/experiment-page.messages";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import {
  getE2ePage,
  loginAsAdmin,
  openDialog,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { signInMember } from "../helpers/content-editor-fixture";
import { expectAsksBeforeLeaving } from "../helpers/leave-guard";
import { orgRequest } from "../helpers/members";
import {
  changeTranslation,
  createLiveDistribution,
  evenVariants,
  openHyperlab,
  openReleases,
  openReview,
  provisionReleasesFixture,
  publicStatus,
  RELEASE_TIMEOUT_MS,
  seedExperiment,
  signInWithHyperlab,
} from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT = 150_000;
const JAPAN = { type: "attribute", name: "country", match: "exact", value: "JP" };

const experimentLink = (page: Page, name: string) =>
  page.getByTestId("page-project-releases").getByRole("link", { name, exact: true });

const experimentRow = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });

async function showWorkspaceExperiments(page: Page) {
  await page.getByRole("combobox", { name: uiText(overviewMessages.experimentScopeLabel) }).click();
  await page
    .getByRole("option", { name: uiText(overviewMessages.experimentScopeWorkspace) })
    .click();
}

describe("Releases: experiments", () => {
  useE2eBrowser();

  // @journey deliver.experiment.flag
  it(
    "saves a flag-only draft, which belongs to the workspace and to no project",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity } = await signInWithHyperlab(page);
      const project = await provisionReleasesFixture(identity);

      await openReleases(page, project, { tab: "experiments" });
      await page.getByText(uiText(overviewMessages.experimentsEmptyTitle)).waitFor();
      await page.getByRole("link", { name: uiText(overviewMessages.createInHyperlab) }).click();
      await page.waitForURL((url) => url.pathname.endsWith("/hyperlab/experiments"));
      await page
        .getByRole("link", { name: uiText(experimentsPageMessages.createExperiment) })
        .first()
        .click();
      await page.waitForURL((url) => url.pathname.endsWith("/hyperlab/experiments/new"));
      await waitForSettledPage(page);
      await page
        .getByRole("textbox", {
          name: uiText(experimentWordsMessages.experimentNameLabel),
          exact: true,
        })
        .fill("New button");
      const version = page.getByRole("group").filter({
        has: page.getByRole("button", { name: uiText(variantDraftCardMessages.useNewFlag) }),
      });
      await version
        .first()
        .getByRole("button", { name: uiText(variantDraftCardMessages.useNewFlag) })
        .click();
      await version
        .first()
        .getByRole("textbox", { name: uiText(experimentWordsMessages.flagKeyLabel) })
        .fill("new-button");
      await page
        .getByRole("button", { name: uiText(createExperimentPageMessages.saveDraft) })
        .click();
      await page.waitForURL((url) => /\/hyperlab\/experiments\/[0-9a-f-]{36}$/.test(url.pathname), {
        timeout: RELEASE_TIMEOUT_MS,
      });
      await page.getByRole("heading", { name: "New button" }).waitFor();

      await openReleases(page, project, { tab: "experiments" });
      await page.getByText(uiText(overviewMessages.projectExperimentsEmptyTitle)).waitFor();
      await page
        .getByRole("button", { name: uiText(overviewMessages.showWorkspaceExperiments) })
        .click();
      const row = experimentRow(page, "New button");
      await row.waitFor();
      expect(await row.getByText(uiText(overviewMessages.usesThisProject)).count()).toBe(0);
    },
  );

  // @journey deliver.experiment.leave
  it(
    "asks before a new experiment is left without saving it",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const slug = identity.organizationSlug;
      await openHyperlab(page, slug, "experiments/new", "page-hyperlab-experiment-new");
      const name = page.getByRole("textbox", {
        name: uiText(experimentWordsMessages.experimentNameLabel),
        exact: true,
      });
      await name.fill("Half finished");
      await expectAsksBeforeLeaving(
        page,
        page
          .getByRole("link", {
            name: uiText(experimentPageMessages.experimentsTitle),
            exact: true,
            disabled: false,
          })
          .first(),
        async () => expect(await name.inputValue()).toBe("Half finished"),
      );
      await page.getByTestId("page-hyperlab-experiments").waitFor();
      const saved = await orgRequest(authorization, slug, "GET", "/hyperlab/experiments");
      expect(saved).toMatchObject({ status: 200, body: { experiments: [] } });
    },
  );

  // @journey deliver.experiment.projects
  it(
    "lists an experiment in every project whose distributions it uses",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const first = await provisionReleasesFixture(identity, { namePrefix: "First" });
      const second = await provisionReleasesFixture(identity, { namePrefix: "Second" });
      const firstPack = await createLiveDistribution(page, first, { name: "First pack" });
      const secondPack = await createLiveDistribution(page, second, { name: "Second pack" });
      const slug = first.organizationSlug;
      await seedExperiment(authorization, slug, {
        name: "First only",
        variants: evenVariants("first-only", { treatment: firstPack.id }),
      });
      await seedExperiment(authorization, slug, {
        name: "Both projects",
        variants: evenVariants("both", { control: firstPack.id, treatment: secondPack.id }),
      });
      await seedExperiment(authorization, slug, {
        name: "Flags only",
        variants: evenVariants("flags-only"),
      });
      const spans = uiText(overviewMessages.experimentSpansProjects, { count: 2 });
      const badge = uiText(overviewMessages.usesThisProject);

      await openReleases(page, first, { tab: "experiments" });
      await experimentLink(page, "First only").waitFor();
      await experimentRow(page, "Both projects").getByText(spans).waitFor();
      expect(await experimentRow(page, "First only").getByText(spans).count()).toBe(0);
      expect(await experimentLink(page, "Flags only").count()).toBe(0);

      await openReleases(page, second, { tab: "experiments" });
      await experimentRow(page, "Both projects").getByText(spans).waitFor();
      expect(await experimentLink(page, "First only").count()).toBe(0);

      await showWorkspaceExperiments(page);
      await experimentLink(page, "Flags only").waitFor();
      await experimentRow(page, "Both projects").getByText(badge).waitFor();
      expect(await experimentRow(page, "First only").getByText(badge).count()).toBe(0);
    },
  );

  // @journey deliver.experiment.release
  it(
    "names the running experiment a release changes, and the experiment gets that release",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const project = await provisionReleasesFixture(identity);
      const pack = await createLiveDistribution(page, project, { name: "Checkout" });
      const experimentId = await seedExperiment(authorization, project.organizationSlug, {
        name: "Friendlier checkout",
        variants: evenVariants("friendlier-checkout", { treatment: pack.id }),
        isActive: true,
      });

      await changeTranslation(project, "greeting", { text: "Salut" });
      await openReleases(page, project, { distribution: pack.id });
      const review = await openReview(page, "Checkout");
      await review.getByText(uiText(reviewMessages.experimentsTitle)).waitFor();
      await review
        .getByText(
          uiText(reviewMessages.experimentVariant, {
            experiment: "Friendlier checkout",
            variant: "treatment",
          }),
        )
        .waitFor();
      await review
        .getByRole("button", { name: uiText(reviewMessages.publish, { count: 2 }) })
        .click();
      await page
        .getByTestId("release-receipt")
        .getByText(uiText(reviewMessages.publishedTitle, { sequence: 2 }))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });

      await openHyperlab(
        page,
        project.organizationSlug,
        `experiments/${experimentId}`,
        "page-hyperlab-experiment-detail",
      );
      await page
        .getByRole("group", { name: "treatment", exact: true })
        .getByText(uiText(variantCardMessages.packRelease, { sequence: 2, locales: "fr-FR" }))
        .waitFor();
    },
  );

  // @journey deliver.experiment.release
  it(
    "shows a revoked distribution on the experiment that uses it, until it is removed",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const project = await provisionReleasesFixture(identity);
      const pack = await createLiveDistribution(page, project, { name: "Retired" });
      const experimentId = await seedExperiment(authorization, project.organizationSlug, {
        name: "Old copy",
        variants: evenVariants("old-copy", { treatment: pack.id }),
      });

      await openReleases(page, project, { distribution: pack.id });
      const revoke = await openDialog(
        page,
        page.getByRole("button", { name: uiText(tabMessages.revoke), exact: true }),
        uiText(changeMessages.revokeTitle, { name: "Retired" }),
      );
      await revoke.getByRole("link", { name: "Old copy" }).waitFor();
      await revoke.getByRole("button", { name: uiText(changeMessages.revokeConfirm) }).click();
      await page
        .getByRole("alertdialog", { name: uiText(changeMessages.revokedTitle) })
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      expect(await publicStatus(pack.manifestUrl)).toBe(404);

      await openHyperlab(
        page,
        project.organizationSlug,
        `experiments/${experimentId}`,
        "page-hyperlab-experiment-detail",
      );
      const treatment = page.getByRole("group", { name: "treatment", exact: true });
      const revoked = treatment.getByText(uiText(variantCardMessages.packRevoked), { exact: true });
      const issue = page.getByText(
        uiText(experimentIssuesMessages.issuePackRevoked, {
          distribution: "Retired",
          variant: "treatment",
        }),
      );
      await revoked.waitFor();
      await issue.waitFor();
      await treatment
        .getByRole("combobox", { name: uiText(packSelectMessages.variantOtaTitle) })
        .click();
      await page
        .getByRole("option", { name: uiText(packSelectMessages.variantOtaNone), exact: true })
        .click();
      await revoked.waitFor({ state: "hidden" });
      await issue.waitFor({ state: "hidden" });

      // Without the distribution, the experiment belongs to no project.
      await openReleases(page, project, { tab: "experiments" });
      await page.getByText(uiText(overviewMessages.projectExperimentsEmptyTitle)).waitFor();
    },
  );
});

describe("Releases: shared audiences", () => {
  useE2eBrowser();

  // @journey deliver.experiment.audience
  it(
    "names the running experiment before a shared audience changes",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const project = await provisionReleasesFixture(identity);
      const slug = project.organizationSlug;
      const created = await orgRequest(authorization, slug, "POST", "/hyperlab/audiences", {
        name: "Japan",
        criterion: JAPAN,
      });
      const audienceId = (created.body.audience as { id: string }).id;
      await seedExperiment(authorization, slug, {
        name: "Japan headline",
        audienceId,
        variants: evenVariants("japan-headline"),
        isActive: true,
      });
      const readCountry = async () => {
        const { body } = await orgRequest(
          authorization,
          slug,
          "GET",
          `/hyperlab/audiences/${audienceId}`,
        );
        return (body.audience as { criterion: { value: string } }).criterion.value;
      };

      await openReleases(page, project, { tab: "audiences" });
      await page.getByRole("link", { name: "Japan", exact: true }).click();
      await page.waitForURL((url) => url.pathname.endsWith(`/releases/audiences/${audienceId}`));
      await page.getByText(uiText(audiencePageMessages.impactRunning, { count: 1 })).waitFor();
      await page
        .getByRole("textbox", {
          name: uiText(criterionBuilderMessages.ruleValueLabel),
          exact: true,
        })
        .first()
        .fill("FR");
      await page.getByRole("button", { name: uiText(audiencePageMessages.reviewChanges) }).click();
      const confirm = page.getByRole("alertdialog", {
        name: uiText(audienceReviewDialogMessages.confirmTitle, { name: "Japan" }),
      });
      await confirm.getByText(uiText(audienceReviewDialogMessages.confirmRunning)).waitFor();
      await confirm.getByRole("link", { name: "Japan headline" }).waitFor();
      expect(await readCountry()).toBe("JP");

      await confirm
        .getByRole("button", { name: uiText(audienceReviewDialogMessages.confirmButton) })
        .click();
      await waitForDone(page, doneMarkMessages.saved);
      expect(await readCountry()).toBe("FR");
    },
  );
});

describe("Releases: who may do what", () => {
  useE2eBrowser();

  // @journey deliver.experiment.roles
  it(
    "lets a translator read everything and change nothing",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity, authorization } = await signInWithHyperlab(page);
      const project = await provisionReleasesFixture(identity);
      const slug = project.organizationSlug;
      const pack = await createLiveDistribution(page, project, { name: "Read me" });
      const experimentId = await seedExperiment(authorization, slug, {
        name: "Read me too",
        variants: evenVariants("read-me", { treatment: pack.id }),
      });
      await changeTranslation(project, "greeting", { text: "Salut" });
      await signInMember(page, identity, "translator");

      await openReleases(page, project);
      const row = page.getByRole("row").filter({ hasText: "Read me" });
      await row.waitFor();
      expect(await page.getByRole("button", { name: uiText(tabMessages.addButton) }).count()).toBe(
        0,
      );
      const settings = await openDialog(
        page,
        row.getByRole("button", {
          name: uiText(settingsMessages.openSettingsLabel, { name: "Read me" }),
        }),
        uiText(settingsMessages.title),
      );
      await settings.getByText(uiText(settingsMessages.readOnlyDescription)).waitFor();
      expect(
        await settings.getByRole("textbox", { name: uiText(tabMessages.nameLabel) }).isDisabled(),
      ).toBe(true);
      await settings
        .getByRole("button", { name: uiText(settingsMessages.close), exact: true })
        .last()
        .click();

      await row.getByRole("button", { name: uiText(reviewMessages.openReviewReadOnly) }).click();
      const review = page.getByRole("dialog", {
        name: uiText(reviewMessages.title, { name: "Read me" }),
      });
      await review.getByText("Salut", { exact: true }).waitFor({ timeout: RELEASE_TIMEOUT_MS });
      expect(
        await review
          .getByRole("button", { name: uiText(reviewMessages.publish, { count: 2 }) })
          .count(),
      ).toBe(0);

      await openReleases(page, project, { distribution: pack.id });
      await page.getByTestId("distribution-detail").waitFor();
      for (const label of [detailMessages.move, tabMessages.rotate, tabMessages.revoke]) {
        expect(await page.getByRole("button", { name: uiText(label), exact: true }).count()).toBe(
          0,
        );
      }

      await openReleases(page, project, { tab: "experiments" });
      await experimentLink(page, "Read me too").click();
      await page.waitForURL((url) =>
        url.pathname.endsWith(`/hyperlab/experiments/${experimentId}`),
      );
      await page.getByText(uiText(experimentPageMessages.readOnlyNotice)).waitFor();
      expect(
        await page.getByRole("button", { name: uiText(experimentWordsMessages.start) }).count(),
      ).toBe(0);
      // The server sends people who may not create one back to the list.
      await openHyperlab(page, slug, "experiments/new", "page-hyperlab-experiments");
      expect(new URL(page.url()).pathname).toMatch(/\/hyperlab\/experiments$/);

      // Hiding a button is not a permission check.
      const refused = await page.request.post(
        new URL(
          `/api/orgs/${slug}/projects/${project.projectId}/ota-distributions/${pack.id}/release`,
          page.url(),
        ).toString(),
        { data: {} },
      );
      expect(refused.status()).toBe(403);
    },
  );

  // @journey deliver.experiment.roles
  it(
    "keeps distributions working in a workspace without Hyperlab",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(identity);
      await createLiveDistribution(page, project, { name: "Still here" });

      for (const tab of ["experiments", "audiences", "flags"]) {
        await openReleases(page, project, { tab });
        await page.getByText(uiText(overviewMessages.featureDisabledTitle)).waitFor();
      }
      await page
        .getByRole("tab", { name: uiText(overviewMessages.tabDistributions), exact: true })
        .click();
      await page.getByRole("button", { name: "Still here", exact: true }).waitFor();

      await openReleases(page, project, { tab: "experiments" });
      await page.getByRole("link", { name: uiText(overviewMessages.learnMore) }).click();
      await page.waitForURL((url) => url.pathname.endsWith("/hyperlab"));
      await waitForSettledPage(page);
      expect(
        await page
          .getByRole("link", { name: uiText(experimentsPageMessages.createExperiment) })
          .count(),
      ).toBe(0);
    },
  );
});
