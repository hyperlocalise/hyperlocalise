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
import { showMoreButton } from "../helpers/list-controls";
import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { activityLogEventTypeLabels } from "@/packages/workspace/following-activity/activity-log-event-type-filter";
import { activityLogsPageContentMessages as messages } from "@/packages/workspace/following-activity/activity-logs.messages";
import type { ImplementedActivityEventType } from "@/lib/activity-log/activity-log-contract";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { e2eUrl } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { REFUSED_STATUSES } from "../helpers/access-fixture";
import {
  activityEntry,
  activityLogPath,
  entryText,
  fullName,
  LOADED,
  openActivityLog,
  readActivityEvents,
  readEntryNames,
  seedActivityEntries,
  type SeededEntry,
  shownEntries,
  uniqueName,
  waitForActivityEvents,
} from "../helpers/activity-log-fixture";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  signInMember,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { localIds } from "../helpers/library-fixture";
import {
  changeMemberRole,
  membersRequest,
  openMembersPage,
  orgRequest,
  readMembership,
  removeMember,
} from "../helpers/members";
import { createApiKey, publicApiRequest, revokeApiKey } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { deliverToWorker, sendToWorker } from "../helpers/worker-lambdas";

const TEST_TIMEOUT_MS = 300_000;
/** The name of every person the fixtures sign in with a workspace of their own. */
const ADMIN_NAME = "E2E Admin";
/** The containers' clock can differ a little from this machine's. */
const CLOCK_MARGIN_MS = 60_000;
/** How many entries the page loads at a time. */
const PAGE_SIZE = 50;
const HOUR_MS = 3_600_000;

/** Signs in as the admin of a new workspace, from a signed-out browser. */
async function startAsAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const { organizationId, userId } = await localIds(admin);
  return { page, admin, organizationId, adminId: userId };
}

async function switchTo(page: Page, identity: EmulatorIdentity) {
  await page.context().clearCookies();
  await loginAsIdentity(page, identity);
}

/** Picks a value of one filter in the Filter menu, and closes the menu. */
async function chooseFilter(page: Page, field: string, value: string) {
  await page
    .getByRole("button", { name: /^Filter/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: new RegExp(`^${field}`) }).click();
  await page.getByRole("menuitemradio", { name: value, exact: true }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}

/** The filter by actor in the row of active filters, such as "Actor: Ada Lovelace. Change". */
function activeActor(page: Page, name: string) {
  return page.getByRole("button", { name: `${uiText(messages.actorLabel)}: ${name}. Change` });
}

/** Opens the event type picker, ticks or clears one type, and closes the picker. */
async function toggleEventType(page: Page, eventType: ImplementedActivityEventType) {
  const label = uiText(activityLogEventTypeLabels[eventType]);
  await page
    .getByRole("button", { name: new RegExp(`^${uiText(messages.eventTypeLabel)} `) })
    .click();
  const search = page.getByPlaceholder(uiText(messages.searchEventTypes));
  await search.fill(label);
  await page.getByRole("option").filter({ hasText: label }).click();
  // The first Escape clears the search, the second closes the picker.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await search.waitFor({ state: "hidden" });
}

/** Waits until the seeded entries on the page are exactly these, newest first. */
async function expectSeededEntries(page: Page, tag: string, expected: readonly string[]) {
  await vi.waitFor(async () => {
    const seeded = (await shownEntries(page)).filter((text) => text.includes(tag));
    expect(seeded).toEqual(expected);
  }, LOADED);
}

describe("activity log", () => {
  useE2eBrowser();

  // @journey people.log
  it(
    "shows a role change, a key, a deleted project and an approval once each, with who, what and when",
    async () => {
      const startedAt = Date.now();
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      const memberName = uniqueName("Mona");
      const member = await provisionWorkspaceMember(admin, "translator", memberName);
      const { userId: memberId } = await localIds(member);

      await openMembersPage(page, admin);
      await changeMemberRole(page, member.email, "developer");
      const { keyName, secret } = await createApiKey(page, admin);
      await revokeApiKey(page, keyName);

      const deleted = await provisionNativeProjectFixture(admin, "Deleted E2E");
      const authorization = await openMembersPage(page, admin);
      const deletion = await orgRequest(
        authorization,
        admin.organizationSlug,
        "DELETE",
        `/projects/${deleted.projectId}`,
        { confirmName: deleted.projectName },
      );
      expect(deletion.status).toBe(204);

      const { project, file } = await provisionEditorFixture(admin, [
        { key: "cart", sourceText: "Your cart", text: "Votre panier", status: "needs_review" },
      ]);
      const reviewerName = uniqueName("Rita");
      const reviewer = await signInMember(page, admin, "reviewer", reviewerName);
      await openContentEditor(page, project, file.sourcePath);
      await approveTranslation(editorRow(page, "Your cart"));
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).cart?.status).toBe("approved");
      }, SAVED);

      const expected = [
        {
          eventType: "member_role_changed",
          text: entryText(ADMIN_NAME, messages.memberRoleChangedAction, fullName(memberName)),
          actorUserId: adminId,
          targetKind: "membership",
          targetId: undefined,
          payload: { memberUserId: memberId, previousRole: "translator", nextRole: "developer" },
        },
        {
          eventType: "organization_api_key_created",
          text: entryText(ADMIN_NAME, messages.organizationApiKeyCreatedAction, keyName),
          actorUserId: adminId,
          targetKind: "organization_api_key",
          targetId: undefined,
          payload: { name: keyName },
        },
        {
          eventType: "organization_api_key_revoked",
          text: entryText(ADMIN_NAME, messages.organizationApiKeyRevokedAction, keyName),
          actorUserId: adminId,
          targetKind: "organization_api_key",
          targetId: undefined,
          payload: { name: keyName },
        },
        {
          eventType: "project_deleted",
          text: entryText(ADMIN_NAME, messages.projectDeletedAction, deleted.projectName),
          actorUserId: adminId,
          targetKind: "project",
          targetId: deleted.projectId,
          payload: { name: deleted.projectName },
        },
        {
          eventType: "string_segment_approved",
          text: entryText(
            fullName(reviewerName),
            messages.stringSegmentApprovedAction,
            file.sourcePath.split("/").at(-1)!,
          ),
          actorUserId: reviewer.userId,
          targetKind: "string_segment",
          targetId: file.keyIds.cart!,
          payload: { projectId: project.projectId, targetLocale: "fr-FR" },
        },
      ] as const;

      // The key and project events go through the queue: read each once it has arrived.
      const stored = [];
      for (const { eventType, actorUserId, targetKind, targetId, payload } of expected) {
        const [event] = await waitForActivityEvents(organizationId, eventType, 1);
        expect(event).toMatchObject({ actorKind: "user", actorUserId, targetKind, payload });
        if (targetId) {
          expect(event!.targetId).toBe(targetId);
        }
        expect(event!.createdAt.getTime()).toBeGreaterThan(startedAt - CLOCK_MARGIN_MS);
        expect(event!.createdAt.getTime()).toBeLessThan(Date.now() + CLOCK_MARGIN_MS);
        expect(JSON.stringify(event!.payload)).not.toContain(secret);
        stored.push(event!);
      }

      await switchTo(page, admin);
      await openActivityLog(page, admin.organizationSlug);
      for (const [index, { text }] of expected.entries()) {
        const entry = activityEntry(page, text);
        await entry.first().waitFor({ state: "visible", timeout: 30_000 });
        expect(await entry.count(), text).toBe(1);
        expect(await entry.getByRole("time").getAttribute("datetime")).toBe(
          stored[index]!.createdAt.toISOString(),
        );
      }
      expect(await page.locator("body").innerText()).not.toContain(secret);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log
  it(
    "names the API key that made a change and its prefix, never its secret",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      const project = await provisionNativeProjectFixture(admin, "Key E2E");
      const { keyName, secret } = await createApiKey(page, admin);
      const [created] = await waitForActivityEvents(
        organizationId,
        "organization_api_key_created",
        1,
      );
      const keyPrefix = String(created!.payload.keyPrefix);
      expect(secret.startsWith(keyPrefix)).toBe(true);
      expect(keyPrefix.length).toBeLessThan(secret.length / 2);

      const deletion = await publicApiRequest(secret, `/v1/projects/${project.projectId}`, {
        method: "DELETE",
      });
      expect(deletion.status).toBe(204);
      const [event] = await waitForActivityEvents(organizationId, "project_deleted", 1);
      expect(event).toMatchObject({
        actorKind: "api_key",
        actorUserId: adminId,
        actorCredentialId: created!.targetId,
        targetId: project.projectId,
        payload: { name: project.projectName },
      });
      expect(JSON.stringify([created, event])).not.toContain(secret);

      await openActivityLog(page, admin.organizationSlug);
      const text = entryText(ADMIN_NAME, messages.projectDeletedAction, project.projectName);
      const entry = activityEntry(page, text);
      await entry.waitFor({ state: "visible", timeout: 30_000 });
      await entry
        .getByText(uiText(messages.viaApiKeyWithPrefix, { name: keyName, prefix: keyPrefix }))
        .waitFor({ state: "visible" });
      await entry.getByRole("button", { name: uiText(messages.showDetails) }).click();
      for (const detail of [keyName, keyPrefix, created!.targetId, project.projectId]) {
        await entry
          .getByRole("definition")
          .filter({ hasText: detail })
          .first()
          .waitFor({ state: "visible" });
      }
      expect(await page.locator("body").innerText()).not.toContain(secret);

      // The key's name shows only what the key did, not what its owner did in the app.
      await entry
        .getByRole("button", { name: uiText(messages.filterByApiKey, { name: keyName }) })
        .click();
      await activeActor(page, `${keyName} (${keyPrefix})`).waitFor(LOADED);
      await vi.waitFor(async () => {
        expect(await shownEntries(page)).toEqual([text]);
      }, LOADED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.filter
  it(
    "filters by event type, actor and time range, and by the actor whose name is selected",
    async () => {
      const { page, admin, organizationId } = await startAsAdmin();
      const tag = `Filter ${randomUUID().slice(0, 8)}`;
      const annaName = uniqueName("Anna");
      const benName = uniqueName("Ben");
      const anna = await localIds(await provisionWorkspaceMember(admin, "developer", annaName));
      const ben = await localIds(await provisionWorkspaceMember(admin, "developer", benName));

      const ago = (hours: number) => new Date(Date.now() - hours * HOUR_MS);
      const seeded: (SeededEntry & { by: string })[] = [
        {
          name: `${tag} hours`,
          by: fullName(annaName),
          actorUserId: anna.userId,
          createdAt: ago(2),
        },
        {
          name: `${tag} days`,
          by: fullName(benName),
          actorUserId: ben.userId,
          createdAt: ago(3 * 24),
          eventType: "project_deleted",
        },
        {
          name: `${tag} weeks`,
          by: fullName(annaName),
          actorUserId: anna.userId,
          createdAt: ago(20 * 24),
          eventType: "project_deleted",
        },
        {
          name: `${tag} months`,
          by: fullName(benName),
          actorUserId: ben.userId,
          createdAt: ago(90 * 24),
        },
      ];
      await seedActivityEntries(organizationId, seeded);
      const [hours, days, weeks, months] = seeded.map(({ name, by, eventType }) =>
        entryText(
          by,
          eventType === "project_deleted"
            ? messages.projectDeletedAction
            : messages.projectCreatedAction,
          name,
        ),
      ) as [string, string, string, string];

      await openActivityLog(page, admin.organizationSlug);
      await expectSeededEntries(page, tag, [hours, days, weeks, months]);

      for (const [range, expected] of [
        [messages.range24h, [hours]],
        [messages.range7d, [hours, days]],
        [messages.range30d, [hours, days, weeks]],
      ] as const) {
        await chooseFilter(page, uiText(messages.rangeLabel), uiText(range));
        await expectSeededEntries(page, tag, expected);
      }
      await page
        .getByRole("button", { name: `Remove ${uiText(messages.rangeLabel)} filter` })
        .click();
      await expectSeededEntries(page, tag, [hours, days, weeks, months]);

      await toggleEventType(page, "project_deleted");
      await vi.waitFor(async () => {
        expect(await shownEntries(page)).toEqual([days, weeks]);
      }, LOADED);

      // Filters add up: Anna's deletions only.
      await chooseFilter(page, uiText(messages.actorLabel), fullName(annaName));
      await vi.waitFor(async () => {
        expect(await shownEntries(page)).toEqual([weeks]);
      }, LOADED);

      await page
        .getByRole("button", { name: uiText(viewToolbarMessages.clearFilters), exact: true })
        .click();
      await toggleEventType(page, "project_deleted");
      await expectSeededEntries(page, tag, [hours, days, weeks, months]);

      // Ben's name on an entry shows only Ben's activity.
      await activityEntry(page, days)
        .getByRole("button", {
          name: uiText(messages.filterByActor, { name: fullName(benName) }),
        })
        .click();
      await activeActor(page, fullName(benName)).waitFor(LOADED);
      await vi.waitFor(async () => {
        expect(await shownEntries(page)).toEqual([days, months]);
      }, LOADED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.filter
  it(
    "loads more entries without missing one or showing one twice",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      const tag = `Page ${randomUUID().slice(0, 8)}`;
      const newest = new Date(Date.now() - HOUR_MS).toISOString();
      // Three entries at each time, 25 microseconds apart: a page always ends between entries that
      // differ only in their microseconds, or only in their ID.
      await seedActivityEntries(
        organizationId,
        Array.from({ length: PAGE_SIZE * 2 + 20 }, (_, index) => ({
          name: `${tag} #${String(index).padStart(3, "0")}`,
          actorUserId: adminId,
          createdAt: sql`${newest}::timestamptz - ${Math.floor(index / 3) * 25}::int * interval '1 microsecond'`,
        })),
      );
      const expected = (await readEntryNames(organizationId)).map((name) =>
        entryText(ADMIN_NAME, messages.projectCreatedAction, name),
      );
      expect(expected).toHaveLength(PAGE_SIZE * 2 + 20);

      await openActivityLog(page, admin.organizationSlug);
      const loadMore = showMoreButton(page);
      await loadMore.waitFor({ state: "visible", timeout: 30_000 });
      expect(await shownEntries(page)).toHaveLength(PAGE_SIZE);
      while ((await loadMore.count()) > 0) {
        const before = (await shownEntries(page)).length;
        await loadMore.click();
        await vi.waitFor(async () => {
          expect((await shownEntries(page)).length).toBeGreaterThan(before);
        }, LOADED);
      }
      await expectSeededEntries(page, tag, expected);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.closed
  it(
    "opens for a localization manager, and refuses every role below in the app and the API",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      const name = `Roles ${randomUUID().slice(0, 8)}`;
      await seedActivityEntries(organizationId, [
        { name, actorUserId: adminId, createdAt: new Date() },
      ]);
      expect(await readActivityEvents(organizationId, "project_created")).toHaveLength(1);

      const manager = await provisionWorkspaceMember(admin, "localization_manager");
      await switchTo(page, manager);
      await openActivityLog(page, admin.organizationSlug);
      await activityEntry(page, entryText(ADMIN_NAME, messages.projectCreatedAction, name)).waitFor(
        { state: "visible", timeout: 30_000 },
      );

      const refusedRoles: OrganizationMembershipRole[] = [
        "developer",
        "reviewer",
        "translator",
        "member",
      ];
      for (const role of refusedRoles) {
        const person = await provisionWorkspaceMember(admin, role);
        await switchTo(page, person);
        const authorization = await openMembersPage(page, person);
        const answer = await orgRequest(
          authorization,
          admin.organizationSlug,
          "GET",
          "/activity-logs",
        );
        expect(answer, role).toMatchObject({
          status: 403,
          body: { error: "activity_logs_read_forbidden" },
        });
        expect(JSON.stringify(answer.body), role).not.toContain(name);

        await page.goto(e2eUrl(activityLogPath(admin.organizationSlug)), {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page.waitForURL(
          (url) =>
            url.pathname === "/auth/access-denied" &&
            url.searchParams.get("reason") === "insufficient-permissions",
          { timeout: 30_000 },
        );
        await page.getByTestId("page-access-denied").waitFor({ state: "visible", timeout: 30_000 });
        expect(await page.locator("body").innerText(), role).not.toContain(name);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.closed
  it(
    "never shows another workspace's entries",
    async () => {
      const other = await startAsAdmin();
      const { page } = other;
      const otherName = uniqueName("Olga");
      const otherPerson = await localIds(
        await provisionWorkspaceMember(other.admin, "developer", otherName),
      );
      const otherEntry = `Other ${randomUUID().slice(0, 8)}`;
      await seedActivityEntries(other.organizationId, [
        { name: otherEntry, actorUserId: otherPerson.userId, createdAt: new Date() },
      ]);
      const [otherEvent] = await readActivityEvents(other.organizationId, "project_created");
      // The entry is there for its own workspace.
      await openActivityLog(page, other.admin.organizationSlug);
      await activityEntry(
        page,
        entryText(fullName(otherName), messages.projectCreatedAction, otherEntry),
      ).waitFor({ state: "visible", timeout: 30_000 });

      const own = await startAsAdmin();
      const ownEntry = `Own ${randomUUID().slice(0, 8)}`;
      await seedActivityEntries(own.organizationId, [
        { name: ownEntry, actorUserId: own.adminId, createdAt: new Date() },
      ]);
      await openActivityLog(page, own.admin.organizationSlug);
      await activityEntry(
        page,
        entryText(ADMIN_NAME, messages.projectCreatedAction, ownEntry),
      ).waitFor({ state: "visible", timeout: 30_000 });
      expect((await shownEntries(page)).join("\n")).not.toContain(otherEntry);
      await page
        .getByRole("button", { name: /^Filter/ })
        .first()
        .click();
      await page
        .getByRole("menuitem", { name: new RegExp(`^${uiText(messages.actorLabel)}`) })
        .click();
      await page.getByRole("menuitemradio").first().waitFor(LOADED);
      expect((await page.getByRole("menuitemradio").allTextContents()).join("\n")).not.toContain(
        fullName(otherName),
      );
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");

      // Nor through the API: not by the other workspace's address, nor by its actor or target.
      const authorization = await openMembersPage(page, own.admin);
      const readLog = (slug: string, query = "") =>
        orgRequest(authorization, slug, "GET", `/activity-logs${query}`);
      expect(REFUSED_STATUSES).toContain((await readLog(other.admin.organizationSlug)).status);
      for (const query of [
        `?actor=user:${otherPerson.userId}`,
        `?targetKind=project&targetId=${otherEvent!.targetId}`,
      ]) {
        expect(await readLog(own.admin.organizationSlug, query), query).toMatchObject({
          status: 200,
          body: { activityLogs: [], nextCursor: null },
        });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.exact
  it(
    "leaves no entry for a change that was refused",
    async () => {
      const { page, admin, organizationId } = await startAsAdmin();
      const project = await provisionNativeProjectFixture(admin, "Refused E2E");
      const deleteProject = (authorization: string, confirmName: string) =>
        orgRequest(
          authorization,
          admin.organizationSlug,
          "DELETE",
          `/projects/${project.projectId}`,
          { confirmName },
        );

      const translator = await provisionWorkspaceMember(admin, "translator");
      await switchTo(page, translator);
      const translatorAuthorization = await openMembersPage(page, translator);
      expect((await deleteProject(translatorAuthorization, project.projectName)).status).toBe(403);
      const promotion = await membersRequest(
        translatorAuthorization,
        admin.organizationSlug,
        "PATCH",
        `/${translator.workosUserId}`,
        { role: "admin" },
      );
      expect(promotion.status).toBe(403);
      expect(await readMembership(admin.organizationSlug, translator.email)).toMatchObject({
        role: "translator",
      });

      await switchTo(page, admin);
      const adminAuthorization = await openMembersPage(page, admin);
      expect((await deleteProject(adminAuthorization, "Another name")).status).toBe(400);
      const { keyName, secret } = await createApiKey(page, admin, ["jobs:read"]);
      const byKey = await publicApiRequest(secret, `/v1/projects/${project.projectId}`, {
        method: "DELETE",
      });
      expect(byKey.status).toBe(403);

      // The key's own entry took the same queue after the refused changes, so theirs would be
      // here by now. Not a wait for an empty queue: the other tests fill it too.
      await waitForActivityEvents(organizationId, "organization_api_key_created", 1);
      expect(await readActivityEvents(organizationId, "project_deleted")).toEqual([]);
      expect(await readActivityEvents(organizationId, "member_role_changed")).toEqual([]);

      await openActivityLog(page, admin.organizationSlug);
      await activityEntry(
        page,
        entryText(ADMIN_NAME, messages.organizationApiKeyCreatedAction, keyName),
      ).waitFor({ state: "visible", timeout: 30_000 });
      const shown = (await shownEntries(page)).join("\n");
      expect(shown).not.toContain(uiText(messages.projectDeletedAction));
      expect(shown).not.toContain(uiText(messages.memberRoleChangedAction));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.exact
  it(
    "makes one entry when the queue delivers a message twice",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      const name = `Twice ${randomUUID().slice(0, 8)}`;
      const projectId = `project_${randomUUID()}`;
      const event = {
        actorCredentialId: null,
        actorKind: "user",
        actorUserId: adminId,
        createdAt: new Date().toISOString(),
        eventType: "project_created",
        id: randomUUID(),
        organizationId,
        payload: { name, resourceId: projectId },
        targetId: projectId,
        targetKind: "project",
      };
      const message = { event, messageType: "activity_log", schemaVersion: 1 };

      await sendToWorker("activity-log", organizationId, message);
      await waitForActivityEvents(organizationId, "project_created", 1);
      // The worker accepts the second copy, so the queue does not send it again.
      expect(await deliverToWorker("activity-log", message)).toBe(true);
      const stored = await readActivityEvents(organizationId, "project_created");
      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({ id: event.id, targetId: projectId, actorUserId: adminId });

      await openActivityLog(page, admin.organizationSlug);
      const entry = activityEntry(page, entryText(ADMIN_NAME, messages.projectCreatedAction, name));
      await entry.first().waitFor({ state: "visible", timeout: 30_000 });
      expect(await entry.count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.people
  it(
    "still names a removed member in the entries by and about them",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      const removedName = uniqueName("Nora");
      const removed = await provisionWorkspaceMember(admin, "localization_manager", removedName);
      const { userId: removedId } = await localIds(removed);
      await switchTo(page, removed);
      const { keyName } = await createApiKey(page, removed);
      await waitForActivityEvents(organizationId, "organization_api_key_created", 1);

      await switchTo(page, admin);
      await openMembersPage(page, admin);
      await removeMember(page, removed.email);
      expect(await readMembership(admin.organizationSlug, removed.email)).toBeUndefined();

      const [created] = await readActivityEvents(organizationId, "organization_api_key_created");
      expect(created).toMatchObject({ actorUserId: removedId });
      const [removal] = await waitForActivityEvents(organizationId, "member_removed", 1);
      expect(removal).toMatchObject({
        actorUserId: adminId,
        payload: { memberUserId: removedId },
      });
      // Their key goes with them, and the admin who removed them is the one who revoked it.
      const [revoked] = await waitForActivityEvents(
        organizationId,
        "organization_api_key_revoked",
        1,
      );
      expect(revoked).toMatchObject({ actorUserId: adminId, payload: { name: keyName } });

      await openActivityLog(page, admin.organizationSlug);
      const byThem = entryText(
        fullName(removedName),
        messages.organizationApiKeyCreatedAction,
        keyName,
      );
      for (const text of [
        byThem,
        entryText(ADMIN_NAME, messages.memberRemovedAction, fullName(removedName)),
        entryText(ADMIN_NAME, messages.organizationApiKeyRevokedAction, keyName),
      ]) {
        const entry = activityEntry(page, text);
        await entry.first().waitFor({ state: "visible", timeout: 30_000 });
        expect(await entry.count(), text).toBe(1);
      }

      // Their activity can still be looked up by name.
      await chooseFilter(page, uiText(messages.actorLabel), fullName(removedName));
      await vi.waitFor(async () => {
        const shown = await shownEntries(page);
        expect(shown).toContain(byThem);
        expect(shown.filter((text) => !text.startsWith(fullName(removedName)))).toEqual([]);
      }, LOADED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.log.people
  it(
    "names a member whose account has no name by their email address",
    async () => {
      const { page, admin, organizationId, adminId } = await startAsAdmin();
      const nameless = await provisionWorkspaceMember(admin, "localization_manager", {
        firstName: "",
        lastName: "",
      });
      const { userId: namelessId } = await localIds(nameless);
      await switchTo(page, nameless);
      const { keyName } = await createApiKey(page, nameless);
      const [created] = await waitForActivityEvents(
        organizationId,
        "organization_api_key_created",
        1,
      );
      expect(created).toMatchObject({ actorKind: "user", actorUserId: namelessId });

      await switchTo(page, admin);
      await openMembersPage(page, admin);
      await changeMemberRole(page, nameless.email, "developer");
      const [changed] = await waitForActivityEvents(organizationId, "member_role_changed", 1);
      expect(changed).toMatchObject({
        actorUserId: adminId,
        payload: { memberUserId: namelessId, nextRole: "developer" },
      });

      await openActivityLog(page, admin.organizationSlug);
      const byThem = entryText(nameless.email, messages.organizationApiKeyCreatedAction, keyName);
      for (const text of [
        byThem,
        entryText(ADMIN_NAME, messages.memberRoleChangedAction, nameless.email),
      ]) {
        const entry = activityEntry(page, text);
        await entry.first().waitFor({ state: "visible", timeout: 30_000 });
        expect(await entry.count(), text).toBe(1);
      }

      await chooseFilter(page, uiText(messages.actorLabel), nameless.email);
      await vi.waitFor(async () => {
        const shown = await shownEntries(page);
        expect(shown).toContain(byThem);
        expect(shown.filter((text) => !text.startsWith(nameless.email))).toEqual([]);
      }, LOADED);
    },
    TEST_TIMEOUT_MS,
  );
});
