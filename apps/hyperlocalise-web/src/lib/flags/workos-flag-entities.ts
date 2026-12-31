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
/** Nav key for Automations; enabled from the Autumn `automations` plan feature. */
export const WORKSPACE_AUTOMATIONS_FLAG = "workspace-automations";
export const WORKSPACE_KNOWLEDGE_FLAG = "workspace-knowledge";
export const WORKSPACE_VISUAL_MOCK_FLAG = "workspace-visual-mock";
/** Autumn boolean feature id for Automation Workflow (visual workflows). */
export const WORKSPACE_AUTOMATION_WORKFLOW_FLAG = "automation_workflow";
/** @deprecated Use WORKSPACE_AUTOMATION_WORKFLOW_FLAG */
export const WORKSPACE_VISUAL_WORKFLOWS_FLAG = WORKSPACE_AUTOMATION_WORKFLOW_FLAG;
/** Autumn boolean feature id for Queries / issue sheet surfaces. */
export const WORKSPACE_QUERIES_BOARD_FLAG = "queries-board";
export const WORKSPACE_EXTERNAL_TMS_FLAG = "workspace-external-tms";
export const WORKSPACE_GLOSSARY_SEARCH_FLAG = "workspace-glossary-search";
/**
 * Image and video inputs on the visual workflow Decide node. They go to Gemini Decision 1, so the
 * flag stays off until AI Gateway's zero data retention is confirmed for that model.
 */
export const WORKSPACE_DECIDE_MEDIA_FLAG = "workspace-decide-media";
/**
 * Screenshots bound to strings go with the QA scan's quality estimate to Gemini Decision 1. Off
 * until AI Gateway's zero data retention is confirmed for that model.
 */
export const WORKSPACE_QE_VISUAL_CONTEXT_FLAG = "workspace-qe-visual-context";
/**
 * Screenshots bound to short UI strings go with their AI translation in native string jobs, to the
 * workspace's translation model. Off until the translation eval shows a quality gain.
 */
export const WORKSPACE_TRANSLATE_VISUAL_CONTEXT_FLAG = "workspace-translate-visual-context";
/**
 * File translation jobs run on the queued Go pipeline (prepare, translate and finish Lambdas)
 * instead of the sandbox workflow. Off until the pipeline's output matches the sandbox's.
 */
export const WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG = "workspace-file-translation-pipeline";
/**
 * New billing: the billing service charges the workspace's AI usage instead of Autumn directly.
 * go-svc reads the same flag. See `docs/contributing/usage-metering.mdx`.
 */
export const WORKSPACE_USAGE_BILLING_FLAG = "workspace-usage-billing";
/**
 * QA scans run their rule checks in the qa-validate Lambda instead of a sandbox with a released
 * `hl`. Off until both find the same on real projects (HL-2065).
 */
export const WORKSPACE_QA_VALIDATE_LAMBDA_FLAG = "workspace-qa-validate-lambda";
/**
 * The content editor follows translations, strings, comments and locks through Harmonia instead of
 * reading them again. Off until the gateway runs in production.
 */
export const WORKSPACE_HARMONIA_READS_FLAG = "workspace-harmonia-reads";
/**
 * Evals: two models or prompts compared on approved strings. go-svc checks the same flag. Off until
 * the first runs with real models look right.
 */
export const WORKSPACE_EVALS_FLAG = "workspace-evals";
/**
 * UX audits: a website checked as visitors from several markets. go-svc checks the same flag. Off
 * until audits of real sites look right.
 */
export const WORKSPACE_UX_AUDIT_FLAG = "workspace-ux-audit";
/**
 * People can mention the Hyperlocalise agent in a query, and it replies with the string's context
 * from the project's repositories. go-svc checks it too (`issue-comment-agent-reply.go`).
 */
export const WORKSPACE_QUERY_AGENT_REPLIES_FLAG = "workspace-query-agent-replies";
/**
 * Lara can be chosen for translation: as the workspace default, for one job and on a visual
 * workflow step. Off until file jobs, string jobs and per-character billing all work.
 */
export const WORKSPACE_LARA_TRANSLATION_FLAG = "workspace-lara-translation";
/**
 * Lara Think can be chosen next to Lara, where `workspace-lara-translation` is on too. Off until its
 * own line item charges in production, because it costs several times as much as Lara.
 */
export const WORKSPACE_LARA_THINK_FLAG = "workspace-lara-think";
/** Domains itself is on for everyone. The slug is from when the flag covered all of it. */
export const WORKSPACE_DOMAIN_SEARCH_DATA_FLAG = "workspace-domains";
export const WORKSPACE_FEATURE_UNAVAILABLE_REASON = "feature-unavailable";

export type WorkosFlagEntities = {
  user?: { id: string };
  organization?: { id: string };
};

export type WorkspaceFeatureFlagState = {
  /** What Domains gets from DataForSEO, which charges for each lookup. */
  domainSearchData: boolean;
  /** Whether the plan includes AI. Every member gets it, also those who cannot read billing. */
  aiFeatures: boolean;
  /** Whether an admin has switched AI off for the whole workspace, whatever the plan. */
  aiDisabled: boolean;
  automations: boolean;
  knowledge: boolean;
  visualMock: boolean;
  visualWorkflows: boolean;
  queriesBoard: boolean;
  glossarySearch: boolean;
  uxAudit: boolean;
  externalTms: boolean;
};

export const DISABLED_WORKSPACE_FEATURE_FLAGS: WorkspaceFeatureFlagState = {
  domainSearchData: false,
  aiFeatures: false,
  aiDisabled: false,
  automations: false,
  knowledge: false,
  visualMock: false,
  visualWorkflows: false,
  queriesBoard: false,
  glossarySearch: false,
  uxAudit: false,
  externalTms: false,
};
