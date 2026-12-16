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
import { Autumn } from "autumn-js";
import { and, count, eq, ne, sql } from "drizzle-orm";

import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import {
  ensureAutumnBillingCustomer,
  isAutumnCustomerNotFoundError,
} from "@/lib/billing/autumn-customer";
import { getAutumnApiUrl, getAutumnSecretKey } from "@/lib/billing/autumn-config";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import type { DatabaseClient, DatabaseTransaction } from "@/lib/database/client";
import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";

export const workspaceResourceFeatureIds = {
  seats: autumnFeatureIds.seats,
  projects: autumnFeatureIds.projects,
  automations: autumnFeatureIds.automations,
  integrations: autumnFeatureIds.integrations,
} as const;

export type WorkspaceResourceFeatureId =
  (typeof workspaceResourceFeatureIds)[keyof typeof workspaceResourceFeatureIds];

const WORKSPACE_RESOURCE_ANALYTICS_EVENTS = {
  [workspaceResourceFeatureIds.seats]: PRODUCT_USAGE_ANALYTICS_EVENTS.seatAdded,
  [workspaceResourceFeatureIds.projects]: PRODUCT_USAGE_ANALYTICS_EVENTS.projectCreated,
  [workspaceResourceFeatureIds.automations]: PRODUCT_USAGE_ANALYTICS_EVENTS.automationCreated,
  [workspaceResourceFeatureIds.integrations]: PRODUCT_USAGE_ANALYTICS_EVENTS.integrationConnected,
} as const;

export type WorkspaceResourceLimitError =
  | {
      code: "workspace_resource_limit_reached";
      featureId: WorkspaceResourceFeatureId;
      currentUsage: number;
      requestedUsage: number;
    }
  | {
      code: "workspace_resource_limit_check_failed";
      featureId: WorkspaceResourceFeatureId;
      message: string;
    };

const AUTUMN_API_VERSION = "2.2.0";

const localFallbackLimits: Record<WorkspaceResourceFeatureId, number> = {
  [workspaceResourceFeatureIds.seats]: 1,
  [workspaceResourceFeatureIds.projects]: 1,
  [workspaceResourceFeatureIds.automations]: 0,
  [workspaceResourceFeatureIds.integrations]: 2,
};

function countValue(row: { value: number } | undefined) {
  return row?.value ?? 0;
}

async function countWorkspaceResourceUsage(input: {
  db: DatabaseClient;
  organizationId: string;
  featureId: WorkspaceResourceFeatureId;
}) {
  switch (input.featureId) {
    case workspaceResourceFeatureIds.seats: {
      const [row] = await input.db
        .select({ value: count() })
        .from(schema.organizationMemberships)
        .where(eq(schema.organizationMemberships.organizationId, input.organizationId));
      return countValue(row);
    }
    case workspaceResourceFeatureIds.projects: {
      const [row] = await input.db
        .select({ value: count() })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.isActive, true),
          ),
        );
      return countValue(row);
    }
    case workspaceResourceFeatureIds.automations: {
      const [row] = await input.db
        .select({ value: count() })
        .from(schema.workspaceAutomations)
        .where(
          and(
            eq(schema.workspaceAutomations.organizationId, input.organizationId),
            ne(schema.workspaceAutomations.status, "archived"),
          ),
        );
      return countValue(row);
    }
    case workspaceResourceFeatureIds.integrations:
      return countActiveIntegrations(input.db, input.organizationId);
  }
}

export async function getWorkspaceResourceUsage(input: {
  db?: DatabaseClient;
  organizationId: string;
}): Promise<Record<WorkspaceResourceFeatureId, number>> {
  const database = input.db ?? db;
  const [seats, projects, automations, integrations] = await Promise.all([
    countWorkspaceResourceUsage({
      db: database,
      organizationId: input.organizationId,
      featureId: workspaceResourceFeatureIds.seats,
    }),
    countWorkspaceResourceUsage({
      db: database,
      organizationId: input.organizationId,
      featureId: workspaceResourceFeatureIds.projects,
    }),
    countWorkspaceResourceUsage({
      db: database,
      organizationId: input.organizationId,
      featureId: workspaceResourceFeatureIds.automations,
    }),
    countWorkspaceResourceUsage({
      db: database,
      organizationId: input.organizationId,
      featureId: workspaceResourceFeatureIds.integrations,
    }),
  ]);

  return {
    [workspaceResourceFeatureIds.seats]: seats,
    [workspaceResourceFeatureIds.projects]: projects,
    [workspaceResourceFeatureIds.automations]: automations,
    [workspaceResourceFeatureIds.integrations]: integrations,
  };
}

async function countActiveIntegrations(database: DatabaseClient, organizationId: string) {
  const [
    [tmsCredentials],
    [githubInstallations],
    [contentfulConnections],
    [webflowConnections],
    [connectors],
  ] = await Promise.all([
    database
      .select({ value: count() })
      .from(schema.organizationExternalTmsProviderCredentials)
      .where(eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId)),
    database
      .select({ value: count() })
      .from(schema.githubInstallations)
      .where(eq(schema.githubInstallations.organizationId, organizationId)),
    database
      .select({ value: count() })
      .from(schema.contentfulConnections)
      .where(
        and(
          eq(schema.contentfulConnections.organizationId, organizationId),
          eq(schema.contentfulConnections.enabled, true),
        ),
      ),
    database
      .select({ value: count() })
      .from(schema.webflowConnections)
      .where(
        and(
          eq(schema.webflowConnections.organizationId, organizationId),
          eq(schema.webflowConnections.enabled, true),
        ),
      ),
    database
      .select({ value: count() })
      .from(schema.connectors)
      .where(
        and(
          eq(schema.connectors.organizationId, organizationId),
          eq(schema.connectors.enabled, true),
        ),
      ),
  ]);

  return (
    countValue(tmsCredentials) +
    countValue(githubInstallations) +
    countValue(contentfulConnections) +
    countValue(webflowConnections) +
    countValue(connectors)
  );
}

function formatLimitCheckError(error: unknown) {
  if (error instanceof Error) return error.message.slice(0, 500);
  return "workspace_resource_limit_check_failed";
}

async function checkAutumnWorkspaceResourceLimit(input: {
  organizationId: string;
  featureId: WorkspaceResourceFeatureId;
  requestedUsage: number;
  autumnApiKey: string;
}) {
  const autumn = new Autumn({
    secretKey: input.autumnApiKey,
    serverURL: getAutumnApiUrl(),
    xApiVersion: AUTUMN_API_VERSION,
    failOpen: false,
  });

  const runCheck = async () => {
    const response = await autumn.check({
      customerId: input.organizationId,
      featureId: input.featureId,
      requiredBalance: input.requestedUsage,
      withPreview: true,
    });

    return response.allowed;
  };

  try {
    return await runCheck();
  } catch (error) {
    if (!isAutumnCustomerNotFoundError(error)) {
      throw error;
    }

    await ensureAutumnBillingCustomer({
      organizationId: input.organizationId,
      autumnApiKey: input.autumnApiKey,
    });
    return await runCheck();
  }
}

async function lockWorkspaceResourceLimit(
  tx: DatabaseTransaction,
  organizationId: string,
  featureId: WorkspaceResourceFeatureId,
) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${[
      "workspace_resource_limit",
      organizationId,
      featureId,
    ].join(":")}, 0))`,
  );
}

async function evaluateWorkspaceResourceLimit(input: {
  db: DatabaseClient;
  organizationId: string;
  featureId: WorkspaceResourceFeatureId;
  additionalUsage?: number;
  autumnApiKey?: string;
}): Promise<Result<void, WorkspaceResourceLimitError>> {
  const additionalUsage = input.additionalUsage ?? 1;
  if (additionalUsage <= 0) return ok(undefined);
  if (process.env.NODE_ENV === "test" && input.autumnApiKey === undefined) return ok(undefined);

  const currentUsage = await countWorkspaceResourceUsage({
    db: input.db,
    organizationId: input.organizationId,
    featureId: input.featureId,
  });
  const requestedUsage = currentUsage + additionalUsage;
  const autumnApiKey = input.autumnApiKey ?? getAutumnSecretKey();

  if (!autumnApiKey) {
    const fallbackLimit = localFallbackLimits[input.featureId];
    if (requestedUsage > fallbackLimit) {
      return err({
        code: "workspace_resource_limit_reached",
        featureId: input.featureId,
        currentUsage,
        requestedUsage,
      });
    }

    return ok(undefined);
  }

  try {
    const allowed = await checkAutumnWorkspaceResourceLimit({
      organizationId: input.organizationId,
      featureId: input.featureId,
      requestedUsage,
      autumnApiKey,
    });

    if (!allowed) {
      return err({
        code: "workspace_resource_limit_reached",
        featureId: input.featureId,
        currentUsage,
        requestedUsage,
      });
    }

    return ok(undefined);
  } catch (error) {
    return err({
      code: "workspace_resource_limit_check_failed",
      featureId: input.featureId,
      message: formatLimitCheckError(error),
    });
  }
}

export async function ensureWorkspaceResourceLimitAvailable(input: {
  db?: DatabaseClient;
  organizationId: string;
  featureId: WorkspaceResourceFeatureId;
  additionalUsage?: number;
  autumnApiKey?: string;
}): Promise<Result<void, WorkspaceResourceLimitError>> {
  return evaluateWorkspaceResourceLimit({
    db: input.db ?? db,
    organizationId: input.organizationId,
    featureId: input.featureId,
    additionalUsage: input.additionalUsage,
    autumnApiKey: input.autumnApiKey,
  });
}

export async function withWorkspaceResourceLimit<T>(
  input: {
    organizationId: string;
    featureId: WorkspaceResourceFeatureId;
    additionalUsage?: number;
    autumnApiKey?: string;
    db?: DatabaseTransaction;
    analyticsSource?: string;
  },
  fn: (tx: DatabaseTransaction) => Promise<T>,
): Promise<Result<T, WorkspaceResourceLimitError>> {
  const run = async (tx: DatabaseTransaction): Promise<Result<T, WorkspaceResourceLimitError>> => {
    await lockWorkspaceResourceLimit(tx, input.organizationId, input.featureId);

    const limitResult = await evaluateWorkspaceResourceLimit({
      db: tx,
      organizationId: input.organizationId,
      featureId: input.featureId,
      additionalUsage: input.additionalUsage,
      autumnApiKey: input.autumnApiKey,
    });
    if (!limitResult.ok) return limitResult;

    const value = await fn(tx);
    const eventName = WORKSPACE_RESOURCE_ANALYTICS_EVENTS[input.featureId];
    serverAnalytics.track(eventName, {
      status: "created",
      source: input.analyticsSource ?? input.featureId,
    });
    return ok(value);
  };

  if (input.db) return run(input.db);
  return db.transaction(run);
}

export function workspaceResourceLimitMessage(featureId: WorkspaceResourceFeatureId) {
  switch (featureId) {
    case workspaceResourceFeatureIds.seats:
      return "Seat limit reached for your current plan.";
    case workspaceResourceFeatureIds.projects:
      return "Project limit reached for your current plan.";
    case workspaceResourceFeatureIds.automations:
      return "Automation limit reached for your current plan.";
    case workspaceResourceFeatureIds.integrations:
      return "Integration limit reached for your current plan.";
  }
}

export function workspaceResourceLimitErrorDetails(error: WorkspaceResourceLimitError) {
  return {
    featureId: error.featureId,
    ...(error.code === "workspace_resource_limit_reached"
      ? {
          currentUsage: error.currentUsage,
          requestedUsage: error.requestedUsage,
        }
      : {}),
  };
}
