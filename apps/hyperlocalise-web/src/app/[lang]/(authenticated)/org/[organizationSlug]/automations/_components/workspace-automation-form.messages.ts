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
import { defineMessages } from "react-intl";

export const workspaceAutomationFormMessages = defineMessages({
  scheduledTriggerHourly: {
    defaultMessage: "Every hour",
    id: "/C7cczI0aP",
    description: "Summary for a scheduled automation that runs every hour",
  },
  scheduledTriggerDaily: {
    defaultMessage: "Every day at {time} · {timezone}",
    id: "TEXn81XSVY",
    description: "Summary for a scheduled automation that runs daily at a specific hour",
  },
  scheduledTriggerWeekly: {
    defaultMessage: "Every {weekday} at {time} · {timezone}",
    id: "8d4Iw9Q9DE",
    description: "Summary for a scheduled automation that runs weekly on a specific day and hour",
  },
  githubPushSummary: {
    defaultMessage: "GitHub push · {repository} · {branches}",
    id: "feBDOpIUbJ",
    description: "Header summary for a GitHub push trigger",
  },
  githubPullRequestSummary: {
    defaultMessage: "GitHub pull request · {repository} · {branches}",
    id: "uI2rwqO19R",
    description: "Header summary for a GitHub pull request trigger",
  },
  githubPushAndPullRequestSummary: {
    defaultMessage: "GitHub push and pull request · {repository} · {branches}",
    id: "/2DsRIRpZu",
    description: "Header summary for a GitHub trigger that runs on push and pull request",
  },
  repositoryRequired: {
    defaultMessage: "repository required",
    id: "+UD+5d3g3H",
    description: "Placeholder in GitHub push summary when no repository is selected",
  },
  branchesRequired: {
    defaultMessage: "branches required",
    id: "YcomzE3n8l",
    description: "Placeholder in GitHub push summary when no branch patterns are set",
  },
  contentfulWebhook: {
    defaultMessage: "Contentful webhook",
    id: "1krX2eFo9o",
    description: "Label for the Contentful webhook trigger",
  },
  sourceUploadSummary: {
    defaultMessage: "Source upload · {project}",
    id: "3xhOvPA3lu",
    description: "Header summary for a source upload trigger with a project name",
  },
  sourceUploadProjectRequired: {
    defaultMessage: "Source upload · project required",
    id: "fBOGoQ4jb4",
    description: "Header summary for a source upload trigger when no project is selected",
  },
  selectRepository: {
    defaultMessage: "Select repository",
    id: "Tmw2QL/c7u",
    description: "Placeholder when no GitHub repository is selected",
  },
  unknownRepository: {
    defaultMessage: "Unknown repository",
    id: "5Yf/LdtZRn",
    description: "Label when a selected repository id is not in the loaded list",
  },
  repositoryDisabledSuffix: {
    defaultMessage: "{name} (disabled)",
    id: "LJSVMM6T2P",
    description: "Repository option label when the repository is disabled",
  },
  repositoryLabel: {
    defaultMessage: "Repository",
    id: "Omhk26keD1",
    description: "Label for the GitHub repository select",
  },
  connectGithubForRepository: {
    defaultMessage: "Connect GitHub to choose a repository",
    id: "StXIOq7nWw",
    description: "Placeholder when GitHub is not connected so repositories cannot be chosen",
  },
  selectChannel: {
    defaultMessage: "Select channel",
    id: "J7Yta0PrqK",
    description: "Placeholder when no Slack channel is selected",
  },
  searchChannelPlaceholder: {
    defaultMessage: "Search by name or paste a channel ID",
    id: "EnR+0v6FUm",
    description: "Placeholder for Slack channel search input",
  },
  selectConnection: {
    defaultMessage: "Select connection",
    id: "x6H592pqcv",
    description: "Placeholder when no Contentful connection is selected",
  },
  selectProject: {
    defaultMessage: "Select project",
    id: "CQAPVFsXtD",
    description: "Placeholder when no project is selected",
  },
  unknownProject: {
    defaultMessage: "Unknown project",
    id: "avoSAOCHz4",
    description: "Label when a selected project id is not in the loaded list",
  },
  projectsMenu: {
    defaultMessage: "Projects",
    id: "5OJwSyhCmS",
    description: "Dropdown label for the project selector",
  },
  unableToLoadProjects: {
    defaultMessage: "Couldn't load projects",
    id: "yGREuQNSfI",
    description: "Error item when projects fail to load in the selector",
  },
  noProjectsFound: {
    defaultMessage: "No projects found",
    id: "9actmxeaKu",
    description: "Empty state when there are no projects to select",
  },
  selectedShortcut: {
    defaultMessage: "Selected",
    id: "JUfajjODRg",
    description: "Shortcut hint for the currently selected project",
  },
  branchesPlaceholder: {
    defaultMessage: "Branches",
    id: "xx4TyhA9Af",
    description: "Branch pattern selector label when no branches are added",
  },
  branchPatternsMenu: {
    defaultMessage: "Branch patterns",
    id: "iL0uh6nGuj",
    description: "Dropdown label for branch pattern management",
  },
  noBranchesAdded: {
    defaultMessage: "No branches added",
    id: "Tm/8Q9uIIU",
    description: "Empty state when no branch patterns are configured",
  },
  removeShortcut: {
    defaultMessage: "Remove",
    id: "LDFu1kaYeg",
    description: "Shortcut hint to remove a branch pattern",
  },
  branchPatternAriaLabel: {
    defaultMessage: "Branch pattern",
    id: "Mo34UnIccj",
    description: "Accessible label for the branch pattern input",
  },
  addBranch: {
    defaultMessage: "Add",
    id: "uqGZNAVfVF",
    description: "Button to add a branch pattern",
  },
  addedShortcut: {
    defaultMessage: "Added",
    id: "UQM29Qy4Ux",
    description: "Shortcut hint when a trigger or tool is already added",
  },
  connectFirstShortcut: {
    defaultMessage: "Connect first",
    id: "dYlXc1BTpY",
    description: "Shortcut hint when an integration must be connected first",
  },
  enableFirstShortcut: {
    defaultMessage: "Connect first",
    id: "G7es7H7NT8",
    description: "Shortcut hint when an email provider must be connected first",
  },
  triggerSection: {
    defaultMessage: "Trigger",
    id: "WuN0lCA6yk",
    description: "Section heading for automation trigger settings",
  },
  scheduleTimezoneAriaLabel: {
    defaultMessage: "Schedule timezone",
    id: "VFS/q4p0GR",
    description: "Accessible label for the schedule timezone input",
  },
  contentfulWebhookDisconnectedDescription: {
    defaultMessage: "Connect Contentful in Integrations before this trigger can run.",
    id: "PsCe6RXT6P",
    description: "Description for Contentful webhook trigger when Contentful is not connected",
  },
  addTool: {
    defaultMessage: "Add Tool",
    id: "FCdijMuIQ9",
    description: "Button to open the add-tool menu",
  },
  builtInTools: {
    defaultMessage: "Built-in",
    id: "8Ktyj8rNhr",
    description: "Dropdown section label for built-in automation tools",
  },
  supportedTools: {
    defaultMessage: "Supported tools",
    id: "WsiwWcs52J",
    description: "Dropdown section label for available automation tools",
  },
  githubToolsMenu: {
    defaultMessage: "GitHub",
    id: "g4VoT0162y",
    description: "Submenu label grouping GitHub automation tools",
  },
  jobsToolsMenu: {
    defaultMessage: "Jobs",
    id: "fyM/dYzEbh",
    description: "Submenu label grouping native TMS job automation tools",
  },
  issuesToolsMenu: {
    defaultMessage: "Queries",
    id: "5yzXr6bGIC",
    description: "Submenu label grouping Queries automation tools",
  },
  memories: {
    defaultMessage: "Use workspace guideline",
    id: "cTokIumPvG",
    description: "Menu item and tool title for the workspace guideline",
  },
  memoriesDescription: {
    defaultMessage: "Use the workspace guideline as guidance for this automation.",
    id: "WGmc876gab",
    description: "Description for the workspace guideline automation tool",
  },
  memoriesUnavailableDescription: {
    defaultMessage:
      "Enable the workspace guideline for this organization before using it in automations.",
    id: "cK7XskRaCj",
    description: "Description when the workspace guideline cannot be used yet",
  },
  manageMemories: {
    defaultMessage: "Manage",
    id: "p5GBATu78J",
    description: "Button to open the workspace guideline sheet from an automation",
  },
  manageMemoriesTitle: {
    defaultMessage: "Guideline",
    id: "SiOUPw8jfE",
    description: "Title for the workspace guideline management sheet",
  },
  manageMemoriesDescription: {
    defaultMessage: "Manage the shared workspace guideline documents used by this automation.",
    id: "gDQWtH8Qce",
    description: "Description for the workspace guideline management sheet",
  },
  openGuideline: {
    defaultMessage: "Open Guideline",
    id: "h+hl88hWgz",
    description: "Button opening the workspace Guideline page from an automation",
  },
  removeMemoriesTool: {
    defaultMessage: "Remove memories tool",
    id: "axtydiBtML",
    description: "Accessible label to remove the knowledge memories tool",
  },
  enableKnowledgeFirstShortcut: {
    defaultMessage: "Enable first",
    id: "a51/Gtv+h4",
    description: "Shortcut shown when workspace knowledge is not enabled for the organization",
  },
  useGithubRepo: {
    defaultMessage: "Use GitHub repo",
    id: "l9fbW9HiTx",
    description: "Menu item and tool title for the GitHub agent repository tool",
  },
  useGitlabRepo: {
    defaultMessage: "Use GitLab repo",
    id: "G/7pZ9HsHR",
    description: "Menu item and tool title for the GitLab agent repository tool",
  },
  useGitlabRepoDescription: {
    defaultMessage:
      "Read the repository and follow your instructions. GitLab skills apply automatically.",
    id: "Qy7zjlJucR",
    description: "Description for the GitLab agent repository tool",
  },
  removeGitlabRepoTool: {
    defaultMessage: "Remove GitLab repo tool",
    id: "T2EdA2K7Vf",
    description: "Accessible label to remove the GitLab agent repository tool",
  },
  gitlabProjectLabel: {
    defaultMessage: "Project",
    id: "UeXfiGEdpn",
    description: "Label for the GitLab project select",
  },
  connectGitlabForProject: {
    defaultMessage: "Connect GitLab to choose a project",
    id: "+TLsx7a6do",
    description: "Placeholder when GitLab is not connected so projects cannot be chosen",
  },
  gitlabProjectsLoadFailed: {
    defaultMessage: "Couldn't load projects from GitLab",
    id: "uyHddFItti",
    description:
      "Placeholder when the GitLab project list failed to load, for example because the workspace's GitLab token was refused",
  },
  selectGitlabProject: {
    defaultMessage: "Select a GitLab project",
    id: "aD9snRqB1l",
    description: "Placeholder when no GitLab project is selected",
  },
  useBitbucketRepo: {
    defaultMessage: "Use Bitbucket repo",
    id: "Vgb/2QKuHh",
    description: "Menu item and tool title for the Bitbucket agent repository tool",
  },
  useBitbucketRepoDescription: {
    defaultMessage:
      "Read the repository and follow your instructions. Bitbucket skills apply automatically.",
    id: "QmRENmBMyl",
    description: "Description for the Bitbucket agent repository tool",
  },
  removeBitbucketRepoTool: {
    defaultMessage: "Remove Bitbucket repo tool",
    id: "z4YI595nWW",
    description: "Accessible label to remove the Bitbucket agent repository tool",
  },
  bitbucketRepositoryLabel: {
    defaultMessage: "Repository",
    id: "o+E9E4pxoI",
    description: "Label for the Bitbucket repository select",
  },
  connectBitbucketForRepository: {
    defaultMessage: "Connect Bitbucket to choose a repository",
    id: "5FzQe9/xce",
    description: "Placeholder when Bitbucket is not connected so repositories cannot be chosen",
  },
  bitbucketRepositoriesLoadFailed: {
    defaultMessage: "Couldn't load repositories from Bitbucket",
    id: "htzStQfF3Q",
    description: "Placeholder when the Bitbucket repository list failed to load",
  },
  noBitbucketRepositories: {
    defaultMessage: "No Bitbucket repositories found",
    id: "3b6fyEcm3v",
    description:
      "Placeholder when Bitbucket is connected but the workspace's connection can read no repositories",
  },
  selectBitbucketRepository: {
    defaultMessage: "Select a Bitbucket repository",
    id: "GwSTJhZ612",
    description: "Placeholder when no Bitbucket repository is selected",
  },
  githubSyncWorkflows: {
    defaultMessage: "GitHub sync workflows",
    id: "wewNVYT5+w",
    description: "Menu item and tool title for GitHub sync workflows",
  },
  commentOnPullRequest: {
    defaultMessage: "Comment on pull request",
    id: "u6BhbzsvPa",
    description: "Menu item and tool title for GitHub pull request comments",
  },
  sendToSlack: {
    defaultMessage: "Send to Slack",
    id: "rxbmdOIAMH",
    description: "Menu item and tool title for Slack notifications",
  },
  sendEmail: {
    defaultMessage: "Send email",
    id: "8rom3KX2rX",
    description: "Menu item and tool title for email notifications",
  },
  contentfulTranslate: {
    defaultMessage: "Contentful translate",
    id: "ywFNKJfKqp",
    description: "Menu item and tool title for Contentful translation",
  },
  createJob: {
    defaultMessage: "Create job",
    id: "iN2TlQe/rc",
    description: "Menu item and tool title for creating a native TMS job",
  },
  translateWithAgent: {
    defaultMessage: "Translate with agent",
    id: "dg15k+jhq4",
    description: "Menu item and tool title for assigning Translate with agent",
  },
  listIssues: {
    defaultMessage: "List issues",
    id: "GqjLAPYWZT",
    description: "Menu item and tool title for listing Queries issues",
  },
  listIssuesDescription: {
    defaultMessage: "Read Queries issues for the selected project during this automation.",
    id: "8YTMjuiNpw",
    description: "Description for the List issues automation tool",
  },
  createIssue: {
    defaultMessage: "Create issue",
    id: "ykmACsU9kM",
    description: "Menu item and tool title for creating Queries issues",
  },
  createIssueDescription: {
    defaultMessage: "File Queries issues for the selected project from automation findings.",
    id: "srC39pzddm",
    description: "Description for the Create issue automation tool",
  },
  removeListIssues: {
    defaultMessage: "Remove List issues tool",
    id: "N7Y/6FnTVv",
    description: "Accessible label to remove the List issues tool",
  },
  removeCreateIssue: {
    defaultMessage: "Remove Create issue tool",
    id: "iIHDh1dH3y",
    description: "Accessible label to remove the Create issue tool",
  },
  mcpServer: {
    defaultMessage: "MCP Server",
    id: "j3sarok4E/",
    description: "Menu item and tool title for an external MCP server connection",
  },
  mcpServerDescription: {
    defaultMessage: "Call tools from a connected remote MCP server during this automation.",
    id: "p7RJtpKZ+J",
    description: "Description for the MCP Server automation tool when a connection exists",
  },
  mcpServerNoAllowedTools: {
    defaultMessage:
      "No tools are allowed on this server yet, so runs will fail. An admin can allow them in Integrations.",
    id: "ZMWN99ehP3",
    description:
      "Warning under the MCP server chosen in an automation when it has no allowed tools",
  },
  mcpServerDisconnectedDescription: {
    defaultMessage: "Connect an MCP server in Integrations before using this tool.",
    id: "TuGOT1kPBK",
    description: "Description when no MCP server connection is available",
  },
  removeMcpServerTool: {
    defaultMessage: "Remove MCP Server tool",
    id: "ykXAFysnC5",
    description: "Accessible label to remove the MCP Server tool",
  },
  semrush: {
    defaultMessage: "Semrush",
    id: "+Pn3eYONmL",
    description: "Menu item and tool title for Semrush SEO data",
  },
  semrushDescription: {
    defaultMessage: "Query Semrush SEO and traffic data through your connected API key.",
    id: "ObwCSlFgt9",
    description: "Description for the Semrush automation tool when a connection exists",
  },
  semrushDisconnectedDescription: {
    defaultMessage: "Connect Semrush with an API key in Integrations before using this tool.",
    id: "GwX/prLtJh",
    description: "Description when no Semrush connection is available",
  },
  removeSemrushTool: {
    defaultMessage: "Remove Semrush tool",
    id: "s7935wKE28",
    description: "Accessible label to remove the Semrush tool",
  },
  zernio: {
    defaultMessage: "Zernio",
    id: "KzaICk+6Cz",
    description: "Menu item and tool title for Zernio ads",
  },
  zernioDescription: {
    defaultMessage: "Create paid ads through your connected Zernio API key.",
    id: "vD18ztXAAC",
    description: "Description for the Zernio automation tool when a connection exists",
  },
  zernioDisconnectedDescription: {
    defaultMessage: "Connect Zernio with an API key in Integrations before using this tool.",
    id: "uZhoOxPmIG",
    description: "Description when no Zernio connection is available",
  },
  removeZernioTool: {
    defaultMessage: "Remove Zernio tool",
    id: "5JQnoYqOu1",
    description: "Accessible label to remove the Zernio tool",
  },
  crowdin: {
    defaultMessage: "Crowdin",
    id: "yQ7T8Cq+ij",
    description: "Menu item and tool title for Crowdin translation review",
  },
  crowdinDescription: {
    defaultMessage:
      "Search concordance, load style guidance, and recommend translations for strings under review.",
    id: "0udJ5Zg8a7",
    description: "Description for the Crowdin automation tool when Crowdin is connected",
  },
  crowdinDisconnectedDescription: {
    defaultMessage: "Connect Crowdin in <link>Integrations</link> to use this tool.",
    id: "Ka+KmK/Z9+",
    description: "Description when Crowdin is not connected",
  },
  removeCrowdinTool: {
    defaultMessage: "Remove Crowdin tool",
    id: "aQKVpqRw8t",
    description: "Accessible label to remove the Crowdin tool",
  },
  ahrefs: {
    defaultMessage: "Ahrefs",
    id: "l4moIhus0d",
    description: "Menu item and tool title for Ahrefs SEO data",
  },
  ahrefsDescription: {
    defaultMessage: "Query Ahrefs SEO data through the connection in Integrations.",
    id: "q/krUbYzC9",
    description: "Description for the Ahrefs automation tool when a connection exists",
  },
  ahrefsDisconnectedDescription: {
    defaultMessage: "Connect Ahrefs in Integrations before using this tool.",
    id: "a1tmRYQQWa",
    description: "Description when Ahrefs is not connected",
  },
  removeAhrefsTool: {
    defaultMessage: "Remove Ahrefs tool",
    id: "CKjsX01Ql/",
    description: "Accessible label to remove the Ahrefs tool",
  },
  webSearch: {
    defaultMessage: "Web Search",
    id: "DwaD/cBlPO",
    description: "Menu item and tool title for live web search",
  },
  webSearchDescription: {
    defaultMessage:
      "Search the live web through AI Gateway. Auto lets the agent pick Perplexity or Exa.",
    id: "SnTFQm1KyV",
    description: "Description for the Web Search automation tool",
  },
  removeWebSearchTool: {
    defaultMessage: "Remove Web Search tool",
    id: "YOVFvt60oU",
    description: "Accessible label to remove the Web Search tool",
  },
  webSearchProvider: {
    defaultMessage: "Search provider",
    id: "6Nr6tK1aoh",
    description: "Label for the Web Search provider picker",
  },
  webSearchProviderAuto: {
    defaultMessage: "Auto",
    id: "y6su8h1cH4",
    description: "Web Search provider option that lets the agent choose Perplexity or Exa",
  },
  webSearchProviderPerplexity: {
    defaultMessage: "Perplexity",
    id: "Uuw7RsxOWd",
    description: "Web Search provider option for Perplexity Search",
  },
  webSearchProviderExa: {
    defaultMessage: "Exa",
    id: "P5KI62Z4os",
    description: "Web Search provider option for Exa Search",
  },
  comingSoon: {
    defaultMessage: "Coming soon",
    id: "lvwFhMaVAT",
    description: "Dropdown section label for tools that are not yet available",
  },
  contentfulTargetLocalesEmpty: {
    defaultMessage: "Select a Contentful connection to choose target locales.",
    id: "DCeid5ejmn",
    description: "Empty state when Contentful target locales cannot be chosen yet",
  },
  skillsSection: {
    defaultMessage: "Skills",
    id: "DIG49VapuX",
    description: "Section heading for automation skills",
  },
  addSkill: {
    defaultMessage: "Add Skill",
    id: "hb3XPziYiC",
    description: "Button to open the add-skill menu",
  },
  skillsEmpty: {
    defaultMessage: "Pick what this automation should do. Each skill adds the tools it needs.",
    id: "xYhoLiHtTw",
    description: "Hint shown in the skills section when no skill is attached",
  },
  removeSkill: {
    defaultMessage: "Remove skill {name}",
    id: "W/GIC1a+rE",
    description: "Accessible label for the button that detaches a skill from the automation",
  },
  skillNotApplicableHint: {
    defaultMessage: "Not applicable for this trigger",
    id: "WLsnSTKJV/",
    description:
      "Hint on a skill that cannot be added because it does not work with the selected trigger",
  },
  skillExclusiveHint: {
    defaultMessage: "Use only one CMS translation skill on this automation",
    id: "+bTQr9RSSt",
    description:
      "Hint on a CMS translation skill that cannot be added because another is already attached",
  },
  requiredForSkillBadge: {
    defaultMessage: "{count, plural, one {Required for skill} other {Required for # skills}}",
    id: "CwUciV9/fZ",
    description: "Badge on a tool row that one or more attached skills need",
  },
  requiredForSkillTooltip: {
    defaultMessage: "Required for {skills}",
    id: "1itlYEshpl",
    description:
      "Tooltip on the badge of a tool row, listing the attached skills that need the tool",
  },
  skillConnectFirstHint: {
    defaultMessage: "Connect {integrations} first",
    id: "+WGFtpyLP3",
    description: "Hint on a skill that cannot be added until the named integrations are connected",
  },
  skillIntegrationGithub: {
    defaultMessage: "GitHub",
    id: "qho0RvsuUF",
    description: "Name of the GitHub integration in the hint on a skill that needs it connected",
  },
  skillIntegrationCrowdin: {
    defaultMessage: "Crowdin",
    id: "mKDi5gA4Mz",
    description: "Name of the Crowdin integration in the hint on a skill that needs it connected",
  },
  skillIntegrationContentful: {
    defaultMessage: "Contentful",
    id: "a8MPnEetIK",
    description:
      "Name of the Contentful integration in the hint on a skill that needs it connected",
  },
  skillIntegrationIntercom: {
    defaultMessage: "Intercom",
    id: "8GHkIAG5lJ",
    description: "Name of the Intercom integration in the hint on a skill that needs it connected",
  },
  skillIntegrationSanity: {
    defaultMessage: "Sanity",
    id: "G9eQqJWzlH",
    description: "Name of the Sanity integration in the hint on a skill that needs it connected",
  },
  skillIntegrationWebflow: {
    defaultMessage: "Webflow",
    id: "zC+2fxCHmG",
    description: "Name of the Webflow integration in the hint on a skill that needs it connected",
  },
  skillIntegrationStoryblok: {
    defaultMessage: "Storyblok",
    id: "xrLyh3cy4/",
    description: "Name of the Storyblok integration in the hint on a skill that needs it connected",
  },
  skillIntegrationZendesk: {
    defaultMessage: "Zendesk",
    id: "ANt828unlD",
    description: "Name of the Zendesk integration in the hint on a skill that needs it connected",
  },
  skillIntegrationNotion: {
    defaultMessage: "Notion",
    id: "d9MtRZSIe1",
    description: "Name of the Notion integration in the hint on a skill that needs it connected",
  },
  skillIntegrationGoogleDrive: {
    defaultMessage: "Google Drive",
    id: "mCZ6rjBj9L",
    description:
      "Name of the Google Drive integration in the hint on a skill that needs it connected",
  },
  skillIntegrationBraze: {
    defaultMessage: "Braze",
    id: "o0HXRhjJ+T",
    description: "Name of the Braze integration in the hint on a skill that needs it connected",
  },
  skillIntegrationCustomerIo: {
    defaultMessage: "Customer.io",
    id: "NwFKmyGsjl",
    description:
      "Name of the Customer.io integration in the hint on a skill that needs it connected",
  },
  skillIntegrationIterable: {
    defaultMessage: "Iterable",
    id: "C0jp5QUb8B",
    description: "Name of the Iterable integration in the hint on a skill that needs it connected",
  },
  skillIntegrationLoops: {
    defaultMessage: "Loops",
    id: "oC6DC5UXTd",
    description: "Name of the Loops integration in the hint on a skill that needs it connected",
  },
  skillIntegrationHubspot: {
    defaultMessage: "HubSpot",
    id: "UT4djK0Z7P",
    description: "Name of the HubSpot integration in the hint on a skill that needs it connected",
  },
  skillIntegrationMailchimp: {
    defaultMessage: "Mailchimp",
    id: "8T9ADmB57c",
    description: "Name of the Mailchimp integration in the hint on a skill that needs it connected",
  },
  skillIntegrationSlack: {
    defaultMessage: "Slack",
    id: "SXLP18M0vY",
    description: "Name of the Slack integration in the hint on a skill that needs it connected",
  },
  skillIntegrationEmail: {
    defaultMessage: "an email provider",
    id: "foebJc8o+q",
    description:
      "How the email integration is named in the hint on a skill that needs it connected",
  },
  riskySkillTitle: {
    defaultMessage: "Add {name}?",
    id: "NRfaLdr7/e",
    description:
      "Title of the confirmation shown before attaching a skill that does something irreversible",
  },
  riskySkillConfirm: {
    defaultMessage: "Add skill",
    id: "u6vs4VuGx2",
    description: "Button that confirms attaching a risky skill",
  },
  riskySkillCancel: {
    defaultMessage: "Cancel",
    id: "pYrkNX1dan",
    description: "Button that cancels attaching a risky skill",
  },
  instructionsWithSkillsPlaceholder: {
    defaultMessage:
      "Optional. Add anything specific to your team: tone, report format, what to ignore.",
    id: "kzwi13YrTF",
    description: "Placeholder for the automation instructions textarea when a skill is attached",
  },
  suggestionsLabel: {
    defaultMessage: "Suggested",
    id: "boofVI7NrL",
    description:
      "Label before the skills and tools suggested from the automation name and instructions",
  },
  addSuggestion: {
    defaultMessage: "Add {name}",
    id: "M6GfZRzYV+",
    description:
      "Accessible label for the button that adds a suggested skill or tool to the automation",
  },
  dismissSuggestion: {
    defaultMessage: "Dismiss suggestion {name}",
    id: "9hl7/enPE5",
    description: "Accessible label for the button that hides a suggested skill or tool",
  },
  toolsSection: {
    defaultMessage: "Tools",
    id: "Z39eNFe81L",
    description: "Section heading for automation tool settings",
  },
  useGithubRepoDescription: {
    defaultMessage:
      "Read the repository and follow your instructions. GitHub skills apply automatically.",
    id: "hpOVndgWkJ",
    description: "Description for the GitHub agent repository tool",
  },
  removeGithubRepoTool: {
    defaultMessage: "Remove GitHub repo tool",
    id: "Dz+BYN4QJV",
    description: "Accessible label to remove the GitHub agent repository tool",
  },
  githubSyncWorkflowsDescription: {
    defaultMessage: "Push source, pull translations, and validation checks.",
    id: "YJJ6zC95OW",
    description: "Description for GitHub sync workflows",
  },
  removeGithubSyncWorkflows: {
    defaultMessage: "Remove GitHub sync workflows",
    id: "FlXBmFercA",
    description: "Accessible label to remove GitHub sync workflows",
  },
  pushSource: {
    defaultMessage: "Push source",
    id: "CXxeX4tNjR",
    description: "Toggle label for the push source GitHub sync workflow",
  },
  pullTranslations: {
    defaultMessage: "Pull translations",
    id: "N1gb0F1ogJ",
    description: "Toggle label for the pull translations GitHub sync workflow",
  },
  validation: {
    defaultMessage: "Validation",
    id: "jCbFiXpIeD",
    description: "Toggle label for the validation GitHub sync workflow",
  },
  connectFirstBadge: {
    defaultMessage: "Connect first",
    id: "e9TsGisohb",
    description: "Badge when a tool requires connecting an integration first",
  },
  enableFirstBadge: {
    defaultMessage: "Connect first",
    id: "LoDf9OMJWo",
    description: "Badge when email notifications require connecting an email provider first",
  },
  slackConnectedDescription: {
    defaultMessage: "Notify a channel when runs reach a terminal state.",
    id: "7vHEse/Aa+",
    description: "Description for Slack notifications when Slack is connected",
  },
  slackDisconnectedDescription: {
    defaultMessage: "Connect Slack in <link>Integrations</link> to use this tool.",
    id: "so9cmZxAcw",
    description: "Description for Slack notifications when Slack is not connected",
  },
  githubCommentConnectedDescription: {
    defaultMessage:
      "Post a sticky review comment on the matching pull request. Later runs update the same comment.",
    id: "tp0Edn/npM",
    description:
      "Description for GitHub pull request comment notifications when GitHub is connected",
  },
  githubCommentDisconnectedDescription: {
    defaultMessage: "Connect GitHub in <link>Integrations</link> to comment on pull requests.",
    id: "Gsz+RNFKoM",
    description: "Description for GitHub comment notifications when GitHub is not connected",
  },
  removeGithubCommentNotifications: {
    defaultMessage: "Remove GitHub comment notifications",
    id: "jgR+WtYIxe",
    description: "Accessible label to remove GitHub pull request comment notifications",
  },
  removeSlackNotifications: {
    defaultMessage: "Remove Slack notifications",
    id: "r8GjXoDLd7",
    description: "Accessible label to remove Slack notifications",
  },
  channelLabel: {
    defaultMessage: "Channel ID",
    id: "FxNFbqpNBI",
    description: "Label for the Slack channel ID input",
  },
  channelIdPlaceholder: {
    defaultMessage: "C0123456789",
    id: "/69jKTmJ4I",
    description: "Placeholder for the Slack channel ID input",
  },
  channelIdHelp: {
    defaultMessage:
      "Paste the channel ID from Slack. Open the channel, click the channel name, then copy the ID at the bottom of the About tab. The app must be invited to private channels.",
    id: "7w0EIy2MLW",
    description: "Help text for entering a Slack channel ID",
  },
  verifyingChannel: {
    defaultMessage: "Verifying channel...",
    id: "0AwFQKS1li",
    description: "Status while a Slack channel ID is being verified",
  },
  invalidChannelId: {
    defaultMessage: "Enter a valid Slack channel ID, such as C0123456789.",
    id: "Jsu6BbXJ5w",
    description: "Error when the Slack channel ID format is invalid",
  },
  channelNotFound: {
    defaultMessage:
      "Channel not found or the app is not a member. For private channels, invite the Hyperlocalise app first.",
    id: "WAbDlyKYQP",
    description: "Error when conversations.info does not resolve the channel ID",
  },
  slackChannelVerifyFailed: {
    defaultMessage: "Couldn't verify this channel. Try again.",
    id: "tK+W4vt8wF",
    description: "Error when Slack channel verification fails unexpectedly",
  },
  privateChannelSuffix: {
    defaultMessage: "#{name} (private)",
    id: "PYB6jMwARG",
    description: "Slack channel option label for a private channel",
  },
  publicChannelLabel: {
    defaultMessage: "#{name}",
    id: "ZH8KR1tpOB",
    description: "Slack channel option label for a public channel",
  },
  emailConnectedDescription: {
    defaultMessage: "Send terminal run summaries through your connected email provider.",
    id: "cs9xdfnPbE",
    description: "Description for email notifications when email is enabled",
  },
  emailDisconnectedDescription: {
    defaultMessage:
      "Connect Resend or SendGrid in <link>Integrations</link> to use email notifications.",
    id: "Vl/WJ79qHw",
    description: "Description for email notifications when email is not enabled",
  },
  emailProviderLabel: {
    defaultMessage: "Provider",
    id: "li9608JKLe",
    description: "Label for the email provider selector in automation form",
  },
  emailProviderResend: {
    defaultMessage: "Resend",
    id: "rAeEoKNL9f",
    description: "Resend option in email provider selector",
  },
  emailProviderSendgrid: {
    defaultMessage: "SendGrid",
    id: "zvyVcnRDh9",
    description: "SendGrid option in email provider selector",
  },
  emailFromLabel: {
    defaultMessage: "From address",
    id: "rJRBMWgpmE",
    description: "Label for the sender email address field",
  },
  emailFromPlaceholder: {
    defaultMessage: "notifications@company.com",
    id: "Dea29MjWIQ",
    description: "Placeholder for the sender email address field",
  },
  removeEmailNotifications: {
    defaultMessage: "Remove email notifications",
    id: "/fmhRd2i7v",
    description: "Accessible label to remove email notifications",
  },
  recipientsLabel: {
    defaultMessage: "Recipients",
    id: "S7JuKVNtvx",
    description: "Label for the email recipients field",
  },
  contentfulTranslateConnectedDescription: {
    defaultMessage:
      "Translate detected Contentful fields, run QA, and write drafts back for review.",
    id: "t11/mMIbiZ",
    description: "Description for Contentful translate when Contentful is connected",
  },
  contentfulTranslateDisconnectedDescription: {
    defaultMessage: "Connect Contentful in <link>Integrations</link> to use this tool.",
    id: "E0kqf33f8D",
    description: "Description for Contentful translate when Contentful is not connected",
  },
  removeContentfulTranslate: {
    defaultMessage: "Remove Contentful translate",
    id: "8pW28B/viJ",
    description: "Accessible label to remove the Contentful translate tool",
  },
  connectionLabel: {
    defaultMessage: "Connection",
    id: "BntV+FD+ax",
    description: "Label for the Contentful connection select",
  },
  connectionDisabledSuffix: {
    defaultMessage: "{name} (disabled)",
    id: "dCR6D4Achx",
    description: "Contentful connection option label when the connection is disabled",
  },
  entryIdLabel: {
    defaultMessage: "Entry ID",
    id: "auMBZJ74kN",
    description: "Label for the Contentful entry ID field",
  },
  contentfulEntryIdPlaceholder: {
    defaultMessage: "Contentful entry ID",
    id: "YDQwelYneJ",
    description: "Placeholder for the Contentful entry ID input",
  },
  targetLocalesLabel: {
    defaultMessage: "Target locales",
    id: "45uXWs1VTb",
    description: "Label for the target locales picker",
  },
  runQa: {
    defaultMessage: "Run QA",
    id: "Y89oWQA4Iq",
    description: "Toggle label for running QA on Contentful translations",
  },
  writeDrafts: {
    defaultMessage: "Write drafts",
    id: "tHTaRJpN/S",
    description: "Toggle label for writing Contentful drafts",
  },
  overwriteTargets: {
    defaultMessage: "Overwrite targets",
    id: "GuEU+qQCHt",
    description: "Toggle label for overwriting Contentful target locales",
  },
  createJobDescription: {
    defaultMessage:
      "Create a native TMS translation job for uploaded source files in the project selected above.",
    id: "pryVUr/AGB",
    description: "Description for the Create job automation tool",
  },
  translateWithAgentDescription: {
    defaultMessage: "Assign the created job to Translate with agent and start localisation.",
    id: "YZ2plskMsH",
    description: "Description for the Translate with agent automation tool",
  },
  removeCreateJob: {
    defaultMessage: "Remove Create job",
    id: "w29ko2pN3n",
    description: "Accessible label to remove the Create job tool",
  },
  removeTranslateWithAgent: {
    defaultMessage: "Remove Translate with agent",
    id: "9u6IERsgZA",
    description: "Accessible label to remove the Translate with agent tool",
  },
  useProjectTargetLocales: {
    defaultMessage: "Use project target locales",
    id: "gDkh3u6Ds/",
    description: "Toggle label to use the project’s configured target locales",
  },
  chooseProjectForTargetLocales: {
    defaultMessage: "Choose a project above to pick target locales.",
    id: "mzBTNMYPpo",
    description: "Empty state when Create job target locales need a project first",
  },
  chooseProjectForIterableSourceLocale: {
    defaultMessage: "Choose a project above to pick a source locale.",
    id: "Fb6qGloXW4",
    description: "Empty state when the Iterable source locale needs a project first",
  },
  noRunsYet: {
    defaultMessage: "No runs yet.",
    id: "kSA5sHlbN9",
    description: "Empty state when an automation has no run history",
  },
  historyTable: {
    defaultMessage: "Run history",
    id: "nd2QIx/VSj",
    description: "Name of the table of an automation's runs, read out by screen readers",
  },
  historyDetails: {
    defaultMessage: "Run details",
    id: "WFlX1fiY4k",
    description:
      "Button in a run history row that opens more about that run, and its column's name",
  },
  historyDetailsOfRun: {
    defaultMessage: "Run details: {summary}",
    id: "B/jc1kYDgM",
    description:
      "Name of the button that opens more about a run, read out by screen readers. {summary} is the run's summary text.",
  },
  historyStatus: {
    defaultMessage: "Status",
    id: "tK7acLhoUb",
    description: "Run history column header for status",
  },
  historyTrigger: {
    defaultMessage: "Trigger",
    id: "B49vrN6vd7",
    description: "Run history column header for trigger source",
  },
  historySummary: {
    defaultMessage: "Summary",
    id: "gfTpniOS4y",
    description: "Run history column header for output summary",
  },
  historyCompleted: {
    defaultMessage: "Completed",
    id: "SKhTQyZkDY",
    description: "Run history column header for completion time",
  },
  runStatusQueued: {
    defaultMessage: "Queued",
    id: "x8HYMdg8Zs",
    description: "Automation run status badge for queued",
  },
  runStatusRunning: {
    defaultMessage: "Running",
    id: "2QksXdo4Pa",
    description: "Automation run status badge for running",
  },
  runStatusSucceeded: {
    defaultMessage: "Succeeded",
    id: "N9BYBbfFW0",
    description: "Automation run status badge for succeeded",
  },
  runStatusFailed: {
    defaultMessage: "Failed",
    id: "ImJlsQdxZz",
    description: "Automation run status badge for failed",
  },
  runStatusCancelled: {
    defaultMessage: "Cancelled",
    id: "jbZqr4hs7O",
    description: "Automation run status badge for cancelled",
  },
  runStatusSkipped: {
    defaultMessage: "Skipped",
    id: "rDkQbK1OIB",
    description: "Automation run status badge for skipped",
  },
  triggerSourceManual: {
    defaultMessage: "Manual",
    id: "xkthiVH+yt",
    description: "Run history trigger source for manual runs",
  },
  triggerSourceScheduled: {
    defaultMessage: "Scheduled",
    id: "R7vhxRuwOx",
    description: "Run history trigger source for scheduled runs",
  },
  triggerSourceGithub: {
    defaultMessage: "GitHub",
    id: "USEpvu/QYB",
    description: "Run history trigger source for GitHub runs",
  },
  triggerSourceContentful: {
    defaultMessage: "Contentful",
    id: "RDYoEaU2oe",
    description: "Run history trigger source for Contentful runs",
  },
  triggerSourceGoogleDrive: {
    defaultMessage: "Google Drive",
    id: "tM1DkMXIgD",
    description: "Run history trigger source for runs started by a change in Google Drive",
  },
  triggerSourceSourceUpload: {
    defaultMessage: "Source upload",
    id: "HS6xLp94fT",
    description: "Run history trigger source for source upload runs",
  },
  automationNameLabel: {
    defaultMessage: "Automation name",
    id: "0wt+Elr1cE",
    description: "Accessible label for the automation name field",
  },
  untitledAutomationPlaceholder: {
    defaultMessage: "Untitled automation",
    id: "DTYOuQdye9",
    description: "Placeholder for the automation name field",
  },
  statusActive: {
    defaultMessage: "Active",
    id: "ibTu9Z1u2B",
    description: "Status toggle label when the automation is active",
  },
  statusPaused: {
    defaultMessage: "Paused",
    id: "Zm6E60imOZ",
    description: "Status toggle label when the automation is paused",
  },
  toolCount: {
    defaultMessage: "{count, plural, one {# tool} other {# tools}}",
    id: "6z9r7qs8fj",
    description: "Summary of how many tools are configured on the automation",
  },
  activateRequiresTool: {
    defaultMessage: "Add at least one supported tool to activate this automation.",
    id: "QL/gA8x5xr",
    description: "Hint when the automation cannot be activated without a tool",
  },
  settingsTab: {
    defaultMessage: "Settings",
    id: "+0cpswe8Tj",
    description: "Tab label for automation settings",
  },
  runHistoryTab: {
    defaultMessage: "Run History",
    id: "GERghL+Meu",
    description: "Tab label for automation run history",
  },
  refreshRunHistory: {
    defaultMessage: "Refresh",
    id: "WnA8ZhP3C6",
    description: "Button to reload the automation run history list",
  },
  agentInstructionsSection: {
    defaultMessage: "Agent Instructions",
    id: "Ej5U0a0604",
    description: "Section heading for automation agent instructions",
  },
  modelLabel: {
    defaultMessage: "Model",
    id: "yKlYrz3iYw",
    description: "Label for the automation language model select",
  },
  modelDescription: {
    defaultMessage: "This model runs the automation and its nested agents.",
    id: "4/w2RcdLUO",
    description: "Helper text for the automation language model select",
  },
  modelGpt6Luna: {
    defaultMessage: "GPT-6 Luna",
    id: "lNo4qG1F4d",
    description: "Label for the OpenAI GPT-6 Luna automation model",
  },
  modelGpt6Astra: {
    defaultMessage: "GPT-6 Astra",
    id: "5wWPtxr+Iq",
    description: "Label for the OpenAI GPT-6 Astra automation model",
  },
  modelGpt6Sol: {
    defaultMessage: "GPT-6 Sol",
    id: "v5ZuLrI48c",
    description: "Label for the OpenAI GPT-6 Sol automation model",
  },
  modelGpt62Astra: {
    defaultMessage: "GPT-6.2 Astra",
    id: "DMUMJbi+rW",
    description: "Label for the OpenAI GPT-6.2 Astra automation model",
  },
  modelGpt62AstraFast: {
    defaultMessage: "GPT-6.2 Astra (Fast)",
    id: "2lzLJH46+D",
    description: "Label for the OpenAI GPT-6.2 Astra fast automation model",
  },
  modelGpt62Sol: {
    defaultMessage: "GPT-6.2 Sol",
    id: "cCuwW3DARP",
    description: "Label for the OpenAI GPT-6.2 Sol automation model",
  },
  modelGpt62SolFast: {
    defaultMessage: "GPT-6.2 Sol (Fast)",
    id: "6t3gFz6pHD",
    description: "Label for the OpenAI GPT-6.2 Sol fast automation model",
  },
  modelGpt61Sol: {
    defaultMessage: "GPT-6.1 Sol",
    id: "nn5/Lv4WBX",
    description: "Label for the OpenAI GPT-6.1 Sol automation model",
  },
  modelGpt61SolFast: {
    defaultMessage: "GPT-6.1 Sol (Fast)",
    id: "zN4XlAxGFa",
    description: "Label for the OpenAI GPT-6.1 Sol fast automation model",
  },
  modelGpt6LunaFast: {
    defaultMessage: "GPT-6 Luna (Fast)",
    id: "XTQH6Cl2jC",
    description: "Label for the OpenAI GPT-6 Luna fast automation model",
  },
  modelGpt6AstraFast: {
    defaultMessage: "GPT-6 Astra (Fast)",
    id: "XcFjhy5gkF",
    description: "Label for the OpenAI GPT-6 Astra fast automation model",
  },
  modelGpt6SolFast: {
    defaultMessage: "GPT-6 Sol (Fast)",
    id: "dO1TC3x3LJ",
    description: "Label for the OpenAI GPT-6 Sol fast automation model",
  },
  modelGpt56Luna: {
    defaultMessage: "GPT-5.6 Luna",
    id: "IrSQ6vE36K",
    description: "Label for the OpenAI GPT-5.6 Luna automation model",
  },
  modelGpt56Terra: {
    defaultMessage: "GPT-5.6 Terra",
    id: "DIWOumxoRD",
    description: "Label for the OpenAI GPT-5.6 Terra automation model",
  },
  modelGpt56Sol: {
    defaultMessage: "GPT-5.6 Sol",
    id: "f7G04QgkqV",
    description: "Label for the OpenAI GPT-5.6 Sol automation model",
  },
  modelGpt56TerraFast: {
    defaultMessage: "GPT-5.6 Terra (Fast)",
    id: "cAyguvo6I8",
    description: "Label for the OpenAI GPT-5.6 Terra fast automation model",
  },
  modelGpt56SolFast: {
    defaultMessage: "GPT-5.6 Sol (Fast)",
    id: "29NlUC9+y8",
    description: "Label for the OpenAI GPT-5.6 Sol fast automation model",
  },
  modelClaudeSonnet5: {
    defaultMessage: "Claude Sonnet 5",
    id: "4b7EZj4onr",
    description: "Label for the Anthropic Claude Sonnet 5 automation model",
  },
  modelClaudeOpus5: {
    defaultMessage: "Claude Opus 5",
    id: "hGgsaGVVDY",
    description: "Label for the Anthropic Claude Opus 5 automation model",
  },
  modelClaudeOpus55: {
    defaultMessage: "Claude Opus 5.5",
    id: "ksdV9RsBoH",
    description: "Label for the Anthropic Claude Opus 5.5 automation model",
  },
  modelGemini4Neon: {
    defaultMessage: "Gemini 4 Neon",
    id: "JdbyW4qn3s",
    description: "Label for the Google Gemini 4 Neon automation model",
  },
  modelGemini4Carbon: {
    defaultMessage: "Gemini 4 Carbon",
    id: "fVhXAnrH/m",
    description: "Label for the Google Gemini 4 Carbon automation model",
  },
  modelGemini4Argon: {
    defaultMessage: "Gemini 4 Argon",
    id: "1TvpM4j9NP",
    description: "Label for the Google Gemini 4 Argon automation model",
  },
  modelGemini4Hydrogen: {
    defaultMessage: "Gemini 4 Hydrogen",
    id: "pN22I6+aJc",
    description: "Label for the Google Gemini 4 Hydrogen automation model",
  },
  modelGemini38Flash: {
    defaultMessage: "Gemini 3.8 Flash",
    id: "EE7waUBBeR",
    description: "Label for the Google Gemini 3.8 Flash automation model",
  },
  modelGemini37Flash: {
    defaultMessage: "Gemini 3.7 Flash",
    id: "j8e6X/c9hq",
    description: "Label for the Google Gemini 3.7 Flash automation model",
  },
  modelGemini36Flash: {
    defaultMessage: "Gemini 3.6 Flash",
    id: "YlNYKWNMnX",
    description: "Label for the Google Gemini 3.6 Flash automation model",
  },
  modelGemini35Flash: {
    defaultMessage: "Gemini 3.5 Flash",
    id: "TvuxI/JPcp",
    description: "Label for the Google Gemini 3.5 Flash automation model",
  },
  modelGemini31ProPreview: {
    defaultMessage: "Gemini 3.1 Pro Preview",
    id: "bwRlaW2gsC",
    description: "Label for the Google Gemini 3.1 Pro Preview automation model",
  },
  instructionsPlaceholder: {
    defaultMessage: "Tell the automation what to do, what to inspect, and what to ignore.",
    id: "rkQ7AmKMrt",
    description: "Placeholder for the automation instructions textarea",
  },
  webChatSummary: {
    defaultMessage: "Web chat",
    id: "mg4r+1o1Aq",
    description: "Header summary for a web chat trigger",
  },
  webChatUrlPending: {
    defaultMessage: "Save this automation to get a public chat URL.",
    id: "AuCHneqNSE",
    description: "Hint shown before a web chat automation has been saved",
  },
  chatUrl: {
    defaultMessage: "Public chat URL",
    id: "T+paKHNF/O",
    description: "Accessible label for the read-only public web chat URL field",
  },
  copyChatUrl: {
    defaultMessage: "Copy chat URL",
    id: "iMohNHospZ",
    description: "Button to copy the public web chat URL",
  },
  chatUrlCopied: {
    defaultMessage: "Chat URL copied",
    id: "lERlTBAMnZ",
    description: "Toast after copying the public web chat URL",
  },
  openChat: {
    defaultMessage: "Open chat",
    id: "44pqWnLnX7",
    description: "Button to open the public web chat page",
  },
  knowledgeFiles: {
    defaultMessage: "Knowledge files",
    id: "Wpmwsbk8TA",
    description: "Menu item and tool title for per-agent knowledge file uploads",
  },
  knowledgeFilesDescription: {
    defaultMessage:
      "Upload PDFs and documents this agent can search during web chat. Files stay scoped to this automation.",
    id: "Xbk8pNArLF",
    description: "Description of the knowledge files automation tool",
  },
  removeKnowledgeFilesTool: {
    defaultMessage: "Remove knowledge files",
    id: "HxAfB/1E4w",
    description: "Accessible label to remove the knowledge files tool",
  },
  knowledgeFilesSaveFirst: {
    defaultMessage: "Save this automation to upload knowledge files.",
    id: "DTZnyqDXIb",
    description: "Hint shown before knowledge files can be uploaded",
  },
  knowledgeFilesCount: {
    defaultMessage: "{count, number} of {max, number} files",
    id: "+4aC40FyTC",
    description: "Count of uploaded knowledge files versus the maximum",
  },
  uploadKnowledgeFile: {
    defaultMessage: "Upload file",
    id: "UN02t1d3TY",
    description: "Button to upload a knowledge file for an automation",
  },
  knowledgeFilesEmpty: {
    defaultMessage: "No files yet. PDF, Word, markdown, CSV, JSON, and text are supported.",
    id: "KkhTTpy6pl",
    description: "Empty state for automation knowledge files",
  },
  knowledgeFilesLoadError: {
    defaultMessage: "Couldn't load knowledge files.",
    id: "lScaFQPgBG",
    description: "Error when knowledge files fail to load",
  },
  knowledgeFileUploaded: {
    defaultMessage: "Knowledge file uploaded",
    id: "khGfvJ6kFZ",
    description: "Toast after a knowledge file is uploaded",
  },
  knowledgeFileUploadError: {
    defaultMessage: "Couldn't upload that file.",
    id: "Y2Vb5VhngB",
    description: "Toast when knowledge file upload fails",
  },
  knowledgeFileTooLarge: {
    defaultMessage: "Knowledge files must be 25 MB or smaller.",
    id: "Hl4y/YDhod",
    description: "Toast when a knowledge file exceeds the size limit",
  },
  knowledgeFileUnsupported: {
    defaultMessage: "Upload a PDF, Word, markdown, CSV, JSON, or text file.",
    id: "PCzjD32TSl",
    description: "Toast when a knowledge file type is not supported",
  },
  knowledgeFileLimitReached: {
    defaultMessage: "This automation already has the maximum number of knowledge files.",
    id: "M0cRkUTb0F",
    description: "Toast when the knowledge file count limit is reached",
  },
  knowledgeFileDeleteError: {
    defaultMessage: "Couldn't remove that file.",
    id: "9LHuZzcjZw",
    description: "Toast when deleting a knowledge file fails",
  },
  removeKnowledgeFile: {
    defaultMessage: "Remove {filename}",
    id: "E+sPOppKGh",
    description: "Accessible label to delete one knowledge file",
  },
  knowledgeFileExtracted: {
    defaultMessage: "{count, plural, one {# character extracted} other {# characters extracted}}",
    id: "V19VqiDxE3",
    description: "Extracted text size for a knowledge file",
  },
  knowledgeFileNoText: {
    defaultMessage: "No searchable text extracted",
    id: "WeepzsmrE/",
    description: "Shown when a knowledge file has no extracted text",
  },
  triggerSourceWebChat: {
    defaultMessage: "Web chat",
    id: "xF7D3G1OBo",
    description: "Run history trigger source for web chat",
  },
  skillCategoryReview: {
    defaultMessage: "Review",
    id: "bQPNqQ6BaC",
    description: "Skill menu group: skills that check your own code and translations",
  },
  skillCategoryResearch: {
    defaultMessage: "Research",
    id: "tM2BieLM3f",
    description:
      "Skill menu group: skills that look things up outside your content, such as the web",
  },
  skillCategoryTranslate: {
    defaultMessage: "Translate",
    id: "lV6tIpjosi",
    description: "Skill menu group: skills that produce translations",
  },
  skillCategoryReport: {
    defaultMessage: "Report results",
    id: "uY8w9jXbP0",
    description: "Skill menu group: skills that send the run's outcome somewhere",
  },
  runSummaryYes: {
    defaultMessage: "Yes",
    id: "VyqM/DHC5Z",
    description: "A true value in a run's result details",
  },
  runSummaryNo: {
    defaultMessage: "No",
    id: "nBxDlo+wU3",
    description: "A false value in a run's result details",
  },
  runSummaryShowJson: {
    defaultMessage: "View raw JSON",
    id: "VvQgh8Trix",
    description: "Button to show a run's result as raw JSON",
  },
  runSummaryHideJson: {
    defaultMessage: "View formatted",
    id: "ZE42IfPAsQ",
    description: "Button to go back from raw JSON to the formatted run result",
  },
  runSummaryCopyJson: {
    defaultMessage: "Copy JSON",
    id: "FqcQ3Q8Id9",
    description: "Accessible label for the button that copies a run's raw JSON result",
  },
  runSummaryJson: {
    defaultMessage: "Run details as JSON",
    id: "T2CHXHmeo+",
    description: "Accessible name of the scrollable block that shows an automation run as JSON",
  },
  runSummaryNoHeadline: {
    defaultMessage: "View details",
    id: "AcKddeQtF1",
    description: "Run history summary cell when a run has result details but no sentence to show",
  },
  runSummaryReportAria: {
    defaultMessage: "Run report",
    id: "SJq7DxO3xL",
    description: "Accessible label for the rendered markdown report an automation run wrote",
  },
  syncIntercomTitle: {
    defaultMessage: "Intercom Help Center",
    id: "YNzf3109jB",
    description: "Name of the automation tool that syncs content with Intercom",
  },
  syncSanityTitle: {
    defaultMessage: "Sanity documents",
    id: "NkLYtGyFAG",
    description: "Name of the automation tool that syncs content with Sanity",
  },
  syncWebflowTitle: {
    defaultMessage: "Webflow CMS items",
    id: "ub3AfNv9uo",
    description: "Name of the automation tool that syncs content with Webflow",
  },
  syncStoryblokTitle: {
    defaultMessage: "Storyblok stories",
    id: "N1lsMBT3Cw",
    description: "Name of the automation tool that syncs content with Storyblok",
  },
  syncZendeskTitle: {
    defaultMessage: "Zendesk articles",
    id: "7oO8t63sCP",
    description: "Name of the automation tool that syncs content with Zendesk",
  },
  syncNotionTitle: {
    defaultMessage: "Notion pages",
    id: "GI8Vq8tVzB",
    description: "Name of the automation tool that syncs content with Notion",
  },
  syncBrazeTitle: {
    defaultMessage: "Braze Email Templates",
    id: "alcdxP5j6w",
    description: "Name of the automation tool that syncs content with Braze",
  },
  useSeparateAutomation: {
    defaultMessage: "Use a separate automation",
    id: "GFEFLcJ1q7",
    description:
      "Hint on a tool that cannot be added because the automation already has a tool it does not work with",
  },
  syncBrazeCampaignsTitle: {
    defaultMessage: "Braze Campaigns & Canvas",
    id: "AFa6EuxSBM",
    description: "Name of the automation tool that syncs content with Braze campaigns",
  },
  syncCustomerIoTitle: {
    defaultMessage: "Customer.io Campaigns, Broadcasts, Newsletters & Transactional",
    id: "c/o9vVkdwV",
    description: "Name of the automation tool that syncs content with Customer.io",
  },
  syncIterableTitle: {
    defaultMessage: "Iterable templates & snippets",
    id: "Abjd5E5+2/",
    description: "Name of the automation tool that syncs content with Iterable",
  },
  syncLoopsTitle: {
    defaultMessage: "Loops Transactional, Campaigns & Workflows",
    id: "0xEx/8KJqC",
    description: "Name of the automation tool that syncs content with Loops",
  },
  syncHubspotTitle: {
    defaultMessage: "HubSpot emails, forms, pages, and blog posts",
    id: "KhSRiF/15j",
    description: "Name of the automation tool that syncs content with HubSpot",
  },
  syncMailchimpTitle: {
    defaultMessage: "Mailchimp campaigns and templates",
    id: "WPUyDF4Pnt",
    description: "Name of the automation tool that syncs content with Mailchimp",
  },
  syncIntercomDescription: {
    defaultMessage:
      "Import articles on a schedule, translate in Jobs, then push approved translations when you are ready.",
    id: "tec8NWcWkp",
    description: "Says what the automation tool named above it does",
  },
  removeSyncIntercom: {
    defaultMessage: "Remove Intercom",
    id: "B8duCHw1Vo",
    description:
      "Screen reader name of the button that takes the Intercom tool out of an automation",
  },
  syncGoogleDriveTitle: {
    defaultMessage: "Google Drive files",
    id: "KuGJj2U73x",
    description: "Name of the automation tool that syncs content with Google Drive",
  },
  syncGoogleDriveDescription: {
    defaultMessage:
      "Import selected Drive folders and files into the project, translate in the Content editor, then push locale copies back to Drive.",
    id: "F+pNhvRq22",
    description: "Says what the automation tool named above it does",
  },
  removeSyncGoogleDrive: {
    defaultMessage: "Remove Google Drive",
    id: "A2XonJ/TUQ",
    description:
      "Screen reader name of the button that takes the Google Drive tool out of an automation",
  },
  syncSanityDescription: {
    defaultMessage:
      "Import documents on a schedule, translate in Jobs, then push approved translations when you are ready.",
    id: "qcD/S5coym",
    description: "Says what the automation tool named above it does",
  },
  removeSyncSanity: {
    defaultMessage: "Remove Sanity",
    id: "wua1hyv1vI",
    description: "Screen reader name of the button that takes the Sanity tool out of an automation",
  },
  syncWebflowDescription: {
    defaultMessage:
      "Import collection items on a schedule, translate in Jobs, then push approved translations when you are ready.",
    id: "cV6Mlwk68J",
    description: "Says what the automation tool named above it does",
  },
  removeSyncWebflow: {
    defaultMessage: "Remove Webflow",
    id: "bC84sK/In1",
    description:
      "Screen reader name of the button that takes the Webflow tool out of an automation",
  },
  syncStoryblokDescription: {
    defaultMessage:
      "Import stories on a schedule, translate in Jobs, then push approved translations when you are ready.",
    id: "kM2Rp+f7oI",
    description: "Says what the automation tool named above it does",
  },
  removeSyncStoryblok: {
    defaultMessage: "Remove Storyblok",
    id: "ZEtGZfNjg6",
    description:
      "Screen reader name of the button that takes the Storyblok tool out of an automation",
  },
  syncZendeskDescription: {
    defaultMessage:
      "Import help center articles on a schedule, translate in Jobs, then push approved translations when you are ready.",
    id: "JdXevJs2yK",
    description: "Says what the automation tool named above it does",
  },
  removeSyncZendesk: {
    defaultMessage: "Remove Zendesk",
    id: "hsg9ZCY6y6",
    description:
      "Screen reader name of the button that takes the Zendesk tool out of an automation",
  },
  syncNotionDescription: {
    defaultMessage:
      "Import pages and databases on a schedule, translate in Jobs, then push approved translations to pages of their own.",
    id: "mPu56x/Tc/",
    description: "Says what the automation tool named above it does",
  },
  removeSyncNotion: {
    defaultMessage: "Remove Notion",
    id: "TmfS3uKxM9",
    description: "Screen reader name of the button that takes the Notion tool out of an automation",
  },
  syncBrazeDescription: {
    defaultMessage:
      "Import templates on a schedule, translate in Jobs, then push approved locales as library copies.",
    id: "4OcLb8cP0y",
    description: "Says what the automation tool named above it does",
  },
  removeSyncBraze: {
    defaultMessage: "Remove Braze",
    id: "0ninvzt2w9",
    description: "Screen reader name of the button that takes the Braze tool out of an automation",
  },
  syncBrazeCampaignsDescription: {
    defaultMessage:
      "Import tagged draft campaigns and Canvas as JSON, translate in Jobs, then push approved locales through the Translation API.",
    id: "DYITvbLXee",
    description: "Says what the automation tool named above it does",
  },
  syncCustomerIoDescription: {
    defaultMessage:
      "Import campaigns, broadcasts, newsletters, and transactional messages as JSON, translate in Jobs, then push approved locales back to Customer.io.",
    id: "oWvrfXN5vI",
    description: "Says what the automation tool named above it does",
  },
  removeSyncCustomerIo: {
    defaultMessage: "Remove Customer.io",
    id: "gX9l0mBd1t",
    description:
      "Screen reader name of the button that takes the Customer.io tool out of an automation",
  },
  syncIterableDescription: {
    defaultMessage:
      "Import Iterable templates and snippets on a schedule, translate in Jobs, then push approved locales back to Iterable.",
    id: "SvH+ZC3ltF",
    description: "Says what the automation tool named above it does",
  },
  removeSyncIterable: {
    defaultMessage: "Remove Iterable",
    id: "YMsKtQlGfC",
    description:
      "Screen reader name of the button that takes the Iterable tool out of an automation",
  },
  syncLoopsDescription: {
    defaultMessage:
      "Import Loops emails as HTML, translate in Jobs, then push approved locales as separate unpublished Loops copies.",
    id: "nOwKzQFZWx",
    description: "Says what the automation tool named above it does",
  },
  removeSyncLoops: {
    defaultMessage: "Remove Loops",
    id: "MAKuEYBqMk",
    description: "Screen reader name of the button that takes the Loops tool out of an automation",
  },
  syncHubspotDescription: {
    defaultMessage:
      "Import HubSpot marketing emails, forms, blog posts, landing pages, and website pages, translate in Jobs, then push approved locales as unpublished copies.",
    id: "jnsC0ovI1O",
    description: "Says what the automation tool named above it does",
  },
  removeSyncHubSpot: {
    defaultMessage: "Remove HubSpot",
    id: "4gXdOlvr+w",
    description:
      "Screen reader name of the button that takes the HubSpot tool out of an automation",
  },
  syncMailchimpDescription: {
    defaultMessage:
      "Import Mailchimp campaigns and user templates, translate in Jobs, then push approved locales as draft copies.",
    id: "PcyLNCYb78",
    description: "Says what the automation tool named above it does",
  },
  removeSyncMailchimp: {
    defaultMessage: "Remove Mailchimp",
    id: "hUIrQOTphU",
    description:
      "Screen reader name of the button that takes the Mailchimp tool out of an automation",
  },
});
