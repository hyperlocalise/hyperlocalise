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
import { GoSvcActivityLogApi } from "./go-svc-activity-log-api";
import { GoSvcApiKeyApi } from "./go-svc-api-key-api";
import { GoSvcAutomationApi } from "./go-svc-automation-api";
import { GoSvcBillingApi } from "./go-svc-billing-api";
import { GoSvcCatApi } from "./go-svc-cat-api";
import { GoSvcConnectedAgentApi } from "./go-svc-connected-agent-api";
import { GoSvcConversationApi } from "./go-svc-conversation-api";
import { GoSvcDictionaryApi } from "./go-svc-dictionary-api";
import { GoSvcEditorExportApi } from "./go-svc-editor-export-api";
import { GoSvcEvalsApi } from "./go-svc-evals-api";
import { GoSvcUxAuditsApi } from "./go-svc-ux-audits-api";
import { GoSvcGitlabApi } from "./go-svc-gitlab-api";
import { GoSvcGlossaryApi } from "./go-svc-glossary-api";
import { GoSvcGuidelinesApi } from "./go-svc-guidelines-api";
import { GoSvcIssueSheetApi } from "./go-svc-issue-sheet-api";
import { GoSvcInboxApi } from "./go-svc-inbox-api";
import { GoSvcJobApi } from "./go-svc-job-api";
import { GoSvcJobTemplateApi } from "./go-svc-job-template-api";
import { GoSvcLocalisationAuditsApi } from "./go-svc-localisation-audits-api";
import { GoSvcNotificationEmailApi } from "./go-svc-notification-email-api";
import { GoSvcMemoryApi } from "./go-svc-memory-api";
import { GoSvcQaReportApi } from "./go-svc-qa-report-api";
import { GoSvcReportsApi } from "./go-svc-reports-api";
import {
  DEFAULT_GO_SVC_BASE_URL,
  GoSvcClientError,
  GoSvcRequest,
  type GoSvcClientOptions,
} from "./go-svc-request";
import { GoSvcDomainsApi } from "./go-svc-domains-api";
import { createHyperlabGoSvcClient, type HyperlabGoSvcClient } from "./go-svc-hyperlab-client";
import { GoSvcMemberApi } from "./go-svc-member-api";
import { GoSvcOverviewApi } from "./go-svc-overview-api";
import { GoSvcGoogleDriveApi } from "./go-svc-google-drive-api";
import { GoSvcNotionApi } from "./go-svc-notion-api";
import { GoSvcCustomFieldApi } from "./go-svc-custom-field-api";
import { GoSvcSavedViewApi } from "./go-svc-saved-view-api";
import { GoSvcSettingsApi } from "./go-svc-settings-api";
import { GoSvcMarketingApi } from "./go-svc-marketing-api";
import { GoSvcCmsApi } from "./go-svc-cms-api";
import { GoSvcDevToolsApi } from "./go-svc-dev-tools-api";
import { GoSvcPipesApi } from "./go-svc-pipes-api";
import { GoSvcPdfApi } from "./go-svc-pdf-api";
import { GoSvcPlaintextApi } from "./go-svc-plaintext-api";
import { GoSvcPseudoApi } from "./go-svc-pseudo-api";
import { GoSvcProjectApi } from "./go-svc-project-api";
import { GoSvcProjectBranchApi } from "./go-svc-project-branch-api";
import { GoSvcProjectTemplateApi } from "./go-svc-project-template-api";
import { GoSvcProjectGrantApi } from "./go-svc-project-grant-api";
import { GoSvcTeamApi } from "./go-svc-team-api";
import { GoSvcTmsApi } from "./go-svc-tms-api";
import { GoSvcStoredFileApi } from "./go-svc-stored-file-api";
import { GoSvcTranslationFileApi } from "./go-svc-translation-file-api";
import { GoSvcAccountApi } from "./go-svc-account-api";
import { GoSvcUserSessionApi } from "./go-svc-user-session-api";
import { GoSvcWorkspaceApi } from "./go-svc-workspace-api";

export { DEFAULT_GO_SVC_BASE_URL, GoSvcClientError, type GoSvcClientOptions };
export type { HyperlabGoSvcClient };

export class GoSvcClient {
  readonly baseUrl: string;
  readonly account: GoSvcAccountApi;
  readonly activityLog: GoSvcActivityLogApi;
  readonly apiKey: GoSvcApiKeyApi;
  readonly connectedAgent: GoSvcConnectedAgentApi;
  readonly automation: GoSvcAutomationApi;
  readonly billing: GoSvcBillingApi;
  readonly cat: GoSvcCatApi;
  readonly conversation: GoSvcConversationApi;
  readonly dictionary: GoSvcDictionaryApi;
  readonly editorExport: GoSvcEditorExportApi;
  readonly domains: GoSvcDomainsApi;
  readonly evals: GoSvcEvalsApi;
  readonly uxAudits: GoSvcUxAuditsApi;
  readonly glossary: GoSvcGlossaryApi;
  readonly gitlab: GoSvcGitlabApi;
  readonly guidelines: GoSvcGuidelinesApi;
  readonly hyperlab: HyperlabGoSvcClient;
  readonly issueSheet: GoSvcIssueSheetApi;
  readonly inbox: GoSvcInboxApi;
  readonly job: GoSvcJobApi;
  readonly jobTemplate: GoSvcJobTemplateApi;
  readonly localisationAudits: GoSvcLocalisationAuditsApi;
  readonly notificationEmail: GoSvcNotificationEmailApi;
  readonly member: GoSvcMemberApi;
  readonly memory: GoSvcMemoryApi;
  readonly overview: GoSvcOverviewApi;
  readonly googleDrive: GoSvcGoogleDriveApi;
  readonly notion: GoSvcNotionApi;
  readonly customField: GoSvcCustomFieldApi;
  readonly savedView: GoSvcSavedViewApi;
  readonly settings: GoSvcSettingsApi;
  readonly marketing: GoSvcMarketingApi;
  readonly cms: GoSvcCmsApi;
  readonly devTools: GoSvcDevToolsApi;
  readonly pipes: GoSvcPipesApi;
  readonly pdf: GoSvcPdfApi;
  readonly plaintext: GoSvcPlaintextApi;
  readonly project: GoSvcProjectApi;
  readonly pseudo: GoSvcPseudoApi;
  readonly projectBranch: GoSvcProjectBranchApi;
  readonly projectTemplate: GoSvcProjectTemplateApi;
  readonly qaReport: GoSvcQaReportApi;
  readonly reports: GoSvcReportsApi;
  readonly projectGrant: GoSvcProjectGrantApi;
  readonly team: GoSvcTeamApi;
  readonly tms: GoSvcTmsApi;
  readonly storedFile: GoSvcStoredFileApi;
  readonly translationFile: GoSvcTranslationFileApi;
  readonly userSession: GoSvcUserSessionApi;
  readonly workspace: GoSvcWorkspaceApi;

  constructor(options: GoSvcClientOptions) {
    const request = new GoSvcRequest(options);
    this.baseUrl = request.baseUrl;
    this.account = new GoSvcAccountApi(request);
    this.activityLog = new GoSvcActivityLogApi(request);
    this.apiKey = new GoSvcApiKeyApi(request);
    this.connectedAgent = new GoSvcConnectedAgentApi(request);
    this.automation = new GoSvcAutomationApi(request);
    this.billing = new GoSvcBillingApi(request);
    this.cat = new GoSvcCatApi(request);
    this.conversation = new GoSvcConversationApi(request);
    this.dictionary = new GoSvcDictionaryApi(request);
    this.editorExport = new GoSvcEditorExportApi(request);
    this.domains = new GoSvcDomainsApi(request);
    this.evals = new GoSvcEvalsApi(request);
    this.uxAudits = new GoSvcUxAuditsApi(request);
    this.glossary = new GoSvcGlossaryApi(request);
    this.gitlab = new GoSvcGitlabApi(request);
    this.guidelines = new GoSvcGuidelinesApi(request);
    this.hyperlab = createHyperlabGoSvcClient(request);
    this.issueSheet = new GoSvcIssueSheetApi(request);
    this.inbox = new GoSvcInboxApi(request);
    this.job = new GoSvcJobApi(request);
    this.jobTemplate = new GoSvcJobTemplateApi(request);
    this.localisationAudits = new GoSvcLocalisationAuditsApi(request);
    this.notificationEmail = new GoSvcNotificationEmailApi(request);
    this.member = new GoSvcMemberApi(request);
    this.memory = new GoSvcMemoryApi(request);
    this.overview = new GoSvcOverviewApi(request);
    this.googleDrive = new GoSvcGoogleDriveApi(request);
    this.notion = new GoSvcNotionApi(request);
    this.customField = new GoSvcCustomFieldApi(request);
    this.savedView = new GoSvcSavedViewApi(request);
    this.settings = new GoSvcSettingsApi(request);
    this.marketing = new GoSvcMarketingApi(request);
    this.cms = new GoSvcCmsApi(request);
    this.devTools = new GoSvcDevToolsApi(request);
    this.pipes = new GoSvcPipesApi(request);
    this.pdf = new GoSvcPdfApi(request);
    this.plaintext = new GoSvcPlaintextApi(request);
    this.project = new GoSvcProjectApi(request);
    this.pseudo = new GoSvcPseudoApi(request);
    this.projectBranch = new GoSvcProjectBranchApi(request);
    this.projectTemplate = new GoSvcProjectTemplateApi(request);
    this.qaReport = new GoSvcQaReportApi(request);
    this.reports = new GoSvcReportsApi(request);
    this.projectGrant = new GoSvcProjectGrantApi(request);
    this.team = new GoSvcTeamApi(request);
    this.tms = new GoSvcTmsApi(request);
    this.storedFile = new GoSvcStoredFileApi(request);
    this.translationFile = new GoSvcTranslationFileApi(request);
    this.userSession = new GoSvcUserSessionApi(request);
    this.workspace = new GoSvcWorkspaceApi(request);
  }
}
