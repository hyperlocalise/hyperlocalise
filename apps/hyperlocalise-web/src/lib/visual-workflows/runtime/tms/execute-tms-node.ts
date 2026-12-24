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

import type { VisualNodeConfig } from "../../schema/types";
import type { VisualWorkflowNodeExecutionResult } from "../execution-result";

type TmsNodeConfig = Extract<
  VisualNodeConfig,
  { kind: "action.tms_create_job" | "action.tms_check_progress" | "action.tms_get_translations" }
>;

/** Runs a TMS step. The settings are read here; the work is in `tms-actions.ts`. */
export async function executeTmsNode(input: {
  config: TmsNodeConfig;
  organizationId: string;
  visualWorkflowId?: string;
  signal?: AbortSignal;
  text: (value: string) => string;
  list: (value: unknown) => unknown;
}): Promise<VisualWorkflowNodeExecutionResult> {
  const { config, text, list } = input;
  if (!config.provider) {
    return {
      ok: false,
      error: { code: "missing_tms_provider", message: "Choose the TMS this step works with." },
    };
  }
  // Loaded when used: the TMS clients, the file store and the import queue come with it.
  const { runTmsCheckProgressAction, runTmsCreateJobAction, runTmsGetTranslationsAction } =
    await import("./tms-actions");
  const shared = {
    organizationId: input.organizationId,
    provider: config.provider,
    tmsProjectId: text(config.tmsProjectId),
    workosUserId: config.workosUserId?.trim(),
    signal: input.signal,
  };
  switch (config.kind) {
    case "action.tms_create_job":
      return runTmsCreateJobAction({
        ...shared,
        visualWorkflowId: input.visualWorkflowId,
        sourceFileId: text(config.sourceFileId),
        languageIds: list(config.languageIds),
        title: text(config.title),
        description: text(config.description),
        dueAt: text(config.dueAt ?? ""),
        assigneeIds: list(config.assigneeIds),
      });
    case "action.tms_check_progress":
      return runTmsCheckProgressAction({ ...shared, jobIds: list(config.jobIds) });
    case "action.tms_get_translations":
      return runTmsGetTranslationsAction({
        ...shared,
        jobIds: list(config.jobIds),
        sourceFileId: text(config.sourceFileId),
        languageIds: list(config.languageIds),
        importMode: config.importMode,
      });
  }
}
