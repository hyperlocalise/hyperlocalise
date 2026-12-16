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
 * Stands in for `@/lib/billing/ai-features` in the Docker e2e image, where `next.config.ts` aliases
 * that module to this file. The real check refuses every AI feature without an Autumn key. With
 * one in `.env.e2e`, the real check runs.
 */
// Relative, because the alias would lead back to this file.
import { ensureAiFeaturesAllowed as realCheck } from "../../lib/billing/ai-features";
import { getAutumnSecretKey } from "@/lib/billing/autumn-config";
import { ok } from "@/lib/primitives/result/results";

export * from "../../lib/billing/ai-features";

export const ensureAiFeaturesAllowed: typeof realCheck = async (input) =>
  getAutumnSecretKey() ? realCheck(input) : ok(undefined);
