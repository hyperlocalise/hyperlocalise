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
import type { TimelineActor } from "@/components/ui/timeline";

/** Who a row of a `Timeline` names, from the actor of an activity log entry as the server sends it. */
export function activityLogTimelineActor(actor: Readonly<Record<string, unknown>>): TimelineActor {
  const name = typeof actor.displayName === "string" ? actor.displayName : "";
  switch (actor.kind) {
    case "user":
      return { kind: "user", name, userId: typeof actor.userId === "string" ? actor.userId : null };
    case "agent":
      return { kind: "agent" };
    case "api_key":
      return { kind: "api_key", name };
    default:
      return { kind: "system", name };
  }
}
