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
import type { WebhookEventType } from "@/lib/outbound-webhooks/webhook-event-types";

/** An address outside that hears about changes in the workspace. */
export type WebhookEndpoint = {
  id: string;
  url: string;
  description: string | null;
  /** Empty means every job event. */
  eventTypes: WebhookEventType[];
  projectId: string | null;
  enabled: boolean;
  /** Until when deliveries are also signed with the secret the last rotation replaced. */
  previousSecretExpiresAt: string | null;
  disabledReason: string | null;
};

export type WebhookInput = {
  url: string;
  description: string | null;
  eventTypes: WebhookEventType[];
  projectId: string | null;
};

/** One message that was sent, or will be. */
export type WebhookDelivery = {
  id: string;
  /** Null for a test. */
  eventId: string | null;
  eventType: string;
  status: "pending" | "succeeded" | "failed";
  attemptCount: number;
  lastResponseStatus: number | null;
  lastError: string | null;
  createdAt: string;
};
