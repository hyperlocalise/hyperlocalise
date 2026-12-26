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
  SignInSetup,
  SignInStep,
} from "@/packages/workspace/setting-up-sign-in/sign-in-setup";
import type { WebhookDeliverySummary } from "@/lib/outbound-webhooks/webhook-endpoints";
import type { WebhookEventType } from "@/lib/outbound-webhooks/webhook-event-types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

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
  consecutiveFailures: number;
  createdAt: string;
  updatedAt: string;
};

export type WebhookEndpointCreateInput = {
  url: string;
  description?: string | null;
  eventTypes?: WebhookEventType[];
  projectId?: string | null;
};

export type WebhookEndpointUpdateInput = Partial<WebhookEndpointCreateInput> & {
  enabled?: boolean;
};

export type CdnDestination = {
  id: string;
  name: string;
  bucket: string;
  region: string;
  endpoint: string | null;
  publicBaseUrl: string;
  usePathStyle: boolean;
  maskedSecretSuffix: string;
  validationStatus: string;
  validationMessage: string | null;
  lastValidatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Distributions that publish here now. They block removal. Absent from create and update. */
  activeDistributionCount?: number;
  /** Revoked distributions. Removal detaches them and keeps their history. */
  revokedDistributionCount?: number;
};

export type CdnDestinationUsage = {
  distributions: {
    id: string;
    name: string;
    projectId: string;
    projectName: string;
    revokedAt: string | null;
    lastReleaseSequence: number | null;
    lastReleasedAt: string | null;
    publicHash: string;
    /** Draft and active experiments that deliver this distribution. */
    experimentNames: string[];
  }[];
  /** Old copies in the bucket that only this saved connection can delete. */
  leftoverLocationCount: number;
};

export type CdnDestinationCreateInput = {
  name: string;
  bucket: string;
  region: string;
  endpoint?: string | null;
  publicBaseUrl: string;
  usePathStyle?: boolean;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string | null;
};

/** Only the fields to change. Keys left out stay as they are. */
export type CdnDestinationUpdateInput = Partial<CdnDestinationCreateInput>;

/**
 * Webhook endpoints (`apps/go-svc/settings-webhooks.go`), CDN buckets (`settings-cdn.go`) and company
 * sign-in (`settings-sign-in.go`).
 */
export class GoSvcSettingsApi {
  constructor(private readonly request: GoSvcRequest) {}

  async getSignInSetup(
    organizationSlug: string,
    options: GoSvcRequestOptions = {},
  ): Promise<SignInSetup> {
    const body = await this.request.json<{ signIn: SignInSetup }>(
      orgPath(organizationSlug, "sign-in"),
      options,
    );
    return body.signIn;
  }

  /** The address of the setup page for one step. It works for five minutes. */
  async createSignInPortalLink(
    organizationSlug: string,
    step: SignInStep,
    options: GoSvcRequestOptions = {},
  ): Promise<string> {
    const body = await this.request.json<{ url: string }>(
      orgPath(organizationSlug, "sign-in", "portal-link"),
      { ...options, method: "POST", body: { step } },
    );
    return body.url;
  }

  async listWebhookEndpoints(
    organizationSlug: string,
    options: GoSvcRequestOptions = {},
  ): Promise<WebhookEndpoint[]> {
    const body = await this.request.json<{ webhookEndpoints: WebhookEndpoint[] }>(
      orgPath(organizationSlug, "webhook-endpoints"),
      options,
    );
    return body.webhookEndpoints;
  }

  /** The answer holds the only copy of the signing secret. */
  createWebhookEndpoint(
    organizationSlug: string,
    input: WebhookEndpointCreateInput,
    options: GoSvcRequestOptions = {},
  ): Promise<{ webhookEndpoint: WebhookEndpoint; secret: string }> {
    return this.request.json(orgPath(organizationSlug, "webhook-endpoints"), {
      ...options,
      method: "POST",
      body: input,
    });
  }

  async updateWebhookEndpoint(
    organizationSlug: string,
    endpointId: string,
    input: WebhookEndpointUpdateInput,
    options: GoSvcRequestOptions = {},
  ): Promise<WebhookEndpoint> {
    const body = await this.request.json<{ webhookEndpoint: WebhookEndpoint }>(
      orgPath(organizationSlug, "webhook-endpoints", endpointId),
      { ...options, method: "PATCH", body: input },
    );
    return body.webhookEndpoint;
  }

  deleteWebhookEndpoint(
    organizationSlug: string,
    endpointId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<void> {
    return this.request.empty(orgPath(organizationSlug, "webhook-endpoints", endpointId), {
      ...options,
      method: "DELETE",
    });
  }

  /** Without `gracePeriodSeconds` the old secret keeps signing deliveries for a day. */
  rotateWebhookSecret(
    organizationSlug: string,
    endpointId: string,
    input: { gracePeriodSeconds?: number } = {},
    options: GoSvcRequestOptions = {},
  ): Promise<{ secret: string; previousSecretExpiresAt: string | null }> {
    return this.request.json(
      orgPath(organizationSlug, "webhook-endpoints", endpointId, "rotate-secret"),
      { ...options, method: "POST", body: input },
    );
  }

  async listWebhookDeliveries(
    organizationSlug: string,
    endpointId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<WebhookDeliverySummary[]> {
    const body = await this.request.json<{ webhookDeliveries: WebhookDeliverySummary[] }>(
      orgPath(organizationSlug, "webhook-endpoints", endpointId, "deliveries"),
      options,
    );
    return body.webhookDeliveries;
  }

  async redeliverWebhookDelivery(
    organizationSlug: string,
    endpointId: string,
    deliveryId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<WebhookDeliverySummary> {
    const body = await this.request.json<{ webhookDelivery: WebhookDeliverySummary }>(
      orgPath(
        organizationSlug,
        "webhook-endpoints",
        endpointId,
        "deliveries",
        deliveryId,
        "redeliver",
      ),
      { ...options, method: "POST" },
    );
    return body.webhookDelivery;
  }

  async listCdnDestinations(
    organizationSlug: string,
    options: GoSvcRequestOptions = {},
  ): Promise<CdnDestination[]> {
    const body = await this.request.json<{ destinations: CdnDestination[] }>(
      orgPath(organizationSlug, "cdn-destinations"),
      options,
    );
    return body.destinations;
  }

  async createCdnDestination(
    organizationSlug: string,
    input: CdnDestinationCreateInput,
    options: GoSvcRequestOptions = {},
  ): Promise<CdnDestination> {
    const body = await this.request.json<{ destination: CdnDestination }>(
      orgPath(organizationSlug, "cdn-destinations"),
      { ...options, method: "POST", body: input },
    );
    return body.destination;
  }

  async updateCdnDestination(
    organizationSlug: string,
    destinationId: string,
    input: CdnDestinationUpdateInput,
    options: GoSvcRequestOptions = {},
  ): Promise<CdnDestination> {
    const body = await this.request.json<{ destination: CdnDestination }>(
      orgPath(organizationSlug, "cdn-destinations", destinationId),
      { ...options, method: "PATCH", body: input },
    );
    return body.destination;
  }

  /** Checks the bucket with the saved credentials. Rejects with `destination_probe_failed`. */
  async testCdnDestination(
    organizationSlug: string,
    destinationId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<CdnDestination> {
    const body = await this.request.json<{ destination: CdnDestination }>(
      orgPath(organizationSlug, "cdn-destinations", destinationId, "test"),
      { ...options, method: "POST" },
    );
    return body.destination;
  }

  async getCdnDestinationUsage(
    organizationSlug: string,
    destinationId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<CdnDestinationUsage> {
    const body = await this.request.json<{ usage: CdnDestinationUsage }>(
      orgPath(organizationSlug, "cdn-destinations", destinationId, "usage"),
      options,
    );
    return body.usage;
  }

  deleteCdnDestination(
    organizationSlug: string,
    destinationId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<void> {
    return this.request.empty(orgPath(organizationSlug, "cdn-destinations", destinationId), {
      ...options,
      method: "DELETE",
    });
  }
}
