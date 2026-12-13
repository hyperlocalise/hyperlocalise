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
import {
  CONTENT_CHANGE_EVENT_TYPES,
  type ContentChangeEventType,
} from "@/lib/content-change-events/content-change-events-contract";
import {
  isJobChangeEventType,
  JOB_CHANGE_EVENT_TYPES,
  type JobChangeEventType,
} from "@/lib/job-change-events/job-change-events-contract";

/**
 * Every event an endpoint can subscribe to. Keep in step with `EventTypes` in
 * `internal/webhookendpoint/webhookendpoint.go`.
 */
export const WEBHOOK_EVENT_TYPES = [
  ...JOB_CHANGE_EVENT_TYPES,
  ...CONTENT_CHANGE_EVENT_TYPES,
] as const;

export type WebhookEventType = JobChangeEventType | ContentChangeEventType;

/**
 * Whether an endpoint subscribed to `eventTypes` gets `type`. An empty list means every job
 * event, as it did before content events existed; content events go only to endpoints that list
 * them, so turning them on never floods an existing endpoint.
 */
export function webhookEventTypesInclude(eventTypes: readonly string[], type: string): boolean {
  return eventTypes.length === 0 ? isJobChangeEventType(type) : eventTypes.includes(type);
}
