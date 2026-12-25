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
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type {
  HyperlabExperiment,
  HyperlabVariant,
} from "@/packages/hyperlab/running-experiments/experiment";

/** What can be sent for one experiment. Each resolves once the server has it, and rejects with why. */
export interface ExperimentChanges {
  update(change: {
    name?: string;
    status?: HyperlabExperiment["status"];
    timezone?: string;
    startAt?: string | null;
    endAt?: string | null;
    audienceId?: string | null;
    rolloutPercentage?: number;
  }): Promise<unknown>;
  remove(): Promise<unknown>;
  addVariant(variant: {
    key: string;
    isControl: boolean;
    rolloutPercentage: number;
    siblingRollouts?: VariantShare[];
  }): Promise<HyperlabVariant>;
  updateVariant(
    variantId: string,
    change: { key?: string; isControl?: boolean; audienceId?: string | null },
  ): Promise<unknown>;
  removeVariant(variantId: string): Promise<unknown>;
  /** Null delivers no strings with the variant. */
  setPack(variantId: string, distributionId: string | null): Promise<unknown>;
  shareTraffic(shares: VariantShare[]): Promise<unknown>;
  createFlag(key: string): Promise<HyperlabFlag>;
  addFlag(assignment: {
    flagId: string;
    variantId: string;
    enabled: boolean;
    payload?: unknown;
  }): Promise<unknown>;
  updateFlag(
    assignmentId: string,
    change: { enabled?: boolean; payload?: unknown },
  ): Promise<unknown>;
  removeFlag(assignmentId: string): Promise<unknown>;
}

type VariantShare = { variantId: string; rolloutPercentage: number };
