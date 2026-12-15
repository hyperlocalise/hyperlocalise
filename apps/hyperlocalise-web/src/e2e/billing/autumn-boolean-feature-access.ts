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
 * Stands in for `@/lib/billing/autumn-boolean-feature-access` in the Docker e2e image, where
 * `next.config.ts` aliases that module to this file. The real one ignores
 * `LOCAL_AUTUMN_FEATURES_ENABLED` in production mode, so without a paid Autumn plan the Queries,
 * Guideline and Automations pages would be closed.
 */
import type { isAutumnBooleanFeatureEnabled as realCheck } from "@/lib/billing/autumn-boolean-feature-access";

export type { AutumnBooleanFeatureId } from "@/lib/billing/autumn-boolean-feature-access";

export const isAutumnBooleanFeatureEnabled: typeof realCheck = async () =>
  process.env.LOCAL_AUTUMN_FEATURES_ENABLED === "true";
