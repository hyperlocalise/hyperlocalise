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

import type {
  ActivityLogEventInput,
  ActivityPayloadByEventType,
  ActivityTargetKindByEventType,
  ConfigurationActivityEventType,
} from "./activity-log-contract";
import { enqueueActivityLogEvent } from "./activity-log-writer";
import type { ActivityActor } from "./file-segment-events";

/**
 * Records a workspace configuration change: webhook endpoints, CDN destinations, over-the-air
 * distributions and TMS agent automation settings. Payloads carry ids and field names only, never
 * URLs, secrets or tokens.
 */
export async function enqueueConfigurationActivity<
  EventType extends ConfigurationActivityEventType,
>(
  input: ActivityActor & {
    eventType: EventType;
    organizationId: string;
    payload: ActivityPayloadByEventType[EventType];
    targetId: string;
    targetKind: ActivityTargetKindByEventType[EventType];
  },
) {
  return enqueueActivityLogEvent({
    actorCredentialId: input.actorCredentialId,
    actorKind: input.actorKind,
    actorUserId: input.actorUserId,
    eventType: input.eventType,
    organizationId: input.organizationId,
    payload: input.payload,
    targetId: input.targetId,
    targetKind: input.targetKind,
  } as ActivityLogEventInput);
}

/** Names the fields an update body set, so the log says what changed without the values. */
export function changedFieldNames(body: Record<string, unknown>): string[] {
  return Object.keys(body)
    .filter((key) => body[key] !== undefined)
    .sort();
}
