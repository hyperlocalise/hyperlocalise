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

import { afterEach, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { readPastAutomationCost } from "./past-automation-cost";

const fixture = createProjectTestFixture();
const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

type Run = { daysAgo: number; charges: Array<string | null> };

async function automationWith(runs: Run[], ageDays = 60) {
  const { organization } = await fixture.createStoredProjectFixture();
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: organization.id,
      name: "Weekly check",
      instructions: "Check the copy.",
      createdAt: daysAgo(ageDays),
    })
    .returning();
  for (const run of runs) {
    const [stored] = await db
      .insert(schema.workspaceAutomationRuns)
      .values({
        organizationId: organization.id,
        automationId: automation!.id,
        triggerSource: "manual",
        createdAt: daysAgo(run.daysAgo),
      })
      .returning();
    if (run.charges.length === 0) continue;
    await db.insert(schema.usageEvents).values(
      run.charges.map((amountUsd) => ({
        organizationId: organization.id,
        featureId: "ai_tokens" as const,
        status: amountUsd ? ("tracking_succeeded" as const) : ("reserved" as const),
        operationKey: `workspace-automation:${stored!.id}:${randomUUID()}:ai_tokens`,
        amountUsd,
        credentialSource: "gateway",
        source: "workspace_automation",
        createdAt: daysAgo(run.daysAgo),
      })),
    );
  }
  return { organizationId: organization.id, automationId: automation!.id };
}

describe("readPastAutomationCost", () => {
  afterEach(() => fixture.cleanup());

  it("adds up the charges of each run and averages the runs", async () => {
    const automation = await automationWith([
      { daysAgo: 1, charges: ["0.30", "0.10"] },
      { daysAgo: 2, charges: ["0.20"] },
      { daysAgo: 3, charges: [] },
    ]);

    const cost = await readPastAutomationCost(automation);
    expect(cost.runUsd).toBeCloseTo(0.3);
    expect(cost).toMatchObject({ runs: 2, runsPerMonth: 2 });
  });

  it("leaves a run out of the average while a charge of it is not priced yet", async () => {
    const automation = await automationWith([
      { daysAgo: 1, charges: ["9", null] },
      { daysAgo: 2, charges: ["0.20"] },
    ]);

    const cost = await readPastAutomationCost(automation);
    expect(cost.runUsd).toBeCloseTo(0.2);
    expect(cost).toMatchObject({ runs: 1, runsPerMonth: 2 });
  });

  it("averages only the last ten runs", async () => {
    const automation = await automationWith([
      ...Array.from({ length: 10 }, (_, day) => ({ daysAgo: day + 1, charges: ["0.10"] })),
      { daysAgo: 20, charges: ["50"] },
    ]);

    const cost = await readPastAutomationCost(automation);
    expect(cost.runUsd).toBeCloseTo(0.1);
    expect(cost.runs).toBe(10);
  });

  it("scales a month up from a younger automation, and says nothing in its first week", async () => {
    const runs = [
      { daysAgo: 1, charges: ["0.10"] },
      { daysAgo: 2, charges: ["0.10"] },
    ];

    const younger = await readPastAutomationCost(await automationWith(runs, 15));
    expect(younger.runsPerMonth).toBeCloseTo(4, 1);
    expect((await readPastAutomationCost(await automationWith(runs, 3))).runsPerMonth).toBeNull();
  });

  it("knows no cost before the first charged run", async () => {
    const automation = await automationWith([]);
    expect(await readPastAutomationCost(automation)).toMatchObject({ runUsd: null, runs: 0 });
  });
});
