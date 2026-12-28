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
  managedMachineTranslationEngines,
  type ManagedMachineTranslationChoice,
} from "@/lib/providers/shared/model-preferences";

export type LaraEngineId = ManagedMachineTranslationChoice["id"];
/** How long Lara Think reasons. Each effort has its own price, so each has its own line item. */
export type LaraReasoningEffort = "low" | "medium" | "high";

type LaraEngine = {
  /** Set for Lara Think. */
  reasoningEffort: LaraReasoningEffort | null;
  /** What its source characters are billed as, from `proto/billing/v1/line-items.json`. */
  lineItemId: string;
};

/**
 * What each of Lara's engines asks of Lara and is billed as. The effort is part of the id, so a
 * saved choice never changes price. To offer another effort, add it here, to
 * `managedMachineTranslationEngines`, to the line items, to its customer rate in
 * `lara-customer-rate.ts` and to `reportingLaraLineItems` in go-svc's reports.
 */
export const laraEngines: Record<LaraEngineId, LaraEngine> = {
  lara: { reasoningEffort: null, lineItemId: "mt.lara.characters" },
  "lara-think-low": { reasoningEffort: "low", lineItemId: "mt.lara_think.low.characters" },
};

export const laraEngineIds = managedMachineTranslationEngines.map((engine) => engine.id);

/** Whether an engine is Lara Think, which is slower and costs more. */
export function isLaraThink(engineId: LaraEngineId): boolean {
  return laraEngines[engineId].reasoningEffort !== null;
}

/** How jobs, provenance, usage and the activity log name an engine: a gateway model id's form. */
export function laraModelId(engineId: LaraEngineId): string {
  return `lara/${engineId}`;
}
