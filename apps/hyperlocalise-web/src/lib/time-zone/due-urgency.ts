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

export type DueUrgency = "overdue" | "soon" | "upcoming";

/** The first due day people can pick. Catches a year typed one digit short. */
export const FIRST_DUE_DAY = "2000-01-01";

/** Work due within a day is due soon. */
export const DUE_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

/** How close a due date is, or null without a valid one. */
export function getDueUrgency(
  dueDate: string | null | undefined,
  now = Date.now(),
): DueUrgency | null {
  if (!dueDate) return null;
  const due = Date.parse(dueDate);
  if (Number.isNaN(due)) return null;
  if (due < now) return "overdue";
  return due - now <= DUE_SOON_WINDOW_MS ? "soon" : "upcoming";
}
