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
import { randomUUID } from "node:crypto";

import { and, asc, eq, sql } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { projectTranslationMemoriesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-translation-memories-panel.messages";
import { activityLogsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-logs-page-content.messages";
import { memoryPenaltySelectMessages } from "@/components/translation-memory/memory-penalty-select.messages";
import { memoryRoleSelectMessages } from "@/components/translation-memory/memory-role-select.messages";
import { db, schema } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { isOk } from "@/lib/primitives/result/results";
import { safeJsonParse } from "@/lib/primitives/safeJsonParse/safeJsonParse";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { captureGoSvcAuth, type GoSvcAuth } from "./glossary-access-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { BACKGROUND_WORK } from "./public-api";
import { uiText } from "./ui-text";

export type MemoryRole = "working" | "master" | "reference";
type ProjectRef = { organizationId: string; projectId: string };

/** Time for a click to reach the database. */
export const SAVED = { timeout: 15_000, interval: 250 };

const ROLE_LABELS = {
  working: memoryRoleSelectMessages.working,
  master: memoryRoleSelectMessages.master,
  reference: memoryRoleSelectMessages.reference,
} as const;

/** The role's name as the role select shows it. */
export function roleLabel(role: MemoryRole) {
  return uiText(ROLE_LABELS[role]);
}

/**
 * Adds a translation memory with no entries. A Connected TMS memory is a Crowdin one; an archived
 * memory is one a manager archived.
 */
export async function seedRoleMemory(
  organizationId: string,
  input: { name?: string; source?: "native" | "external_tms"; status?: "active" | "archived" } = {},
) {
  const external = input.source === "external_tms";
  const [memory] = await db
    .insert(schema.memories)
    .values({
      organizationId,
      name: input.name ?? `E2E memory ${randomUUID().slice(0, 8)}`,
      source: input.source ?? "native",
      status: input.status ?? "active",
      ...(external
        ? {
            externalProviderKind: "crowdin" as const,
            externalProjectId: "e2e-crowdin-project",
            externalMemoryId: `e2e-${randomUUID().slice(0, 8)}`,
          }
        : {}),
    })
    .returning({ id: schema.memories.id, name: schema.memories.name });
  return memory!;
}

/** Attaches a memory to a project with a role, as the role select stores it. */
export async function attachMemoryWithRole(
  project: ProjectRef,
  memoryId: string,
  role: MemoryRole,
  { autoPromote = true, priority = 0 } = {},
) {
  await db.insert(schema.projectMemories).values({
    organizationId: project.organizationId,
    projectId: project.projectId,
    memoryId,
    priority,
    writable: role === "working",
    masterPromotion: role === "master" ? (autoPromote ? "auto" : "manual") : "none",
  });
}

/** What the project stores for one memory, or `undefined` when it is not attached. */
export async function readAttachment(projectId: string, memoryId: string) {
  const [row] = await db
    .select({
      writable: schema.projectMemories.writable,
      masterPromotion: schema.projectMemories.masterPromotion,
    })
    .from(schema.projectMemories)
    .where(
      and(
        eq(schema.projectMemories.projectId, projectId),
        eq(schema.projectMemories.memoryId, memoryId),
      ),
    );
  return row;
}

/** The stored values of a role, as `readAttachment` returns them. */
export function storedRole(role: MemoryRole, autoPromote = true) {
  return {
    writable: role === "working",
    masterPromotion: role === "master" ? (autoPromote ? "auto" : "manual") : "none",
  };
}

/** Every attachment of a project: no Master TM is ever writable. */
export async function expectNoWritableMaster(projectId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.projectMemories)
    .where(
      and(
        eq(schema.projectMemories.projectId, projectId),
        eq(schema.projectMemories.writable, true),
        sql`${schema.projectMemories.masterPromotion} <> 'none'`,
      ),
    );
  expect(row?.count).toBe(0);
}

/** A memory's entries as `source>target: source → target`, sorted, with no review status. */
export async function readMemoryUnits(memoryId: string) {
  const rows = await db
    .select({
      sourceLocale: schema.memoryEntries.sourceLocale,
      targetLocale: schema.memoryEntries.targetLocale,
      sourceText: schema.memoryEntries.sourceText,
      targetText: schema.memoryEntries.targetText,
    })
    .from(schema.memoryEntries)
    .where(eq(schema.memoryEntries.memoryId, memoryId));
  return rows
    .map((row) => `${row.sourceLocale}>${row.targetLocale}: ${row.sourceText} → ${row.targetText}`)
    .sort();
}

/** The project's settings page, on its Translation memories section. */
export function projectMemoriesPath(project: NativeProjectFixture) {
  return organizationPath(
    project.organizationSlug,
    `/projects/${project.projectId}/settings?section=translation-memories`,
  );
}

/**
 * Opens the project's Translation memories settings and returns the bearer token the page sent to
 * go-svc, for requests the page does not make.
 */
export async function openProjectMemories(
  page: Page,
  project: NativeProjectFixture,
): Promise<GoSvcAuth> {
  const auth = await captureGoSvcAuth(page, /\/projects\/[^/]+\/translation-memories$/, () =>
    openPage(page, projectMemoriesPath(project), "page-project-settings"),
  );
  await page
    .getByText(uiText(projectTranslationMemoriesMessages.description))
    .waitFor({ state: "visible", timeout: 30_000 });
  return auth;
}

/** A memory's row in the project's Translation memories settings: the item that holds its link. */
export function memoryRow(page: Page, memoryName: string) {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: memoryName, exact: true }) });
}

/** The role select of a row, or of the page. */
export function roleSelect(scope: Page | Locator) {
  return scope.getByRole("combobox", { name: uiText(memoryRoleSelectMessages.roleLabel) });
}

/** The match penalty select of a row. */
export function penaltySelect(row: Locator) {
  return row.getByRole("combobox", { name: uiText(memoryPenaltySelectMessages.label) });
}

/** Opens a row's match penalty select and picks a penalty in percentage points. */
export async function choosePenalty(page: Page, row: Locator, penalty: number) {
  await penaltySelect(row).click({ timeout: 30_000 });
  // The option also holds its description, and "5% penalty" is the end of "15% penalty".
  const label = uiText(memoryPenaltySelectMessages.points, { penalty });
  const option = page.getByRole("option", { name: new RegExp(`^${label}`) });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** The switch that promotes into a Master TM when a task chain finishes. */
export function autoPromoteSwitch(row: Locator) {
  return row.getByRole("switch", { name: uiText(memoryRoleSelectMessages.autoPromote) });
}

/** Opens a row's role select and picks a role. Options show outside the row. */
export async function chooseRole(page: Page, row: Locator, role: MemoryRole) {
  await roleSelect(row).click({ timeout: 30_000 });
  const option = page.getByRole("option", { name: roleLabel(role) });
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** Opens a row's role select and returns whether an option can be picked, then closes it. */
export async function isRoleOptionDisabled(page: Page, row: Locator, role: MemoryRole) {
  await roleSelect(row).click({ timeout: 30_000 });
  const option = page.getByRole("option", { name: roleLabel(role) });
  await option.waitFor({ state: "visible" });
  const disabled = await option.isDisabled();
  await page.keyboard.press("Escape");
  await option.waitFor({ state: "hidden" });
  return disabled;
}

/** The pending count a Master TM row shows. */
export function pendingCountText(count: number) {
  return uiText(projectTranslationMemoriesMessages.pendingCount, { count });
}

/** A go-svc URL under the workspace. */
export function goSvcPath(auth: GoSvcAuth, organizationSlug: string, path: string) {
  return `${auth.origin}/v1/orgs/${encodeURIComponent(organizationSlug)}${path}`;
}

/** Sends a JSON request to go-svc as the person and parses the answer. */
export async function goSvcJson(
  auth: GoSvcAuth,
  method: "GET" | "POST",
  url: string,
  body?: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(url, {
    method,
    headers: {
      ...auth.headers,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!text) {
    return { status: response.status, body: {} };
  }
  // A body that is not JSON keeps its text, so a failed assertion still shows the answer.
  const parsed = safeJsonParse(text);
  return {
    status: response.status,
    body: isOk(parsed) ? (parsed.value as Record<string, unknown>) : { text },
  };
}

/** Sets an attachment through the API, as Iris and the role select do. */
export async function attachThroughApi(
  auth: GoSvcAuth,
  project: NativeProjectFixture,
  memoryId: string,
  body: Record<string, unknown>,
) {
  return goSvcJson(
    auth,
    "POST",
    goSvcPath(auth, project.organizationSlug, `/translation-memories/${memoryId}/projects`),
    { projectId: project.projectId, ...body },
  );
}

/** The project's attachments as go-svc lists them, by memory ID. */
export async function listAttachments(auth: GoSvcAuth, project: NativeProjectFixture) {
  const { status, body } = await goSvcJson(
    auth,
    "GET",
    goSvcPath(
      auth,
      project.organizationSlug,
      `/projects/${project.projectId}/translation-memories`,
    ),
  );
  expect(status).toBe(200);
  const attachments = body.attachments as {
    memoryId: string;
    role: MemoryRole;
    writable: boolean;
    autoPromote: boolean;
    matchPenalty: number;
    pendingPromotionCount: number | null;
  }[];
  return Object.fromEntries(attachments.map((attachment) => [attachment.memoryId, attachment]));
}

/** Promotes the project's approved translations into a memory through the API. */
export async function promoteThroughApi(
  auth: GoSvcAuth,
  project: NativeProjectFixture,
  memoryId: string,
  body: Record<string, unknown> = {},
) {
  return goSvcJson(
    auth,
    "POST",
    goSvcPath(
      auth,
      project.organizationSlug,
      `/translation-memories/${memoryId}/entries/promote-from-project`,
    ),
    { projectId: project.projectId, ...body },
  );
}

export type PromotionEvent = {
  targetId: string;
  trigger: unknown;
  units: unknown;
  translations: unknown;
  jobId: unknown;
};

/** The workspace's "translation memory promoted" events, oldest first. */
export async function readPromotionEvents(organizationId: string): Promise<PromotionEvent[]> {
  const rows = await db
    .select({
      targetId: schema.organizationActivityEvents.targetId,
      payload: schema.organizationActivityEvents.payload,
    })
    .from(schema.organizationActivityEvents)
    .where(
      and(
        eq(schema.organizationActivityEvents.organizationId, organizationId),
        eq(schema.organizationActivityEvents.eventType, "translation_memory_promoted"),
      ),
    )
    .orderBy(asc(schema.organizationActivityEvents.createdAt));
  return rows.map(({ targetId, payload }) => {
    const data = payload as Record<string, unknown>;
    return {
      targetId,
      trigger: data.trigger,
      units: data.units,
      translations: data.translations,
      jobId: data.jobId,
    };
  });
}

/** Waits for the activity worker to record this many promotion events, and returns them. */
export async function waitForPromotionEvents(organizationId: string, count: number) {
  return vi.waitFor(async () => {
    const events = await readPromotionEvents(organizationId);
    expect(events).toHaveLength(count);
    return events;
  }, BACKGROUND_WORK);
}

/** Opens Settings → Activity and returns the promotion rows it shows. */
export async function openPromotionActivity(page: Page, organizationSlug: string) {
  await openPage(
    page,
    organizationPath(organizationSlug, "/settings/activity-logs"),
    "page-activity-logs",
  );
  const rows = page
    .getByTestId("page-activity-logs")
    .getByRole("listitem")
    .filter({ hasText: uiText(activityLogsPageContentMessages.translationMemoryPromotedAction) });
  await rows.first().waitFor({ state: "visible", timeout: 30_000 });
  return rows;
}

/** One step of a task chain for people, on chosen strings. */
export async function seedChainTask(
  { organizationId, projectId }: ProjectRef,
  input: {
    ownerUserId: string;
    keyIds: readonly string[];
    targetLocales: readonly string[];
    step: "translate" | "proofread";
    status: "queued" | "waiting_for_review" | "cancelled" | "succeeded";
    afterJobId?: string;
    title?: string;
  },
) {
  const taskId = `job_${randomUUID()}`;
  await insertJobs(db, {
    values: {
      id: taskId,
      organizationId,
      projectId,
      ownerUserId: input.ownerUserId,
      assigneeType: "user",
      kind: input.step === "translate" ? "translation" : "proofread",
      status: input.status,
      afterJobId: input.afterJobId ?? null,
      inputPayload: {
        sourceLocale: "en-US",
        targetLocales: [...input.targetLocales],
        metadata: {
          title: input.title ?? `${input.step} task`,
          workflowTaskStep: input.step,
        },
      },
    },
  });
  await db.insert(schema.translationJobDetails).values({ jobId: taskId, type: "keys" });
  await db
    .insert(schema.translationJobKeys)
    .values(input.keyIds.map((translationKeyId) => ({ jobId: taskId, translationKeyId })));
  return taskId;
}

/** A task's status. */
export async function readTaskStatus(taskId: string) {
  const [row] = await db
    .select({ status: schema.jobs.status })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, taskId));
  return row?.status;
}

/** Archives a memory, as a manager does from its page. */
export async function archiveMemory(memoryId: string) {
  await db
    .update(schema.memories)
    .set({ status: "archived" })
    .where(eq(schema.memories.id, memoryId));
}
