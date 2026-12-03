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
export const WORKFLOW_LIMITS = {
  nodes: 200,
  edges: 400,
  loopItems: 100,
  steps: 1000,
  httpTimeoutMs: 30000,
  // Each durable slice runs at most one external action, so one AI node owns a whole workflow
  // step; keep this under the step function's maxDuration (~800s).
  aiTimeoutMs: 600000,
  runTimeoutMs: 7200000,
  // An execution lease is renewed while a slice runs, so it only lapses when the worker dies.
  leaseMs: 180000,
  leaseRenewIntervalMs: 60000,
  attempts: 3,
  subworkflowDepth: 8,
  // Find string context: strings per repository-agent run (one durable slice each, so a batch
  // must finish well inside the step's maxDuration), and the most strings one step looks up.
  stringContextBatchSize: 8,
  stringContextMaxKeys: 100,
  // One batch's agent run, with room for the sandbox clone and saves inside the step's limit.
  stringContextBatchTimeoutMs: 480000,
  // Strings the agent found nothing for are searched again after this, in case the code changed.
  stringContextNotFoundRetryMs: 7 * 24 * 60 * 60 * 1000,
} as const;
