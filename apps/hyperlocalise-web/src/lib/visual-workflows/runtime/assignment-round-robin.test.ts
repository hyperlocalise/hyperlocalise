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

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { syncWorkosIdentity } from "@/api/auth/workos-sync";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";

import { createVisualWorkflow } from "../visual-workflows";
import { runPickAssigneeAction, takeRoundRobinTurn } from "./assignment-actions";

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

describe("takeRoundRobinTurn", () => {
  it("returns the assignee stored for a step key after a later run moved the cursor", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const { organization } = await syncWorkosIdentity(db, identity);
    const created = await createVisualWorkflow({
      organizationId: organization.id,
      name: "Round robin",
    });
    if (isErr(created)) {
      throw new Error(created.error.code);
    }

    const turn = {
      visualWorkflowId: created.value.id,
      nodeId: "pick",
      ruleId: "fallback",
      pool: ["a", "b", "c"],
    };

    const first = await takeRoundRobinTurn({ ...turn, stepKey: "run-a/pick/0" });
    const second = await takeRoundRobinTurn({ ...turn, stepKey: "run-b/pick/0" });
    const retried = await takeRoundRobinTurn({ ...turn, stepKey: "run-a/pick/0" });
    const third = await takeRoundRobinTurn({ ...turn, stepKey: "run-c/pick/0" });

    expect(first).toBe("a");
    expect(second).toBe("b");
    expect(retried).toBe("a");
    expect(third).toBe("c");
  });
});

describe("Pick assignee and people who are away", () => {
  it("skips them, and picks one of them when everyone is away", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const { organization } = await syncWorkosIdentity(db, identity);
    const people: { id: string; workosUserId: string }[] = [];
    for (let person = 0; person < 2; person += 1) {
      const { user } = await syncWorkosIdentity(
        db,
        fixture.createWorkosIdentityForOrganization(identity.organization, "translator"),
      );
      people.push(user);
    }
    const [ana, ben] = people as [(typeof people)[number], (typeof people)[number]];
    const pick = async (now: string) => {
      const result = await runPickAssigneeAction({
        organizationId: organization.id,
        nodeId: "pick",
        locale: "fr",
        jobType: "",
        size: "",
        dueAt: "",
        rules: [],
        fallbackAssigneeIds: [ana.workosUserId, ben.workosUserId],
        strategy: "first",
        now: new Date(now),
      });
      return result.ok ? result.output.assigneeId : result;
    };
    const away = (userId: string, startsOn: string, endsOn: string) =>
      db
        .insert(schema.userAvailabilityPeriods)
        .values({ userId, kind: "away", startsOn, endsOn, timezone: "Australia/Sydney" });

    await away(ana.id, "2026-12-28", "2026-12-30");
    // In Sydney it is the 28th from 13:00 UTC on the 27th, and the 31st from 13:00 on the 30th.
    expect(await pick("2026-12-27T12:00:00Z")).toBe(ana.workosUserId);
    expect(await pick("2026-12-27T14:00:00Z")).toBe(ben.workosUserId);
    expect(await pick("2026-12-30T14:00:00Z")).toBe(ana.workosUserId);

    await away(ben.id, "2026-12-29", "2026-12-29");
    expect(await pick("2026-12-29T02:00:00Z")).toBe(ana.workosUserId);
  });
});
