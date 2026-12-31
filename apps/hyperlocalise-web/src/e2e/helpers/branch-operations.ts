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
import { and, eq, sql } from "drizzle-orm";
import type { Locator } from "playwright";
import { expect, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import type { branchesPageMessages } from "@/packages/projects/managing-branches/branches-page.messages";

import { BACKGROUND_WORK } from "./public-api";
import { uiText } from "./ui-text";

/** The worker that creates, syncs and merges branches. */
export const BRANCH_WORKER = "operations";

const UI_TIMEOUT_MS = 30_000;

export type BranchOperationType = "branch.create" | "branch.sync" | "branch.merge";

/** A project's operations of one type, and how each one stands. */
export function readBranchOperations(projectId: string, type: BranchOperationType) {
  const { operations } = schema;
  return db
    .select({ status: operations.status, attempts: operations.attempts })
    .from(operations)
    .where(and(eq(operations.projectId, projectId), eq(operations.type, type)));
}

/** Waits until a dialog says each of these: what is going on, and later what people can do. */
export async function expectWaiting(
  dialog: Locator,
  ...texts: Array<(typeof branchesPageMessages)[keyof typeof branchesPageMessages]>
) {
  for (const message of texts) {
    await dialog
      .getByRole("status")
      .filter({ hasText: uiText(message) })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  }
}

/**
 * Stops the worker half way: runs `start`, and once the worker waits to change the branch's own
 * row, which a sync and a merge do after they have written the strings, ends its connection to the
 * database. The worker can't get past that row again until `meanwhile` has run.
 */
export async function loseDatabaseHalfway(
  projectId: string,
  branchName: string,
  { start, meanwhile }: { start: () => Promise<unknown>; meanwhile: () => Promise<void> },
) {
  const { projectBranches: branches } = schema;
  await db.transaction(async (tx) => {
    const held = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.projectId, projectId), eq(branches.name, branchName)))
      .for("no key update");
    expect(held).toHaveLength(1);
    const self = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    const { pid } = self.rows[0]!;
    await start();
    await vi.waitFor(async () => {
      const stopped = await db.execute(
        sql`select pg_terminate_backend(pid) from pg_stat_activity where ${pid}::int = any(pg_blocking_pids(pid))`,
      );
      expect(stopped.rows).toHaveLength(1);
    }, BACKGROUND_WORK);
    await meanwhile();
  });
}
