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
import { useState } from "react";

import { workStepProjectId, workStepScope } from "@/packages/workflows/choosing-work/work-scope";
import { WorkWhatLine, type WorkWhatPart } from "@/packages/workflows/choosing-work/work-what-line";
import type {
  VisualNodeConfig,
  VisualWorkflowRfEdge,
  VisualWorkflowRfNode,
} from "@/lib/visual-workflows/schema/types";

import {
  useLanguageGroups,
  useProjectLanguages,
  useWorkFileOptions,
  useWorkStepCount,
  useWorkWhatSources,
  type WorkWhatSources,
} from "./work-what-sources";
import { WorkspaceLanguageGroupsDialog } from "./workspace-language-groups-dialog";

/** Loads what the What line of a step shows: its count, and the project's files and languages. */
export function WorkspaceWorkWhatLine({
  node,
  nodes,
  edges,
  organizationSlug,
  stepTitle,
  invalid,
  onChangeConfig,
  sources: sourcesOverride,
}: {
  node: VisualWorkflowRfNode;
  nodes: readonly VisualWorkflowRfNode[];
  edges: readonly VisualWorkflowRfEdge[];
  organizationSlug?: string;
  stepTitle: (nodeId: string) => string;
  invalid?: boolean;
  onChangeConfig: (config: VisualNodeConfig) => void;
  sources?: WorkWhatSources;
}) {
  const sources = useWorkWhatSources(sourcesOverride);
  const [openPart, setOpenPart] = useState<WorkWhatPart | null>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const config = node.data.config;
  const scope = workStepScope(config);
  const projectId = workStepProjectId(config, nodes);
  const hasProject = Boolean(organizationSlug && projectId);
  const groupsQuery = useLanguageGroups(organizationSlug, sources);
  const filesQuery = useWorkFileOptions(
    organizationSlug,
    projectId,
    sources,
    scope?.files.mode === "picked",
  );
  const languagesQuery = useProjectLanguages(
    organizationSlug,
    projectId,
    sources,
    openPart === "languages" &&
      (scope?.languages.mode === "only" || scope?.languages.mode === "except"),
  );
  const count = useWorkStepCount({ config, nodes, organizationSlug, sources });

  return (
    <>
      <WorkWhatLine
        node={node}
        nodes={nodes}
        edges={edges}
        stepTitle={stepTitle}
        invalid={invalid}
        onChangeConfig={onChangeConfig}
        openPart={openPart}
        onOpenPartChange={setOpenPart}
        count={count}
        groups={{
          value: groupsQuery.data,
          loading: groupsQuery.isPending && Boolean(organizationSlug),
        }}
        fileOptions={{ value: filesQuery.data, loading: filesQuery.isPending }}
        projectLanguages={{
          value: languagesQuery.data,
          loading: hasProject && languagesQuery.isPending,
        }}
        onManageGroups={
          organizationSlug
            ? () => {
                setOpenPart(null);
                setGroupsOpen(true);
              }
            : undefined
        }
      />
      {organizationSlug && scope ? (
        <WorkspaceLanguageGroupsDialog
          open={groupsOpen}
          onOpenChange={setGroupsOpen}
          organizationSlug={organizationSlug}
          sources={sources}
        />
      ) : null}
    </>
  );
}
