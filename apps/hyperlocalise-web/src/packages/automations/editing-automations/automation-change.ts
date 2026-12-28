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

/** Who made a change to an automation. */
export type ChangeOrigin = "user" | "assistant" | "system";

/** The part of an automation that an edit belongs to, for naming it. */
export type AutomationChangeGroup =
  | "name"
  | "instructions"
  | "status"
  | "model"
  | "project"
  | "trigger"
  | "schedule"
  | "skills"
  | "tools"
  | "sync"
  | "settings";

/** What one undo step changed. */
export type AutomationChange =
  | { kind: "edit"; group: AutomationChangeGroup }
  | { kind: "discard" | "reload" | "assistant" };

/** A step that can be undone or redone, named after its change. */
export type AutomationUndoStep = { description: AutomationChange | null };
