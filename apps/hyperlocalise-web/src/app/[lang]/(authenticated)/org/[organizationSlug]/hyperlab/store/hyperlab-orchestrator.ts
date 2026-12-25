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
  HyperlabExperiment,
  HyperlabFlag,
  HyperlabFlagConfig,
  HyperlabVariant,
} from "../_components/hyperlab-api";
import { HyperlabAudienceStore } from "@/packages/hyperlab/building-audiences/audience-store";
import { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import { HyperlabFlagStore } from "@/packages/hyperlab/editing-flags/flag-store";
import { HyperlabUiStore } from "./hyperlab-ui-store";

export class HyperlabWorkspaceOrchestrator {
  readonly flag = new HyperlabFlagStore();
  readonly audience = new HyperlabAudienceStore();
  readonly experiment = new HyperlabExperimentStore();
  readonly ui = new HyperlabUiStore();

  ingestFlag(flag: HyperlabFlag, config: HyperlabFlagConfig) {
    this.flag.applyServer(flag, config);
  }

  ingestExperiment(experiment: HyperlabExperiment, variants: HyperlabVariant[]) {
    this.experiment.applyServer(experiment, variants);
  }

  clear() {
    this.flag.clear();
    this.audience.clear();
    this.experiment.clear();
    this.ui.clear();
  }
}

export function createHyperlabWorkspace() {
  return new HyperlabWorkspaceOrchestrator();
}
