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
import { env } from "@/lib/env";
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";

const CHARACTERS_PER_PRICED_UNIT = 1_000_000;

/** The environment variable with each engine's customer rate. */
const CUSTOMER_RATES = {
  lara: "LARA_CUSTOMER_USD_PER_MILLION_CHARACTERS",
  "lara-think-low": "LARA_THINK_LOW_CUSTOMER_USD_PER_MILLION_CHARACTERS",
} as const satisfies Record<LaraEngineId, keyof typeof env>;

/** What source characters cost the customer, or null when the engine has no rate set. */
export function laraCustomerCostUsd(engineId: LaraEngineId, characters: number): number | null {
  const rate = env[CUSTOMER_RATES[engineId]];
  return rate === undefined ? null : (characters * rate) / CHARACTERS_PER_PRICED_UNIT;
}
