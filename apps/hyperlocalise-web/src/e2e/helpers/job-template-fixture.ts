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
import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect } from "vite-plus/test";

import { sortableListMessages } from "@/components/ui/sortable-list.messages";
import { createJobDialogMessages } from "@/packages/jobs/creating-jobs/new-job-dialog.messages";
import { jobTemplateStepsMessages } from "@/packages/jobs/creating-jobs/job-template-steps.messages";
import { jobsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-content.messages";
import { jobTemplateDialogMessages } from "@/packages/jobs/setting-up-job-templates/job-template-dialog.messages";
import { jobTemplatesPageContentMessages } from "@/packages/jobs/setting-up-job-templates/job-templates.messages";
import { jobTemplateAssignmentFieldsMessages } from "@/packages/jobs/setting-up-job-templates/step-assignment-fields.messages";
import { taskAssignmentOptionsMessages } from "@/packages/jobs/completing-jobs/task-assignment-options.messages";
import { taskAudienceListMessages } from "@/packages/jobs/completing-jobs/task-audience-list.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { organizationPath } from "../constants";
import {
  loginAsIdentity,
  openDialog,
  openPage,
  provisionWorkspaceMember,
  waitForSettledPage,
} from "../fixtures/browser";
import type { EmulatorIdentity, PersonName } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { chooseProperty, propertyField, toggleProperties } from "./property-menu";
import { uiPattern, uiText } from "./ui-text";

const PAGE_TIMEOUT_MS = 60_000;

type MessageDescriptor = Parameters<typeof uiText>[0];

export type Teammate = { identity: EmulatorIdentity; userId: string; displayName: string };

/** A new member of the project's team, who has not signed in yet. */
export async function addTeammate(
  owner: EmulatorIdentity,
  organizationId: string,
  role: OrganizationMembershipRole,
  name: PersonName,
): Promise<Teammate> {
  const identity = await provisionWorkspaceMember(owner, role, name);
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, identity.workosUserId));
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId: user!.id });
  return { identity, userId: user!.id, displayName: `${name.firstName} ${name.lastName}` };
}

export async function switchTo(page: Page, teammate: Teammate) {
  await page.context().clearCookies();
  await loginAsIdentity(page, teammate.identity);
}

/**
 * Opens a select and picks an option, which shows outside the dialog. An option can also have an
 * explanation, or a language's name next to its code.
 */
export async function chooseOption(page: Page, trigger: Locator, name: string) {
  await trigger.click();
  const option = page.getByRole("option").filter({ has: page.getByText(name, { exact: true }) });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** Opens Settings → Job templates and waits for it to hydrate. */
export async function openJobTemplatesPage(page: Page, organizationSlug: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, "/settings/job-templates"),
    "page-job-templates",
  );
  await waitForSettledPage(page);
  return page.getByTestId("page-job-templates");
}

/** The template's card on Settings → Job templates, found by its name. */
export function templateCard(templatesPage: Locator, name: string) {
  return templatesPage.getByRole("listitem").filter({ hasText: name });
}

/** A step of the template dialog, by its number. */
export function templateStep(dialog: Locator, index: number) {
  return dialog.getByRole("region", {
    name: uiText(jobTemplateDialogMessages.stepHeading, { index }),
    exact: true,
  });
}

/** The field that says how a step's task is given out. */
export function stepModeField(step: Locator) {
  return step.getByRole("combobox", {
    name: uiText(jobTemplateAssignmentFieldsMessages.modeLabel),
    exact: true,
  });
}

/** Sets who does a step of the template dialog: one person, picked by name. */
export async function assignStep(page: Page, dialog: Locator, index: number, person: Teammate) {
  const step = templateStep(dialog, index);
  await chooseOption(page, stepModeField(step), uiText(taskAssignmentOptionsMessages.modeDirect));
  await chooseProperty(
    step,
    uiText(jobTemplateAssignmentFieldsMessages.personLabel),
    person.displayName,
  );
}

export async function saveTemplateDialog(dialog: Locator) {
  await dialog
    .getByRole("button", { name: uiText(jobTemplateDialogMessages.save), exact: true })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
}

/**
 * Opens the dialog for a new template on the settings page and names it. It starts as MTPE: AI
 * translation, a post-edit, then a proofread, both **Choose when applying**.
 */
export async function openNewTemplate(page: Page, organizationSlug: string, name: string) {
  await openJobTemplatesPage(page, organizationSlug);
  const dialog = await openDialog(
    page,
    page.getByRole("button", {
      name: uiText(jobTemplatesPageContentMessages.addButton),
      exact: true,
    }),
    uiText(jobTemplateDialogMessages.createTitle),
  );
  await dialog
    .getByRole("textbox", { name: uiText(jobTemplateDialogMessages.nameLabel), exact: true })
    .fill(name);
  return dialog;
}

/** Starts the new template over from a preset. It names an unnamed template; a typed name stays. */
export async function choosePreset(dialog: Locator, preset: MessageDescriptor) {
  await dialog
    .getByRole("combobox", { name: uiText(jobTemplateDialogMessages.presetLabel), exact: true })
    .click();
  // Its hint is part of the option.
  const option = dialog.page().getByRole("option", { name: uiPattern(preset) });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

export function startWithAiCheckbox(dialog: Locator) {
  return dialog.getByRole("checkbox", {
    name: uiText(jobTemplateDialogMessages.startWithAiLabel),
    exact: true,
  });
}

export function stepKindField(step: Locator) {
  return step.getByRole("combobox", {
    name: uiText(jobTemplateDialogMessages.stepKindLabel),
    exact: true,
  });
}

/** Changes a step of the template dialog. What is left out stays as it is. */
export async function editStep(
  page: Page,
  dialog: Locator,
  index: number,
  change: {
    kind?: MessageDescriptor;
    title?: string;
    dueInHours?: number;
    /** One person, or null for **Nobody yet**. */
    person?: Teammate | null;
  },
) {
  const step = templateStep(dialog, index);
  const field = (label: MessageDescriptor) =>
    step.getByRole("textbox", { name: uiText(label), exact: true });
  if (change.kind) {
    await chooseOption(page, stepKindField(step), uiText(change.kind));
  }
  if (change.title !== undefined) {
    await field(jobTemplateDialogMessages.stepTitleLabel).fill(change.title);
  }
  if (change.dueInHours !== undefined) {
    await field(jobTemplateDialogMessages.dueInHoursLabel).fill(String(change.dueInHours));
  }
  if (change.person) {
    await assignStep(page, dialog, index, change.person);
  } else if (change.person === null) {
    await chooseOption(
      page,
      stepModeField(step),
      uiText(jobTemplateAssignmentFieldsMessages.modeUnassigned),
    );
  }
}

/** Clicks a step's button to move it up or down, or remove it. */
export async function clickStepButton(
  dialog: Locator,
  action: "moveUp" | "moveDown" | "removeStep",
  index: number,
) {
  const name =
    action === "removeStep"
      ? uiText(jobTemplateDialogMessages.removeStep, { index })
      : uiPattern(sortableListMessages[action === "moveUp" ? "upNamed" : "downNamed"]);
  await templateStep(dialog, index).getByRole("button", { name }).click();
}

/** Has a step of the template dialog given to one of these people automatically. */
export async function autoAssignStep(
  page: Page,
  dialog: Locator,
  index: number,
  input: { strategy: MessageDescriptor; people: readonly Teammate[] },
) {
  const step = templateStep(dialog, index);
  await chooseOption(page, stepModeField(step), uiText(taskAssignmentOptionsMessages.modeAuto));
  await chooseOption(
    page,
    step.getByRole("combobox", { name: uiText(taskAssignmentOptionsMessages.strategyLabel) }),
    uiText(input.strategy),
  );
  await chooseAudience(
    step,
    input.people.map(({ displayName }) => displayName),
  );
}

/** Lets one of these people claim a step of the template dialog. */
export async function claimStep(
  page: Page,
  dialog: Locator,
  index: number,
  input: { people: readonly Teammate[]; withinHours: number },
) {
  const step = templateStep(dialog, index);
  await chooseOption(page, stepModeField(step), uiText(taskAssignmentOptionsMessages.modeClaim));
  await chooseAudience(
    step,
    input.people.map(({ displayName }) => displayName),
  );
  await step
    .getByRole("textbox", { name: uiText(taskAssignmentOptionsMessages.claimWithinLabel) })
    .fill(String(input.withinHours));
}

/** Fills in who may claim a step or be given it. */
async function chooseAudience(step: Locator, names: readonly string[]) {
  await toggleProperties(step, uiText(taskAudienceListMessages.name), names);
}

/** Gives a step of the template dialog to a team, whose lead or members then take it. */
export async function claimStepForTeam(
  page: Page,
  dialog: Locator,
  index: number,
  teamName: string,
) {
  const step = templateStep(dialog, index);
  await chooseOption(page, stepModeField(step), uiText(taskAssignmentOptionsMessages.modeClaim));
  await chooseAudience(step, [teamName]);
}

/** Has the open template dialog's jobs start with people's work, without an AI translation. */
export async function startWithoutAi(dialog: Locator) {
  await startWithAiCheckbox(dialog).uncheck();
}

/**
 * Makes a template on the settings page: AI translation, then one step per person, each given to
 * that person. A new template starts as MTPE: a post-edit, then a proofread.
 */
export async function createTemplate(
  page: Page,
  organizationSlug: string,
  name: string,
  people: [postEditor: Teammate, proofreader: Teammate],
) {
  const dialog = await openNewTemplate(page, organizationSlug, name);
  for (const [index, person] of people.entries()) {
    await assignStep(page, dialog, index + 1, person);
  }
  await saveTemplateDialog(dialog);
}

/** Opens the project's Create job dialog for files, with these files ticked. */
export async function openCreateJobDialog(
  page: Page,
  project: NativeProjectFixture,
  fileNames: string[],
) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/jobs`),
    "page-project-jobs",
  );
  // The menu does not open before the page hydrates.
  await waitForSettledPage(page);
  await page
    .getByRole("button", { name: uiText(jobsPageContentMessages.createJob), exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: uiText(jobsPageContentMessages.createJobFromFiles) })
    .click();

  const dialog = page.getByRole("dialog", { name: uiText(createJobDialogMessages.title) });
  for (const fileName of fileNames) {
    await dialog.getByRole("checkbox", { name: fileName, exact: true }).check({ timeout: 30_000 });
  }
  return dialog;
}

export function templatePicker(dialog: Locator) {
  return propertyField(dialog, uiText(jobTemplateStepsMessages.templateLabel));
}

export function submitCreateJob(dialog: Locator) {
  return dialog
    .getByRole("button", { name: uiText(createJobDialogMessages.submit), exact: true })
    .click();
}

/** Creates a job for the files with the template's steps, on the project's Jobs page. */
export async function applyTemplate(
  page: Page,
  project: NativeProjectFixture,
  options: { templateName: string; fileNames: string[] },
) {
  const dialog = await openCreateJobDialog(page, project, options.fileNames);
  await chooseOption(page, templatePicker(dialog), options.templateName);
  await submitCreateJob(dialog);
  await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
}

export async function readJobs(projectId: string) {
  return db
    .select({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      status: schema.jobs.status,
      assigneeType: schema.jobs.assigneeType,
      ownerUserId: schema.jobs.ownerUserId,
      afterJobId: schema.jobs.afterJobId,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId))
    .orderBy(asc(schema.jobs.createdAt));
}

type JobRow = Awaited<ReturnType<typeof readJobs>>[number];

/** Each chain of the project's jobs, oldest first, in the order its jobs come after each other. */
export async function readChains(projectId: string) {
  const jobs = await readJobs(projectId);
  const chains = jobs
    .filter((job) => job.afterJobId === null)
    .map((head) => {
      const chain: JobRow[] = [];
      let next: JobRow | undefined = head;
      while (next) {
        const current: JobRow = next;
        chain.push(current);
        next = jobs.find((job) => job.afterJobId === current.id);
      }
      return chain;
    });
  // A job outside every chain would be missing from them.
  expect(chains.flat()).toHaveLength(jobs.length);
  return chains;
}

/** The project's jobs in the order they come after each other, when it has one chain. */
export async function readChain(projectId: string) {
  const chains = await readChains(projectId);
  expect(chains).toHaveLength(1);
  return chains[0]!;
}

/** Each file and language's tasks made from a template, in the order they come after each other. */
export async function readTemplateChains(projectId: string) {
  const rows = await db
    .select({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      status: schema.jobs.status,
      ownerUserId: schema.jobs.ownerUserId,
      createdByUserId: schema.jobs.createdByUserId,
      afterJobId: schema.jobs.afterJobId,
      dueAt: schema.jobs.dueAt,
      claimWithinHours: schema.jobs.claimWithinHours,
      inputPayload: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId));
  const chains = new Map<string, TemplateTask[]>();
  for (const { inputPayload, ...row } of rows) {
    const input = inputPayload as {
      sourceFileId: string;
      targetLocales: string[];
      metadata?: Record<string, string>;
    };
    const chainId = input.metadata?.jobChainId;
    // The template's AI job and the job the template comes after are in no chain. An image's
    // translation has no metadata at all.
    if (!input.metadata || !chainId) continue;
    const task = {
      ...row,
      title: input.metadata.title!,
      step: input.metadata.workflowTaskStep!,
      sourceFileId: input.sourceFileId,
      targetLocales: input.targetLocales,
    };
    chains.set(chainId, [...(chains.get(chainId) ?? []), task]);
  }
  return [...chains.values()].map((tasks) => {
    const ids = new Set(tasks.map(({ id }) => id));
    const ordered = tasks.filter(({ afterJobId }) => !afterJobId || !ids.has(afterJobId));
    expect(ordered).toHaveLength(1);
    for (const previous of ordered) {
      ordered.push(...tasks.filter(({ afterJobId }) => afterJobId === previous.id));
    }
    expect(ordered).toHaveLength(tasks.length);
    return ordered;
  });
}

export type TemplateTask = {
  id: string;
  kind: string;
  status: string;
  ownerUserId: string | null;
  createdByUserId: string | null;
  afterJobId: string | null;
  dueAt: Date | null;
  claimWithinHours: number | null;
  title: string;
  /** `translate`, `edit` or `proofread`. */
  step: string;
  sourceFileId: string;
  targetLocales: string[];
};

/** The template rows of the workspace with this name. */
export async function readTemplates(organizationId: string) {
  return db
    .select({
      id: schema.jobTemplates.id,
      name: schema.jobTemplates.name,
      revision: schema.jobTemplates.revision,
      head: schema.jobTemplates.head,
      steps: schema.jobTemplates.steps,
      archivedAt: schema.jobTemplates.archivedAt,
    })
    .from(schema.jobTemplates)
    .where(eq(schema.jobTemplates.organizationId, organizationId));
}

/** The one template of the workspace. */
export async function readTemplate(organizationId: string) {
  const templates = await readTemplates(organizationId);
  expect(templates).toHaveLength(1);
  return templates[0]!;
}
