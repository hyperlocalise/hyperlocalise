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
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { runGlossaryProposalSweep } from "./glossary-proposal-notifications";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

type Role = "admin" | "localization_manager" | "translator";

async function setup() {
  const { identity, organization, user: owner } = await fixture.createStoredProjectFixture();
  const organizationId = organization.id;
  await db
    .update(schema.organizationMemberships)
    .set({ role: "translator" })
    .where(eq(schema.organizationMemberships.userId, owner.id));

  async function member(role: Role) {
    const { user } = await fixture.createLocalWorkosIdentity(
      fixture.createWorkosIdentityForOrganization(identity.organization, role),
    );
    return user.id;
  }

  async function addGlossary(name: string) {
    const [added] = await db
      .insert(schema.glossaries)
      .values({ organizationId, name, sourceLocale: "en" })
      .returning({ id: schema.glossaries.id });
    return added!.id;
  }
  const glossaryId = await addGlossary("Product terms");
  let proposals = 0;

  /** Proposes a new concept with its French term, as go-svc stores it: one row of the queue. */
  async function propose(createdByUserId: string, toGlossaryId = glossaryId) {
    proposals += 1;
    const createdAt = new Date(Date.now() - 60_000 + proposals * 1000);
    const term = `Term ${proposals}`;
    const [concept] = await db
      .insert(schema.glossaryConcepts)
      .values({ glossaryId: toGlossaryId, primaryTerm: term, reviewStatus: "proposed" })
      .returning({ id: schema.glossaryConcepts.id });
    const terms = await db
      .insert(schema.glossaryTerms)
      .values(
        ["en", "fr"].map((locale) => ({
          glossaryId: toGlossaryId,
          conceptId: concept!.id,
          locale,
          term,
          sourceTerm: term,
          targetTerm: term,
          reviewStatus: "proposed",
          proposalSource: "contributor",
          createdByUserId,
          createdAt,
        })),
      )
      .returning({ id: schema.glossaryTerms.id });
    return { conceptId: concept!.id, termIds: terms.map(({ id }) => id) };
  }

  async function approve({ conceptId }: { conceptId: string }) {
    await db
      .update(schema.glossaryConcepts)
      .set({ reviewStatus: "approved" })
      .where(eq(schema.glossaryConcepts.id, conceptId));
    await db
      .update(schema.glossaryTerms)
      .set({ reviewStatus: "approved" })
      .where(eq(schema.glossaryTerms.conceptId, conceptId));
  }

  const notifications = () =>
    db
      .select()
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.organizationId, organizationId))
      .orderBy(schema.issueNotifications.createdAt);
  const readAll = () =>
    db
      .update(schema.issueNotifications)
      .set({ readAt: new Date() })
      .where(eq(schema.issueNotifications.organizationId, organizationId));

  return {
    glossaryId,
    addGlossary,
    translatorId: owner.id,
    member,
    propose,
    approve,
    notifications,
    readAll,
  };
}

describe("runGlossaryProposalSweep", () => {
  it("keeps one unread notification, with the number that waits, until nothing does", async () => {
    const { glossaryId, translatorId, member, propose, approve, notifications } = await setup();
    const manager = await member("localization_manager");
    const first = await propose(translatorId);
    await runGlossaryProposalSweep();
    const second = await propose(translatorId);
    await runGlossaryProposalSweep();

    const told = await notifications();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      type: "glossary_proposals_waiting",
      recipientUserId: manager,
      glossaryId,
      readAt: null,
      payload: { issueTitle: "Product terms", glossaryId, proposalCount: 2 },
    });

    await approve(first);
    await runGlossaryProposalSweep();
    expect((await notifications())[0]!.payload.proposalCount).toBe(1);

    await approve(second);
    await runGlossaryProposalSweep();
    const [settled, ...others] = await notifications();
    expect(others).toEqual([]);
    expect(settled!.readAt).not.toBeNull();
  });

  it("keeps each glossary's notification for each reviewer up to date at once", async () => {
    const { glossaryId, addGlossary, member, propose, approve, notifications } = await setup();
    const [first, second] = [await member("admin"), await member("localization_manager")];
    const [names, done] = [await addGlossary("Names"), await addGlossary("Done")];
    await propose(first, glossaryId);
    await propose(second, glossaryId);
    await propose(second, names);
    const settled = await propose(second, done);
    await runGlossaryProposalSweep();

    await propose(first, glossaryId);
    await approve(settled);
    await runGlossaryProposalSweep();
    const told = (await notifications()).map((row) => ({
      about: [row.glossaryId, row.recipientUserId],
      count: row.payload.proposalCount,
      read: row.readAt !== null,
    }));
    expect(told).toHaveLength(4);
    expect(told).toEqual(
      expect.arrayContaining([
        { about: [glossaryId, first], count: 3, read: false },
        { about: [glossaryId, second], count: 3, read: false },
        { about: [names, first], count: 1, read: false },
        { about: [done, first], count: 1, read: true },
      ]),
    );
  });

  it("tells a reviewer who read it again only when someone proposes more", async () => {
    const { translatorId, member, propose, notifications, readAll } = await setup();
    await member("admin");
    await propose(translatorId);
    await runGlossaryProposalSweep();
    await readAll();
    await runGlossaryProposalSweep();
    expect(await notifications()).toHaveLength(1);

    await propose(translatorId);
    await runGlossaryProposalSweep();
    const unread = (await notifications()).filter(({ readAt }) => !readAt);
    expect(unread.map(({ payload }) => payload.proposalCount)).toEqual([2]);
  });

  it("does not tell a reviewer of their own proposal", async () => {
    const { member, propose, notifications } = await setup();
    const proposer = await member("admin");
    const other = await member("admin");
    await propose(proposer);

    await runGlossaryProposalSweep();
    expect((await notifications()).map((row) => row.recipientUserId)).toEqual([other]);
  });
});
