"use client";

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
import { observer } from "mobx-react-lite";

import {
  WORKSPACE_SETUP_SCENES,
  WorkspaceSetupLayout,
  type WorkspaceSetupScene,
} from "@/components/workspace-setup/workspace-setup-layout";

import type { WorkspaceSetupStep } from "../store/workspace-setup-store";
import {
  useWorkspaceSetupStore,
  WorkspaceSetupProvider,
} from "../store/workspace-setup-store-context";
import { ContentStep } from "./content-step";
import { DoneStep } from "./done-step";
import { KnowledgeStep } from "./knowledge-step";
import { ProjectStep } from "./project-step";
import { TeamStep } from "./team-step";
import { ConnectedWorkspaceSetupPreview } from "./workspace-setup-preview";

export type WorkspaceSetupFlowProps = {
  organizationSlug: string;
  workspaceName: string;
  userName: string;
  canImportKnowledge: boolean;
  canInvite: boolean;
};

const SCENE_BY_STEP: Record<WorkspaceSetupStep, WorkspaceSetupScene> = {
  project: WORKSPACE_SETUP_SCENES.project,
  content: WORKSPACE_SETUP_SCENES.content,
  knowledge: WORKSPACE_SETUP_SCENES.knowledge,
  team: WORKSPACE_SETUP_SCENES.team,
  done: WORKSPACE_SETUP_SCENES.done,
};

const WorkspaceSetupScreen = observer(function WorkspaceSetupScreen({
  workspaceName,
  userName,
}: Pick<WorkspaceSetupFlowProps, "workspaceName" | "userName">) {
  const store = useWorkspaceSetupStore();

  return (
    <WorkspaceSetupLayout
      progress={{
        current: store.currentStepNumber,
        total: store.totalSteps,
        optional: store.isOptionalStep,
      }}
      scene={SCENE_BY_STEP[store.step]}
      preview={<ConnectedWorkspaceSetupPreview workspaceName={workspaceName} userName={userName} />}
      signedInAs={userName}
    >
      {/* Keyed by step so each step rises in when it replaces the last. Enter only: the old step
          leaves at once, so Continue never waits on motion. */}
      <div
        key={store.step}
        className="flex flex-col gap-10 transition-[opacity,translate] duration-enter ease-out-quint starting:translate-y-2 starting:opacity-0 motion-reduce:transition-opacity"
      >
        {store.step === "project" ? <ProjectStep /> : null}
        {store.step === "content" ? <ContentStep /> : null}
        {store.step === "knowledge" ? <KnowledgeStep /> : null}
        {store.step === "team" ? <TeamStep /> : null}
        {store.step === "done" ? <DoneStep workspaceName={workspaceName} /> : null}
      </div>
    </WorkspaceSetupLayout>
  );
});

/** The steps after a workspace is created: project, content, glossary and memory, team, summary. */
export function WorkspaceSetupFlow({
  organizationSlug,
  workspaceName,
  userName,
  canImportKnowledge,
  canInvite,
}: WorkspaceSetupFlowProps) {
  return (
    <WorkspaceSetupProvider
      organizationSlug={organizationSlug}
      canImportKnowledge={canImportKnowledge}
      canInvite={canInvite}
    >
      <WorkspaceSetupScreen workspaceName={workspaceName} userName={userName} />
    </WorkspaceSetupProvider>
  );
}
