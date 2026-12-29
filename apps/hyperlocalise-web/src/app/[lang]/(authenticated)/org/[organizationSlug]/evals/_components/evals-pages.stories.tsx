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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, screen, waitFor, within } from "storybook/test";

import { initialPreferences } from "@/lib/providers/shared/model-preferences";
import {
  baselineVersion,
  blindPairs,
  candidateVersion,
  doneRun,
  stringResults,
  testSet,
  unchecked,
} from "@/packages/ai/comparing-versions/comparing-versions.fixture";

import { BlindReviewPageContent } from "./blind-review-page-content";
import { EvalBatchPageContent } from "./eval-batch-page-content";
import { EvalPageContent } from "./eval-page-content";
import { EvalsPageContent } from "./evals-page-content";

const base = "*/v1/orgs/:organizationSlug/evals";
const behaviorPath = "*/v1/orgs/:organizationSlug/projects/:projectId/content-editor-behavior";
const parts = { versions: [candidateVersion, baselineVersion], testSets: [testSet] };

const modelsByLanguage = {
  de: { source: "managed", provider: "openai", id: "gpt-6-astra" },
};
let saved: Record<string, object> = modelsByLanguage;

const promptRun = { ...doneRun, id: "prompt" };
const plainProject = { translationContext: "Our own shop.", memoryExamples: false };
let project = plainProject;
const projectBehavior = () => ({
  contentEditorBehavior: {
    canManage: true,
    pretranslation: { memoryExamples: project.memoryExamples },
  },
});

const meta = {
  beforeEach: () => {
    saved = modelsByLanguage;
    project = plainProject;
  },
  title: "App/Evals/Pages",
  component: EvalsPageContent,
  parameters: {
    layout: "padded",
    nextjs: { appDirectory: true, navigation: { pathname: "/org/acme/evals" } },
    msw: {
      handlers: [
        http.get(`${base}/runs`, () => HttpResponse.json({ runs: [doneRun], ...parts })),
        http.get(`${base}/test-sets`, () => HttpResponse.json({ testSets: [testSet] })),
        http.get(`${base}/versions`, () => HttpResponse.json({ versions: parts.versions })),
        http.get("*/v1/orgs/:organizationSlug/projects", () =>
          HttpResponse.json({
            projects: [
              {
                id: testSet.projectId,
                name: "Website",
                source: "native",
                targetLocales: ["de-DE", "fr-FR"],
              },
              {
                id: "project_crowdin",
                name: "From Crowdin",
                source: "external_tms",
                targetLocales: ["de-DE"],
              },
            ],
          }),
        ),
        http.put("/api/orgs/:organizationSlug/provider-credential/models", async ({ request }) => {
          const { locale, choice } = (await request.json()) as { locale: string; choice: object };
          saved = { [locale]: choice };
          return HttpResponse.json({
            preferences: { ...initialPreferences(), translationByLocale: saved },
          });
        }),
        http.get("/api/orgs/:organizationSlug/provider-credential/models", () =>
          HttpResponse.json({
            models: {
              canManage: true,
              connections: [],
              engineConnections: [],
              machineTranslationEngines: [],
              preferences: {
                ...initialPreferences(),
                translationByLocale: saved,
              },
            },
          }),
        ),
        http.get(`${base}/batches/:batchId`, () =>
          HttpResponse.json({
            batch: { id: "batch_1", projectId: testSet.projectId, skippedLocales: ["fr-FR"] },
            runs: [{ ...doneRun, batchId: "batch_1" }],
            judgeChecks: { [doneRun.id]: unchecked },
            ...parts,
          }),
        ),
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId", () =>
          HttpResponse.json({ project: { translationContext: project.translationContext } }),
        ),
        http.patch("*/v1/orgs/:organizationSlug/projects/:projectId", async ({ request }) => {
          project = { ...project, ...((await request.json()) as object) };
          return HttpResponse.json({ project });
        }),
        http.get(behaviorPath, () => HttpResponse.json(projectBehavior())),
        http.patch(behaviorPath, async ({ request }) => {
          const { pretranslation } = (await request.json()) as {
            pretranslation: { memoryExamples: boolean };
          };
          project = { ...project, ...pretranslation };
          return HttpResponse.json(projectBehavior());
        }),
        // Two prompts on one model.
        http.get(`${base}/runs/${promptRun.id}`, () =>
          HttpResponse.json({
            run: promptRun,
            judgeCheck: unchecked,
            versions: [{ ...candidateVersion, model: baselineVersion.model }, baselineVersion],
            testSets: [testSet],
          }),
        ),
        http.get(`${base}/runs/:runId`, () =>
          HttpResponse.json({ run: doneRun, judgeCheck: unchecked, ...parts }),
        ),
        http.get(`${base}/runs/:runId/results`, ({ request }) => {
          const winner = new URL(request.url).searchParams.get("winner");
          return HttpResponse.json({
            results: stringResults.filter((one) => !winner || (one.winner ?? "none") === winner),
            nextOffset: null,
          });
        }),
        http.get(`${base}/runs/:runId/blind-pairs`, () =>
          HttpResponse.json({ pairs: blindPairs, sourceLocale: "en-US", targetLocale: "de-DE" }),
        ),
        http.put(
          `${base}/runs/:runId/choices/:stringId`,
          () => new HttpResponse(null, { status: 204 }),
        ),
      ],
    },
  },
  args: { organizationSlug: "acme" },
} satisfies Meta<typeof EvalsPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const List: Story = {
  play: async ({ canvas, userEvent }) => {
    const link = await canvas.findByRole("link", { name: /Claude Sonnet 4.6, 3 examples vs/ });
    await expect(link).toHaveAttribute("href", `/org/acme/evals/${doneRun.id}`);
    await userEvent.click(canvas.getByRole("button", { name: "New eval" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(await dialog.findByRole("button", { name: /^Project/ }));
    const website = await screen.findByRole("option", { name: /Website/ });
    // Its approved translations are not with us.
    await expect(screen.queryByRole("option", { name: /From Crowdin/ })).not.toBeInTheDocument();

    // The model that translates German in this workspace is the current one.
    await userEvent.click(website);
    await userEvent.click(await dialog.findByRole("button", { name: /^Languages/ }));
    await userEvent.click(await screen.findByRole("option", { name: /German/ }));
    await waitFor(() =>
      expect(dialog.getByRole("combobox", { name: /^Current/ })).toHaveTextContent("GPT-6 Astra"),
    );
  },
};

export const Report: Story = {
  render: ({ organizationSlug }) => (
    <EvalPageContent organizationSlug={organizationSlug} runId={doneRun.id} />
  ),
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText("checkout.cta")).toBeInTheDocument();
    // The winner is saved for the language, and the page says that files use it now.
    await userEvent.click(await canvas.findByRole("button", { name: "Use this model" }));
    await expect(
      await canvas.findByText("New file translations into this language use Claude Sonnet 4.6."),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("radio", { name: "Not compared" }));
    await waitFor(() => expect(canvas.queryByText("checkout.cta")).not.toBeInTheDocument());
    await expect(await canvas.findByText("returns.policy_summary")).toBeInTheDocument();
  },
};

export const PromptWon: Story = {
  render: ({ organizationSlug }) => (
    <EvalPageContent organizationSlug={organizationSlug} runId={promptRun.id} />
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Use this prompt" }));
    await expect(
      await canvas.findByText("New file translations use this prompt."),
    ).toBeInTheDocument();
    await expect(project).toEqual({
      translationContext:
        "Our own shop.\n\nOnly when translating into de-DE:\nAddress the reader informally.",
      memoryExamples: true,
    });
  },
};

export const Languages: Story = {
  render: ({ organizationSlug }) => (
    <EvalBatchPageContent organizationSlug={organizationSlug} batchId="batch_1" />
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/is better in 1 of 1 language/)).toBeInTheDocument();
    await expect(canvas.getByText(/^Not compared: French/)).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: /German/ })).toHaveAttribute(
      "href",
      `/org/acme/evals/${doneRun.id}`,
    );
  },
};

export const Review: Story = {
  render: ({ organizationSlug }) => (
    <BlindReviewPageContent
      organizationSlug={organizationSlug}
      runId={doneRun.id}
      canOpenEval={false}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    // It must not name the versions or the result.
    await expect(
      await canvas.findByRole("button", { name: /first is better/ }),
    ).toBeInTheDocument();
    await expect(canvas.queryByText(/Sonnet|Luna|better version/)).not.toBeInTheDocument();
    await userEvent.keyboard("1");
    await expect(await canvas.findByText("Kauf abschließen")).toBeInTheDocument();
    await userEvent.keyboard("2");
    // The server still sends both, and neither comes back.
    await expect(await canvas.findByText("You've compared them all")).toBeInTheDocument();
    // A reviewer isn't sent to the result.
    await expect(canvas.queryByRole("link", { name: "Open the eval" })).not.toBeInTheDocument();
  },
};
