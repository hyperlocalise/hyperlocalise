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
import { presetDates, type ReportsUrlState } from "./reports-url-state";

/** What a report is filtered by: the page's state, with what its dates are worked out from. */
export type ReportView = {
  state: ReportsUrlState;
  today: string;
  /** The day Reports started for the workspace, which "since Reports started" begins on. */
  startedDay: string | null;
};

/** The UTC days the dates filter covers, inclusive. */
export function reportDates(state: ReportsUrlState, today: string, startedDay: string | null) {
  if (state.range === "custom" && state.from && state.to) {
    return state.from <= state.to
      ? { from: state.from, to: state.to }
      : { from: state.to, to: state.from };
  }
  return presetDates(state.range === "custom" ? "28" : state.range, today, startedDay);
}
