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
/**
 * Autumn product and feature identifiers configured in the Autumn dashboard.
 * Plan IDs can change pricing in Autumn without local schema migrations.
 */

/** Subscription plan IDs (configure matching products in Autumn). */
export const autumnPlanIds = {
  /** Free / dev sandbox plan for onboarding and local testing. */
  free: "free",
  /** Paid workspace subscription plan. */
  growth: "growth",
  /** Custom enterprise subscription plan. */
  enterprise: "enterprise",
} as const;

export type AutumnPlanId = (typeof autumnPlanIds)[keyof typeof autumnPlanIds];

/**
 * Autumn feature IDs configured in the Autumn dashboard.
 * These include credit-system balances, non-consumable limits, and boolean gates.
 */
export const autumnFeatureIds = {
  /** USD-denominated AI credit system; token pricing is resolved by Autumn. */
  aiTokens: "ai_tokens",
  translationJobs: "translation_jobs",
  agentRuns: "agent_runs",
  seats: "seats",
  projects: "projects",
  /** Allocated automation quota; also the plan gate for Automations nav and pages. */
  automations: "automations",
  integrations: "integrations",
  aiFeatures: "ai_features",
  /** Automation Workflow canvas and visual workflow APIs. */
  automationWorkflow: "automation_workflow",
  /** Workspace and project Queries / issue sheet surfaces. */
  queriesBoard: "queries-board",
  /** Boolean gate for guideline documents, recall, and knowledge surfaces. */
  guidelines: "guidelines",
  /** Consumable allowance for per-segment CAT / MCP guideline format checks (go-svc). */
  guidelineChecks: "guideline_checks",
  /** How many days of activity show. A plan without it shows everything. */
  activityLogHistoryDays: "activity_log_history_days",
  /** Boolean gate for exporting the activity log to a file (go-svc). */
  activityLogExport: "activity_log_export",
} as const;

export type AutumnFeatureId = (typeof autumnFeatureIds)[keyof typeof autumnFeatureIds];

/**
 * Locally tracked usage event feature IDs.
 * These must match `usage_events.feature_id` until the enum is migrated.
 */
export const usageFeatureIds = {
  translationJobs: autumnFeatureIds.translationJobs,
  agentRuns: autumnFeatureIds.agentRuns,
  aiTokens: autumnFeatureIds.aiTokens,
} as const;

export type UsageFeatureId = (typeof usageFeatureIds)[keyof typeof usageFeatureIds];

/** Customer-facing balances shown on the billing settings usage panel. */
export const billingBalanceFeatureIds = [
  autumnFeatureIds.aiTokens,
  usageFeatureIds.translationJobs,
  usageFeatureIds.agentRuns,
  autumnFeatureIds.seats,
  autumnFeatureIds.projects,
  autumnFeatureIds.automations,
  autumnFeatureIds.integrations,
] as const satisfies readonly AutumnFeatureId[];
