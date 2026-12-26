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
import { useEffect } from "react";
import { observer } from "mobx-react-lite";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { useOptionalUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import type { ContentEditorViewId } from "@/packages/content-editor/arranging-panels/panels";
import { FirstStringsBar } from "@/packages/content-editor/starting-first-strings/first-strings-bar";
import {
  FIRST_STRINGS_STEPS,
  type FirstStringsStep,
} from "@/packages/content-editor/starting-first-strings/first-strings-store";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import type { ContentEditorWorkspaceOrchestrator } from "./content-editor-workspace-orchestrator";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";
import {
  selectDetailsSegment,
  selectIssueStringLink,
  selectWorkspacePermissions,
} from "./views/content-editor-workspace-view-model";

/** The steps someone can do in the open file; none where they can't translate. */
function selectFirstStringsSteps(
  store: ContentEditorWorkspaceOrchestrator,
): readonly FirstStringsStep[] {
  const inputs = store.viewInputs.inputs;
  const segment = inputs ? selectDetailsSegment(store) : null;
  if (!inputs || !segment || store.ui.translationViewLoading) {
    return [];
  }
  const permissions = selectWorkspacePermissions(store);
  if (!permissions.canEdit) {
    return [];
  }
  const canAsk =
    permissions.canAddComment && Boolean(selectIssueStringLink(store, segment).stringLink);
  const available: Record<FirstStringsStep, boolean> = {
    "memory-match": true,
    "qa-check": true,
    draft: Boolean(inputs.dependencies.review.onSaveDraft),
    query: canAsk,
  };
  return FIRST_STRINGS_STEPS.filter((step) => available[step]);
}

/**
 * "Your first strings" for people who translate and review: members who don't run projects, and
 * vendors. Mount it after `ContentEditorTipsSync`, whose effect brings in what the account has
 * seen before this one asks.
 */
export const ContentEditorFirstStrings = observer(function ContentEditorFirstStrings() {
  const store = useContentEditorWorkspace();
  const { firstStrings, guidance, layout, viewInputs } = store;
  const session = useOptionalAppShellSession();
  const account = useOptionalUserPreferences();
  const isTranslator = Boolean(
    session && (session.isVendor || (!session.canManageJobs && !session.canWriteProjects)),
  );
  const isAccountKnown = !account || (!account.isLoading && !account.isError);
  const stepsKey = selectFirstStringsSteps(store).join(" ");

  useEffect(() => {
    if (!isTranslator || !isAccountKnown) {
      return;
    }
    const steps = FIRST_STRINGS_STEPS.filter((step) => stepsKey.split(" ").includes(step));
    // The layout question used to open on a first visit, so its mark means an earlier one.
    firstStrings.start(steps, { isNew: !guidance.hasSeen(CONTENT_EDITOR_TIPS.firstRun) });
  }, [firstStrings, guidance, isAccountKnown, isTranslator, stepsKey]);

  if (!isTranslator || !firstStrings.isOpen) {
    return null;
  }

  function showPanel(view: ContentEditorViewId) {
    if (viewInputs.isCompact) {
      viewInputs.showCompactPanel("ai");
    } else {
      layout.openView(view);
    }
  }

  return (
    <FirstStringsBar
      steps={firstStrings.steps}
      doneSteps={firstStrings.doneSteps}
      onHide={() => firstStrings.hide()}
      onShowStep={{
        "memory-match": () => showPanel("tm"),
        "qa-check": () => showPanel("qa"),
        query: () => viewInputs.setNewIssueOpen(true),
      }}
    />
  );
});
