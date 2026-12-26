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
import "dotenv/config";

import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { activityMock, featureMock, threadUrlMock } = vi.hoisted(() => ({
  activityMock: vi.fn(),
  featureMock: vi.fn(),
  threadUrlMock: vi.fn(),
}));

vi.mock("@/lib/billing/autumn-boolean-feature-access", () => ({
  isAutumnBooleanFeatureEnabled: featureMock,
}));
vi.mock("@/lib/agents/slack/slack-thread", () => ({ getSlackThreadUrl: threadUrlMock }));
vi.mock("@/lib/activity-log/query-events", () => ({ enqueueQueryCreatedActivity: activityMock }));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import type { ToolContext } from "@/lib/agent-contracts/tool-context";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { env } from "@/lib/env";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";

import { createFindProjectStringsTool } from "./find-project-strings-tool";
import { createRaiseQueryTool } from "./raise-query-tool";

const projectFixture = createProjectTestFixture();
const APP_URL = env.HYPERLOCALISE_PUBLIC_APP_URL!;
const THREAD_URL = "https://acme.slack.com/archives/C0123456789/p1700000000000100";
const SOURCE_PATH = "locales/en.json";

beforeEach(() => {
  vi.clearAllMocks();
  featureMock.mockResolvedValue(true);
  threadUrlMock.mockResolvedValue(THREAD_URL);
});

afterEach(async () => {
  await projectFixture.cleanup();
});

/** A project with strings, and the assistant's context for its owner. */
async function createWorkspace() {
  const { identity, organization, project, user } =
    await projectFixture.createStoredProjectFixture();
  const sourceFile = await ensureRepositorySourceFile({
    organizationId: organization.id,
    projectId: project.id,
    sourcePath: SOURCE_PATH,
  });
  await upsertProjectTranslationKeysFromEntries({
    organizationId: organization.id,
    projectId: project.id,
    repositorySourceFileId: sourceFile.id,
    entries: [
      { key: "checkout.hint", text: "Pay now or later, as you like", context: null },
      { key: "checkout.pay", text: "Pay now", context: "Button at the end of checkout" },
      { key: "home.title", text: "Welcome back", context: null },
    ],
  });
  const context = (
    localUserId = user.id,
    membershipRole: OrganizationMembershipRole = "admin",
  ): ToolContext => ({
    conversationId: "00000000-0000-4000-8000-000000000000",
    organizationId: organization.id,
    localUserId,
    membershipRole,
    projectId: null,
    db,
    slackThreadId: "slack:C0123456789:1700000000.000100",
  });
  /** Someone of the workspace in no team, whom the project may be shared with. */
  const createOutsider = async () => {
    const other = await projectFixture.createLocalWorkosIdentity(
      projectFixture.createWorkosIdentityForOrganization(identity.organization, "developer"),
    );
    await db.delete(schema.teamMemberships).where(eq(schema.teamMemberships.userId, other.user.id));
    return context(other.user.id, "developer");
  };
  const share = (ctx: ToolContext, role: "viewer" | "translator", locales: string[]) =>
    db.insert(schema.projectAccessGrants).values({
      organizationId: organization.id,
      projectId: project.id,
      userId: ctx.localUserId,
      role,
      locales,
    });
  const stringId = async (key: string) => {
    const [row] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.key, key),
        ),
      );
    return row!.id;
  };
  const translate = async (key: string, targetLocale: string, text: string) =>
    db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: await stringId(key),
      targetLocale,
      text,
      status: "approved",
    });
  return { organization, project, context, createOutsider, share, stringId, translate };
}

const call = { toolCallId: "call_1", messages: [], context: undefined } as never;

async function find(ctx: ToolContext, input: Record<string, unknown>) {
  const result = await createFindProjectStringsTool(ctx).execute!(input as never, call);
  return result as {
    success: boolean;
    error?: string;
    strings: Array<Record<string, unknown>>;
    notFound: string[];
  };
}

async function raise(ctx: ToolContext, input: Record<string, unknown>) {
  const result = await createRaiseQueryTool(ctx).execute!(
    { queryType: "general_question", title: "Is this a verb?", ...input } as never,
    call,
  );
  return result as { success: boolean; error?: string; identifier?: string; url?: string };
}

describe("find_project_strings", () => {
  it("finds strings by the text in a picture, the exact one first", async () => {
    const { project, context, stringId } = await createWorkspace();

    const result = await find(context(), { texts: ["pay\n now", "Nothing like it"] });

    expect(result.strings.map(({ key, match }) => [key, match])).toEqual([
      ["checkout.pay", "exact"],
      ["checkout.hint", "partial"],
    ]);
    expect(result.strings[0]).toMatchObject({
      projectId: project.id,
      stringId: await stringId("checkout.pay"),
      sourceText: "Pay now",
      sourcePath: SOURCE_PATH,
      context: "Button at the end of checkout",
      url: expect.stringMatching(/\/org\/.+content-editor\?.*segment=checkout\.pay$/),
    });
    expect(result.strings[0]!.url).toContain(`${APP_URL}/org/`);
    expect(result.notFound).toEqual(["Nothing like it"]);
  });

  it("finds a string by its translation", async () => {
    const { context, translate } = await createWorkspace();
    await translate("checkout.pay", "fr-FR", "Payer maintenant");

    expect((await find(context(), { texts: ["Payer maintenant"] })).strings).toEqual([]);
    const result = await find(context(), {
      texts: ["Payer maintenant"],
      targetLocale: "fr-FR",
    });
    expect(result.strings).toMatchObject([
      { key: "checkout.pay", match: "exact", translation: "Payer maintenant" },
    ]);
  });

  it("searches only what the person may read", async () => {
    const { project, createOutsider, share, translate } = await createWorkspace();
    await translate("checkout.pay", "fr-FR", "Payer maintenant");
    const outsider = await createOutsider();

    await expect(find(outsider, { texts: ["Pay now"] })).resolves.toMatchObject({
      success: false,
    });
    await expect(
      find(outsider, { texts: ["Pay now"], projectId: project.id }),
    ).resolves.toMatchObject({ success: false, error: "Project not found or not accessible." });

    await share(outsider, "viewer", ["de-DE"]);
    const shared = await find(outsider, { texts: ["Pay now"], targetLocale: "fr-FR" });
    expect(shared.strings[0]).toMatchObject({ key: "checkout.pay" });
    expect(shared.strings[0]).not.toHaveProperty("translation");
  });
});

describe("raise_query", () => {
  async function readQueries(projectId: string) {
    return db
      .select()
      .from(schema.issueSheetIssues)
      .where(eq(schema.issueSheetIssues.projectId, projectId));
  }

  it("raises a query about a string, with a link back to the thread", async () => {
    const { project, context, stringId } = await createWorkspace();

    const result = await raise(context(), {
      projectId: project.id,
      description: "Is Pay a verb here?",
      targetLocale: "fr-FR",
      stringId: await stringId("checkout.pay"),
    });

    const [query] = await readQueries(project.id);
    expect(query).toMatchObject({
      title: "Is this a verb?",
      description: "Is Pay a verb here?",
      issueType: "general_question",
      status: "open",
      targetLocale: "fr-FR",
      sourcePath: SOURCE_PATH,
      translationKeyId: await stringId("checkout.pay"),
      linkUrl: THREAD_URL,
      linkLabel: "Slack thread",
      reporterUserId: context().localUserId,
    });
    expect(result).toMatchObject({ success: true, identifier: query!.identifier });
    expect(result.url).toContain(`${APP_URL}/org/`);
    expect(result.url).toMatch(new RegExp(`/${query!.id}$`));
    expect(activityMock).toHaveBeenCalledWith(
      expect.objectContaining({ queryId: query!.id, source: "slack" }),
    );
  });

  it("refuses what the person may not do, and raises nothing", async () => {
    const { project, context, createOutsider, share } = await createWorkspace();
    const other = await createWorkspace();
    const projectId = project.id;
    const refusal = async (ctx: ToolContext, input: Record<string, unknown> = { projectId }) => {
      const result = await raise(ctx, input);
      expect(result.success).toBe(false);
      return result.error;
    };

    expect(await refusal(context(), {})).toContain("Ask which project");
    expect(await refusal(context(), { projectId: other.project.id })).toContain("not accessible");
    expect(await refusal(context(), { projectId, targetLocale: "ja-JP" })).toContain("fr-FR");
    expect(
      await refusal(context(), { projectId, stringId: await other.stringId("checkout.pay") }),
    ).toContain("string was not found");

    const outsider = await createOutsider();
    expect(await refusal(outsider)).toContain("not accessible");
    await share(outsider, "viewer", []);
    expect(await refusal(outsider)).toContain("cannot raise queries");

    featureMock.mockResolvedValue(false);
    expect(await refusal(context())).toContain("current plan");
    expect(await readQueries(projectId)).toEqual([]);
  });

  it("lets a translator of one language raise queries in it only", async () => {
    const { project, createOutsider, share } = await createWorkspace();
    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "de-DE"] })
      .where(eq(schema.projects.id, project.id));
    const outsider = await createOutsider();
    await share(outsider, "translator", ["fr-FR"]);

    const query = { projectId: project.id };
    expect((await raise(outsider, { ...query, targetLocale: "fr-FR" })).success).toBe(true);
    expect((await raise(outsider, { ...query, targetLocale: "de-DE" })).success).toBe(false);
  });
});
