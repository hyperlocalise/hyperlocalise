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
import type { WebhookDelivery, WebhookEndpoint } from "./webhooks";

export const webhookEndpointsFixture: (WebhookEndpoint & {
  consecutiveFailures: number;
  createdAt: string;
  updatedAt: string;
})[] = [
  {
    id: "33333333-3333-4333-8333-333333333333",
    url: "https://hooks.example.com/hyperlocalise",
    description: "CI",
    eventTypes: ["job.created"],
    projectId: "proj_web",
    enabled: true,
    previousSecretExpiresAt: null,
    disabledReason: null,
    consecutiveFailures: 0,
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-01T09:00:00.000Z",
  },
  {
    id: "44444444-4444-4444-8444-444444444444",
    url: "https://status.example.com/in",
    description: null,
    eventTypes: [],
    projectId: null,
    enabled: false,
    previousSecretExpiresAt: null,
    disabledReason: "too_many_failures",
    consecutiveFailures: 20,
    createdAt: "2026-11-02T09:00:00.000Z",
    updatedAt: "2026-11-02T09:00:00.000Z",
  },
];

export const webhookDeliveriesFixture: (WebhookDelivery & {
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
})[] = [
  {
    id: "55555555-5555-4555-8555-555555555555",
    eventId: "66666666-6666-4666-8666-666666666666",
    eventType: "job.created",
    status: "failed",
    attemptCount: 8,
    lastResponseStatus: 500,
    lastError: "http_500",
    lastAttemptAt: "2026-11-03T09:00:00.000Z",
    nextAttemptAt: null,
    createdAt: "2026-11-02T09:00:00.000Z",
  },
  {
    id: "77777777-7777-4777-8777-777777777777",
    eventId: null,
    eventType: "webhook.test",
    status: "succeeded",
    attemptCount: 1,
    lastResponseStatus: 204,
    lastError: null,
    lastAttemptAt: "2026-11-03T10:00:00.000Z",
    nextAttemptAt: null,
    createdAt: "2026-11-03T10:00:00.000Z",
  },
];
