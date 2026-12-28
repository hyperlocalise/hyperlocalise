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
import type { VisualNodeConfig, VisualWorkflowRfNode } from "@/lib/visual-workflows/schema/types";
import {
  TaskSplitField,
  type CreateTaskConfig,
} from "@/packages/workflows/choosing-work/task-fields";

import { useWorkStepCount, useWorkWhatSources, type WorkWhatSources } from "./work-what-sources";

/** Counts what an Assign task step covers, for the field that divides it into tasks. */
export function WorkspaceTaskSplitField({
  config,
  nodes,
  organizationSlug,
  onChangeConfig,
  sources: sourcesOverride,
}: {
  config: CreateTaskConfig;
  nodes: readonly VisualWorkflowRfNode[];
  organizationSlug?: string;
  onChangeConfig: (config: VisualNodeConfig) => void;
  sources?: WorkWhatSources;
}) {
  const sources = useWorkWhatSources(sourcesOverride);
  const count = useWorkStepCount({ config, nodes, organizationSlug, sources });
  return <TaskSplitField config={config} count={count} onChangeConfig={onChangeConfig} />;
}
