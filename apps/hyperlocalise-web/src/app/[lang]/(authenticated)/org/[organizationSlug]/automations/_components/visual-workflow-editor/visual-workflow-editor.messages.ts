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

export const visualWorkflowEditorMessages = defineMessages({
  createPullRequestProvider: {
    defaultMessage: "Provider",
    id: "okDPmI3qNo",
    description: "Repository provider field on the create pull request workflow step",
  },
  createPullRequestConnection: {
    defaultMessage: "Connection ID",
    id: "qGuT2WUUfE",
    description: "Connected provider account identifier on the create pull request workflow step",
  },
  createPullRequestRepositoryId: {
    defaultMessage: "Repository ID",
    id: "BaHe/ZpJD4",
    description: "Provider repository identifier on the create pull request workflow step",
  },
  createPullRequestRepository: {
    defaultMessage: "Repository",
    id: "r3Td5FMK6q",
    description: "Repository owner and name on the create pull request workflow step",
  },
  createPullRequestHeadRef: {
    defaultMessage: "Head branch",
    id: "83a60iPT2B",
    description: "Source branch on the create pull request workflow step",
  },
  createPullRequestBaseRef: {
    defaultMessage: "Base branch",
    id: "zsAyTBrFQu",
    description: "Target branch on the create pull request workflow step",
  },
  createPullRequestChangeReference: {
    defaultMessage: "Change reference",
    id: "lA+6Xwq9JE",
    description: "Prepared commit or change reference on the create pull request workflow step",
  },
  createPullRequestTitle: {
    defaultMessage: "Title",
    id: "TQZbsN8hGh",
    description: "Pull request title field",
  },
  createPullRequestDescription: {
    defaultMessage: "Description",
    id: "19kZtntRDX",
    description: "Pull request description field",
  },
  createPullRequestDraft: {
    defaultMessage: "Create as draft",
    id: "FrGAa5G1mG",
    description: "Draft state checkbox on the create pull request workflow step",
  },
  createPullRequestReviewers: {
    defaultMessage: "Reviewers",
    id: "GSG28mm4gs",
    description: "Comma separated reviewers on the create pull request workflow step",
  },
  createPullRequestLabels: {
    defaultMessage: "Labels",
    id: "E673O+C2tY",
    description: "Comma separated labels on the create pull request workflow step",
  },
  executionChildRuns: {
    defaultMessage: "Child workflow executions",
    id: "TIDKg7QM0N",
    description: "Heading for child workflow runs launched by the selected parent run",
  },
  untitledName: {
    defaultMessage: "Untitled workflow",
    id: "dfVzkj5hWL",
    description: "Default name for a new visual workflow mock",
  },
  previewBadge: {
    defaultMessage: "Preview",
    id: "4LzDIQaYVP",
    description: "Badge indicating the visual editor is a prototype",
  },
  playgroundBadge: {
    defaultMessage: "Playground",
    id: "TzH92UpIsI",
    description: "Badge indicating the visual editor is an interactive playground",
  },
  editorTab: {
    defaultMessage: "Editor",
    id: "sHEScxEFix",
    description: "Top chrome tab for the visual workflow canvas",
  },
  executionsTab: {
    defaultMessage: "Executions",
    id: "hVILFAmMot",
    description: "Top chrome tab for workflow run history",
  },
  comingSoon: {
    defaultMessage: "Coming soon",
    id: "Pbjej2iS6R",
    description: "Tooltip when a visual editor control is not yet implemented",
  },
  previewOnly: {
    defaultMessage: "Preview only",
    id: "1e+6Te6bCx",
    description: "Tooltip for disabled save, share, and inactive controls",
  },
  inactiveLabel: {
    defaultMessage: "Inactive",
    id: "tZkO4BrIat",
    description: "Disabled workflow active-state toggle label",
  },
  activeLabel: {
    defaultMessage: "Active",
    id: "EOnZA0Blf8",
    description: "Label when a visual workflow is active and receiving production triggers",
  },
  pausedLabel: {
    defaultMessage: "Paused",
    id: "wO5LCBiwAW",
    description: "Badge label when a visual workflow is paused",
  },
  executionsLoading: {
    defaultMessage: "Loading runs…",
    id: "2UzN/e58h6",
    description: "Loading state for the visual workflow executions tab",
  },
  executionsLoadFailed: {
    defaultMessage: "Couldn't load runs.",
    id: "ayNIs48XHf",
    description: "Shown in the visual workflow executions tab when its list of runs failed to load",
  },
  executionLoadFailed: {
    defaultMessage: "Couldn't load this run.",
    id: "Thm309V2wG",
    description: "Shown in the visual workflow executions tab when the selected run failed to load",
  },
  executionsEmpty: {
    defaultMessage: "No runs yet. Test the workflow or activate a production trigger.",
    id: "xCzhnb7LDc",
    description: "Empty state for the visual workflow executions list",
  },
  executionsSelectRun: {
    defaultMessage: "Select a run to inspect node-level status.",
    id: "3CTikplBoF",
    description: "Prompt when no run is selected in the executions tab",
  },
  executionsNoNodeRuns: {
    defaultMessage: "No node runs recorded for this execution yet.",
    id: "XDw6P/hnSY",
    description: "Empty node run table in executions detail",
  },
  executionNodeColumn: {
    defaultMessage: "Node",
    id: "U2UH4sKilD",
    description: "Column header for node id in execution detail",
  },
  executionStatusColumn: {
    defaultMessage: "Status",
    id: "86k8CEUaJ5",
    description: "Column header for node status in execution detail",
  },
  save: {
    defaultMessage: "Save",
    id: "U87kn4cxmh",
    description: "Save button in visual workflow chrome",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "4JSF3BIeDZ",
    description: "Save button label while a visual workflow is being saved",
  },
  exportMenu: {
    defaultMessage: "Export",
    id: "besNXCgM6P",
    description: "Button that opens the menu for copying or downloading the workflow JSON",
  },
  exportJson: {
    defaultMessage: "Export JSON",
    id: "NgrKv0XV5y",
    description: "Button that downloads the canonical workflow JSON",
  },
  copyJson: {
    defaultMessage: "Copy JSON",
    id: "/9ZwuXxQ/T",
    description: "Button that copies canonical workflow JSON to the clipboard",
  },
  copiedJson: {
    defaultMessage: "Copied",
    id: "1bqb1Sak4M",
    description: "Confirmation after copying workflow JSON",
  },
  workflowNameLabel: {
    defaultMessage: "Workflow name",
    id: "rkvIw30td+",
    description: "Accessible label for the editable workflow name field",
  },
  addFirstStep: {
    defaultMessage: "Add first step",
    id: "Rrb6+4lhHy",
    description: "Empty canvas button that opens the node picker",
  },
  loadSample: {
    defaultMessage: "Load sample",
    id: "q+y5ruUFmA",
    description: "Empty canvas button that loads the Lead ping demo graph",
  },
  pickerTitle: {
    defaultMessage: "What happens next?",
    id: "7RSUutTUg9",
    description: "Right panel heading when choosing a node to add",
  },
  pickerSearch: {
    defaultMessage: "Search nodes...",
    id: "aJJlFa1d+w",
    description: "Search field placeholder in the visual node picker",
  },
  pickerEmpty: {
    defaultMessage: "No nodes match that search.",
    id: "gPSkb83cu1",
    description: "Empty state when the node picker search has no results",
  },
  categoryTrigger: {
    defaultMessage: "Trigger",
    id: "kHsmQCneif",
    description: "Node picker category for workflow start nodes",
  },
  categoryAction: {
    defaultMessage: "Action",
    id: "YTpu1j7/Q4",
    description: "Node picker category for action nodes",
  },
  categoryLocalization: {
    defaultMessage: "Localization",
    id: "06r9h28Hou",
    description: "Node picker category for translation, review, and QA nodes",
  },
  categoryLogic: {
    defaultMessage: "Logic",
    id: "tSRJft1T5O",
    description: "Node picker category for branching nodes",
  },
  categoryAi: {
    defaultMessage: "AI",
    id: "wSu7uJGqXh",
    description: "Node picker category for AI nodes",
  },
  categoryFlow: {
    defaultMessage: "Flow",
    id: "+67AlzLOTA",
    description: "Node picker category for looping and flow nodes",
  },
  nodeManualTrigger: {
    defaultMessage: "Manual trigger",
    id: "P95aBR9JKj",
    description: "Catalog title for the manual trigger node",
  },
  nodeManualTriggerHint: {
    defaultMessage: "Start this workflow on demand.",
    id: "nSJhwk2yNA",
    description: "Catalog description for the manual trigger node",
  },
  nodeHttp: {
    defaultMessage: "HTTP Request",
    id: "0nEeKtfNhE",
    description: "Catalog title for the HTTP request node",
  },
  nodeHttpHint: {
    defaultMessage: "Call an HTTP endpoint.",
    id: "0ZtcHWwaTp",
    description: "Catalog description for the HTTP request node",
  },
  nodeContentSync: {
    defaultMessage: "Content sync",
    id: "TosoMhOGUj",
    description: "Catalog title for the content sync action node",
  },
  nodeContentSyncHint: {
    defaultMessage: "Pull source files into a project and push ready translations back.",
    id: "CBccpuuEIS",
    description: "Catalog description for the content sync action node",
  },
  nodeCreatePullRequest: {
    defaultMessage: "Create pull request",
    id: "NHj2CAPHnf",
    description: "Catalog title for the create pull request action node",
  },
  nodeCreatePullRequestHint: {
    defaultMessage: "Open a pull or merge request for prepared repository changes.",
    id: "Y72h19rOWZ",
    description: "Catalog description for the create pull request action node",
  },
  nodeMachineTranslate: {
    defaultMessage: "AI translate",
    id: "Yhcf3T+Px/",
    description: "Catalog title for the AI translate node, which translates a source file with AI",
  },
  nodeMachineTranslateHint: {
    defaultMessage: "Translate a source file with AI and translation memory.",
    id: "dPlaDB38Cm",
    description: "Catalog description for the AI translate node",
  },
  nodeCreateTranslationJob: {
    defaultMessage: "Create translation job",
    id: "LpQRt+NA1h",
    description: "Catalog title for the create translation job node",
  },
  nodeCreateTranslationJobHint: {
    defaultMessage: "Create a durable translation job from text or a stored file.",
    id: "15FkZAAWZn",
    description: "Catalog description for the create translation job node",
  },
  nodeCreateTask: {
    defaultMessage: "Assign task",
    id: "xfQ3fcFvbJ",
    description: "Catalog title for the node that assigns translation work to a person",
  },
  nodeCreateTaskHint: {
    defaultMessage: "Give a person a translate, post-edit, or proofread task.",
    id: "mFMIBafAUJ",
    description: "Catalog description for the assign task node",
  },
  nodeApplyJobTemplate: {
    defaultMessage: "Apply job template",
    id: "Au0aHBBfR/",
    description:
      "Catalog title for the node that applies a saved job template: a chain of post-edit and proofread tasks",
  },
  nodeApplyJobTemplateHint: {
    defaultMessage:
      "Make a saved chain of post-edit and proofread tasks for each file and language.",
    id: "dhnrYKmoPZ",
    description: "Catalog description for the apply job template node",
  },
  nodeCheckProgress: {
    defaultMessage: "Check progress",
    id: "Lkk5mrUKMb",
    description: "Catalog title for the translation progress node",
  },
  nodeCheckProgressHint: {
    defaultMessage: "Count translated and approved strings, or wait until they are done.",
    id: "etloN+Y7Fr",
    description: "Catalog description for the translation progress node",
  },
  nodeRunQa: {
    defaultMessage: "Run QA checks",
    id: "gkhaBkZ+GM",
    description: "Catalog title for the translation QA node",
  },
  nodeRunQaHint: {
    defaultMessage: "Check a project's translations for errors and warnings.",
    id: "srA8Bg6NQQ",
    description: "Catalog description for the translation QA node",
  },
  nodeFindStringContext: {
    defaultMessage: "Find string context",
    id: "CwLq4VyZEe",
    description:
      "Catalog title for the step that looks up where each source string is used in code",
  },
  nodeFindStringContextHint: {
    defaultMessage:
      "Search your GitHub, GitLab or Bitbucket repository for where new strings are used and save context for translators.",
    id: "bpJ1xythNM",
    description: "Catalog description for the find string context step",
  },
  findStringContextHint: {
    defaultMessage:
      "Looks up each string of the file in your code and saves what it is, where it shows and how to translate it. Strings that already have context for their current text are skipped. Put this step before Create translation job so the job uses the context.",
    id: "fbQxDPYe82",
    description: "Help text at the top of the find string context step settings",
  },
  findStringContextSourcePath: {
    defaultMessage: "Source file path",
    id: "ndIY35R+tI",
    description:
      "Setting on the find string context step: the source file whose strings are looked up",
  },
  findStringContextBranch: {
    defaultMessage: "Branch",
    id: "uSt5V3Uke0",
    description: "Setting on the find string context step: the project branch of the source file",
  },
  codeRepository: {
    defaultMessage: "Code repository",
    id: "FuYV4j4Nxx",
    description: "Label for the code repository picker on the find string context step",
  },
  findStringContextRepositoryHint: {
    defaultMessage:
      "All project repositories searches the project's linked code repositories (up to three), whatever provider they are on. When the project links none, it searches the workspace's enabled GitHub repositories instead, so link a GitLab or Bitbucket repository to the project or pick one here.",
    id: "3mYcpQiqOI",
    description: "Help text under the repository setting of the find string context step",
  },
  findStringContextOnlyEnabledRepository: {
    defaultMessage: "All project repositories",
    id: "yri6TDrIhH",
    description:
      "Repository option on the find string context step that searches every code repository of the project",
  },
  findStringContextRefresh: {
    defaultMessage: "Look up strings that already have context",
    id: "DjOiF+FSvx",
    description:
      "Checkbox on the find string context step that looks every string up again instead of only new or changed ones",
  },
  findStringContextMaxKeys: {
    defaultMessage: "Most strings per run",
    id: "UrTO3u5T62",
    description:
      "Setting on the find string context step: the limit of strings looked up in one run",
  },
  findStringContextMaxKeysHint: {
    defaultMessage: "Up to {max}. Strings over the limit are looked up on the next run.",
    id: "L2W/rBeeMM",
    description: "Help text under the strings-per-run setting of the find string context step",
  },
  nodeListSourceFiles: {
    defaultMessage: "List source files",
    id: "GowAdbMOGm",
    description: "Catalog title for the list source files node",
  },
  nodeListSourceFilesHint: {
    defaultMessage: "Get a project's source files so later steps can loop over them.",
    id: "LSAb8ph9tQ",
    description: "Catalog description for the list source files node",
  },
  nodePromoteToMasterTm: {
    defaultMessage: "Promote to Master TM",
    id: "v0B7vS25je",
    description: "Catalog title for the step that promotes approved translations into Master TMs",
  },
  nodePromoteToMasterTmHint: {
    defaultMessage: "Write a project's approved translations into its Master TMs.",
    id: "QYsBRb+B8z",
    description:
      "Catalog description for the step that promotes approved translations into Master TMs",
  },
  promoteTargetLocale: {
    defaultMessage: "Language (optional)",
    id: "tX8ZErGJAy",
    description: "Setting on the Promote to Master TM step that promotes only one language",
  },
  promoteTargetLocaleHint: {
    defaultMessage: "For example fr-FR. Leave it empty to promote every language.",
    id: "vdnSMw32no",
    description: "Help text under the language setting of the Promote to Master TM step",
  },
  nodeListReviewWork: {
    defaultMessage: "List work to review",
    id: "x6+CVCpXnQ",
    description: "Catalog title for the step that lists files and languages with review work",
  },
  nodeListReviewWorkHint: {
    defaultMessage:
      "Find each file and language with translations waiting for review that nobody has a task for.",
    id: "zdITXRNL2Q",
    description: "Catalog description for the step that lists files and languages with review work",
  },
  nodeFileRead: {
    defaultMessage: "Read file",
    id: "4+YLajE++n",
    description: "Catalog title for the stored file read node",
  },
  nodeFileReadHint: {
    defaultMessage: "Read bounded content and metadata from a stored file.",
    id: "7sT5Pqjjvw",
    description: "Catalog description for the stored file read node",
  },
  nodeFileWrite: {
    defaultMessage: "Write file",
    id: "q+TRkEIOsF",
    description: "Catalog title for the stored file write node",
  },
  nodeFileWriteHint: {
    defaultMessage: "Create an idempotent stored file with provenance.",
    id: "65k6GaEuoy",
    description: "Catalog description for the stored file write node",
  },
  nodeFileConvert: {
    defaultMessage: "Convert file",
    id: "/PvtDEahT8",
    description: "Catalog title for the localisation file conversion node",
  },
  nodeFileConvertHint: {
    defaultMessage: "Create a derived file in a supported localisation format.",
    id: "HoJLi2H4IT",
    description: "Catalog description for the localisation file conversion node",
  },
  nodeUpdateJob: {
    defaultMessage: "Update job",
    id: "QqqMJ6Bi0e",
    description: "Catalog title for the update job node",
  },
  nodeUpdateJobHint: {
    defaultMessage: "Reassign or rename a translation job.",
    id: "/GRdyQXYQY",
    description: "Catalog description for the update job node",
  },
  nodePickAssignee: {
    defaultMessage: "Pick assignee",
    id: "5V5XZ84WTf",
    description: "Catalog title for the step that chooses who does a piece of work",
  },
  nodePickAssigneeHint: {
    defaultMessage: "Choose who does the work by locale, job type, size or due date.",
    id: "XcM+L9PS+A",
    description: "Catalog description for the pick assignee step",
  },
  nodeCrowdinPreTranslate: {
    defaultMessage: "Crowdin pre-translate",
    id: "FjC75ZSZ0M",
    description: "Catalog title for the Crowdin pre-translate node",
  },
  nodeCrowdinPreTranslateHint: {
    defaultMessage: "Pre-translate Crowdin files with translation memory, MT, or AI.",
    id: "8vUA93J/PV",
    description: "Catalog description for the Crowdin pre-translate node",
  },
  nodeCrowdinCreateTask: {
    defaultMessage: "Crowdin task",
    id: "4cSF1gEJIK",
    description: "Catalog title for the node that creates Crowdin tasks",
  },
  nodeCrowdinCreateTaskHint: {
    defaultMessage: "Create a Crowdin translate or proofread task for each language.",
    id: "vgEORG2zYO",
    description: "Catalog description for the Crowdin task node",
  },
  nodeCrowdinCheckProgress: {
    defaultMessage: "Crowdin progress",
    id: "NFtE+2yAq9",
    description: "Catalog title for the Crowdin progress node",
  },
  nodeCrowdinCheckProgressHint: {
    defaultMessage: "Check Crowdin progress and tasks, or wait until they are done.",
    id: "AIftE8iyYl",
    description: "Catalog description for the Crowdin progress node",
  },
  nodeTmsCreateJob: {
    defaultMessage: "TMS job",
    id: "PgnjBhJ5Wr",
    description: "Catalog title for the step that opens a job in Smartling, Phrase or Lokalise",
  },
  nodeTmsCreateJobHint: {
    defaultMessage: "Send a file to Smartling, Phrase or Lokalise and open a job for it.",
    id: "LtGJcRT6P+",
    description: "Catalog description for the TMS job step",
  },
  nodeTmsCheckProgress: {
    defaultMessage: "TMS progress",
    id: "s3bj4xnpov",
    description: "Catalog title for the step that reads the progress of TMS jobs",
  },
  nodeTmsCheckProgressHint: {
    defaultMessage: "Check jobs in Smartling, Phrase or Lokalise, or find the late ones.",
    id: "nBda8I9VO/",
    description: "Catalog description for the TMS progress step",
  },
  nodeTmsGetTranslations: {
    defaultMessage: "Get translations from TMS",
    id: "I4e+sjSr3t",
    description: "Catalog title for the step that brings translations back from a TMS",
  },
  nodeTmsGetTranslationsHint: {
    defaultMessage: "Bring finished translations of TMS jobs back into the project.",
    id: "sRI50ejcPB",
    description: "Catalog description for the step that brings translations back from a TMS",
  },
  nodeIf: {
    defaultMessage: "If",
    id: "5ECVkGCnpd",
    description: "Catalog title for the if/else node",
  },
  nodeIfHint: {
    defaultMessage: "Branch on a condition.",
    id: "N80yyF08UZ",
    description: "Catalog description for the if/else node",
  },
  nodeSwitch: {
    defaultMessage: "Switch",
    id: "Qb8e9HBTwT",
    description: "Catalog title for the switch node",
  },
  nodeSwitchHint: {
    defaultMessage: "Route to one of several branches.",
    id: "eGggF69cbr",
    description: "Catalog description for the switch node",
  },
  nodeSet: {
    defaultMessage: "Set fields",
    id: "DQLb5tVkm8",
    description: "Catalog title for the set fields node",
  },
  nodeSetHint: {
    defaultMessage: "Assign values into the workflow context.",
    id: "ZXPdUvtPkF",
    description: "Catalog description for the set fields node",
  },
  nodeCreateObject: {
    defaultMessage: "Create object",
    id: "RHGI6JYY/i",
    description: "Catalog title for the create object node",
  },
  nodeCreateObjectHint: {
    defaultMessage: "Construct an object from named typed values.",
    id: "TfUCgJttWd",
    description: "Catalog description for the create object node",
  },
  nodeMergeObjects: {
    defaultMessage: "Merge objects",
    id: "Wj5eGg6F2i",
    description: "Catalog title for the merge objects node",
  },
  nodeMergeObjectsHint: {
    defaultMessage: "Combine objects with an explicit conflict policy.",
    id: "EFqMJ3jrZJ",
    description: "Catalog description for the merge objects node",
  },
  nodeSelectPath: {
    defaultMessage: "Get field",
    id: "jWbeH4RHvb",
    description: "Catalog title for the select path node",
  },
  nodeSelectPathHint: {
    defaultMessage: "Read a typed value from an object or array using a safe path.",
    id: "ODA33nKLhj",
    description: "Catalog description for the select path node",
  },
  nodeCoalesce: {
    defaultMessage: "Default value",
    id: "JCapINfSoY",
    description: "Catalog title for the coalesce node",
  },
  nodeCoalesceHint: {
    defaultMessage: "Return the first available value from an ordered list.",
    id: "Y6e1UDu/Ic",
    description: "Catalog description for the coalesce node",
  },
  nodeCompare: {
    defaultMessage: "Compare",
    id: "2chGT4Q88W",
    description: "Catalog title for the compare and boolean operators node",
  },
  nodeCompareHint: {
    defaultMessage: "Compare typed values or combine boolean predicates.",
    id: "BWn4lTVOW+",
    description: "Catalog description for the compare and boolean operators node",
  },
  nodeJsonParse: {
    defaultMessage: "Parse JSON",
    id: "Xpq2AJzIub",
    description: "Catalog title for the JSON parse node",
  },
  nodeTextTemplate: {
    defaultMessage: "Text template",
    id: "kHRyfEFkVF",
    description: "Catalog title for the text template node",
  },
  nodeTextTemplateHint: {
    defaultMessage: "Build text from literals and named typed inputs.",
    id: "DvvgU2P+3/",
    description: "Catalog description for the text template node",
  },
  nodeConcatenate: {
    defaultMessage: "Concatenate text",
    id: "Al2nTSfxH3",
    description: "Catalog title for the concatenate node",
  },
  nodeConcatenateHint: {
    defaultMessage: "Join literal and typed input segments in a stable order.",
    id: "B2f/NlfEAd",
    description: "Catalog description for the concatenate node",
  },
  nodeJsonParseHint: {
    defaultMessage: "Parse JSON text into a structured value.",
    id: "x5b2BktTkL",
    description: "Catalog description for the JSON parse node",
  },
  nodeJsonStringify: {
    defaultMessage: "Stringify JSON",
    id: "ohWq8Fp+QJ",
    description: "Catalog title for the JSON stringify node",
  },
  nodeJsonStringifyHint: {
    defaultMessage: "Serialize a structured value as JSON text.",
    id: "5GsfnkqQvS",
    description: "Catalog description for the JSON stringify node",
  },
  nodeSchemaValidate: {
    defaultMessage: "Validate schema",
    id: "YoEqgQgzqb",
    description: "Catalog title for the schema validation node",
  },
  nodeSchemaValidateHint: {
    defaultMessage: "Validate a value against a bounded structured schema.",
    id: "L13hAmUXIJ",
    description: "Catalog description for the schema validation node",
  },
  jsonParseText: {
    defaultMessage: "JSON text",
    id: "f5XgyzsBIQ",
    description: "Parse JSON node text input label",
  },
  jsonParseTextHint: {
    defaultMessage: "Enter JSON text or connect a string output from an earlier step.",
    id: "RhYn29mibB",
    description: "Parse JSON node text input help",
  },
  jsonStringifyValue: {
    defaultMessage: "Value",
    id: "bIBIV/XSnS",
    description: "Stringify JSON node value input label",
  },
  schemaValidateValue: {
    defaultMessage: "Value",
    id: "ZJ57VYQVaQ",
    description: "Schema validation node value input label",
  },
  schemaValidateSchema: {
    defaultMessage: "Schema",
    id: "ACmO8h4/+b",
    description: "Schema validation node schema input label",
  },
  schemaValidateSchemaHint: {
    defaultMessage: "Use a bounded JSON Schema object. Remote references are not supported.",
    id: "YjRk5tT6GE",
    description: "Schema validation node schema input help",
  },
  compareOperator: {
    defaultMessage: "Operator",
    id: "dCCEY6kz9i",
    description: "Compare node operator label",
  },
  compareOperands: {
    defaultMessage: "Values",
    id: "njxiURMl+2",
    description: "Compare node operand list heading",
  },
  compareOperandName: {
    defaultMessage: "Value {index} name",
    id: "XJR0C7/H1v",
    description: "Compare operand name",
  },
  compareOperandType: {
    defaultMessage: "Value {index} type",
    id: "eXV1+dyKel",
    description: "Compare operand type",
  },
  addCompareOperand: {
    defaultMessage: "Add condition",
    id: "AkRNBWljz9",
    description: "Add a boolean condition to Compare",
  },
  removeCompareOperand: {
    defaultMessage: "Remove condition {index}",
    id: "AS1Jb1Fn/X",
    description: "Remove a boolean condition from Compare",
  },
  compareLocaleEnabled: {
    defaultMessage: "Use locale-aware string comparison",
    id: "dAqONPnRrf",
    description: "Enable locale-aware comparison",
  },
  compareLocale: {
    defaultMessage: "Locale",
    id: "O+MFwwsPPs",
    description: "Compare locale input label",
  },
  compareSensitivity: {
    defaultMessage: "Sensitivity",
    id: "dhCHuarVuj",
    description: "Compare collation sensitivity label",
  },
  compareEqual: { defaultMessage: "Equals", id: "xlj1vkYPSY", description: "Equals operator" },
  compareNotEqual: {
    defaultMessage: "Does not equal",
    id: "EuDRqs/vI3",
    description: "Not equal operator",
  },
  compareGreaterThan: {
    defaultMessage: "Greater than",
    id: "fntWWIAzLn",
    description: "Greater than operator",
  },
  compareGreaterThanOrEqual: {
    defaultMessage: "Greater than or equal",
    id: "0C/YKQiT4r",
    description: "Greater than or equal operator",
  },
  compareLessThan: {
    defaultMessage: "Less than",
    id: "va2mte2j4z",
    description: "Less than operator",
  },
  compareLessThanOrEqual: {
    defaultMessage: "Less than or equal",
    id: "pvRSTX9opI",
    description: "Less than or equal operator",
  },
  compareContains: {
    defaultMessage: "Contains",
    id: "f8G+byGKq6",
    description: "Contains operator",
  },
  compareStartsWith: {
    defaultMessage: "Starts with",
    id: "CkGJqwlYH7",
    description: "Starts with operator",
  },
  compareEndsWith: {
    defaultMessage: "Ends with",
    id: "qb04+Om/Pt",
    description: "Ends with operator",
  },
  compareAnd: { defaultMessage: "AND", id: "IjB6PL5Pbn", description: "Boolean AND operator" },
  compareOr: { defaultMessage: "OR", id: "fymXCpx8Nq", description: "Boolean OR operator" },
  compareNot: { defaultMessage: "NOT", id: "WNvJxgRGRU", description: "Boolean NOT operator" },
  coalesceInputs: {
    defaultMessage: "Ordered values",
    id: "MkbQjfMTez",
    description: "Coalesce input list heading",
  },
  coalesceInputName: {
    defaultMessage: "Value {index} name",
    id: "D/faoWI8RU",
    description: "Coalesce input name",
  },
  coalesceInputType: {
    defaultMessage: "Value {index} type",
    id: "MIg3Z6IKsj",
    description: "Coalesce input type",
  },
  coalesceUseDefault: {
    defaultMessage: "Use an inline default when this value is missing",
    id: "DoLTEHWiIY",
    description: "Coalesce inline default toggle",
  },
  coalesceInputDefault: {
    defaultMessage: "Value {index} default",
    id: "kvULP2fnaS",
    description: "Coalesce inline default input",
  },
  moveCoalesceInputUp: {
    defaultMessage: "Move value {index} up",
    id: "rBsLPnxGVI",
    description: "Move a Coalesce input earlier",
  },
  moveCoalesceInputDown: {
    defaultMessage: "Move value {index} down",
    id: "5Hth+Ot9Y5",
    description: "Move a Coalesce input later",
  },
  removeCoalesceInput: {
    defaultMessage: "Remove value {index}",
    id: "+YutChOmrJ",
    description: "Remove a Coalesce input",
  },
  addCoalesceInput: {
    defaultMessage: "Add value",
    id: "4qQ8w1wkBs",
    description: "Add a Coalesce input",
  },
  coalesceMissingValues: {
    defaultMessage: "Treat as missing",
    id: "qz5T3p0D5s",
    description: "Coalesce missing value policies heading",
  },
  coalesceTreatNullAsMissing: {
    defaultMessage: "Null",
    id: "UzoZZwyTmn",
    description: "Treat null as missing",
  },
  coalesceTreatEmptyStringAsMissing: {
    defaultMessage: "Empty strings",
    id: "Epdqy+744r",
    description: "Treat empty strings as missing",
  },
  coalesceTreatEmptyArrayAsMissing: {
    defaultMessage: "Empty arrays",
    id: "G/w7K4ugTL",
    description: "Treat empty arrays as missing",
  },
  coalesceTreatEmptyObjectAsMissing: {
    defaultMessage: "Empty objects",
    id: "kPeBr6eZSu",
    description: "Treat empty objects as missing",
  },
  selectPathPath: {
    defaultMessage: "Path",
    id: "DIXy7xfZhs",
    description: "Select Path path setting",
  },
  selectPathPathDescription: {
    defaultMessage:
      "Use dots for object keys and brackets for array indexes, for example customer.orders[0].id.",
    id: "/9bgfNfWmW",
    description: "Help for Select Path path syntax",
  },
  selectPathOutputType: {
    defaultMessage: "Output type",
    id: "S6w+8rFpja",
    description: "Select Path declared output type setting",
  },
  selectPathMissingBehavior: {
    defaultMessage: "When the path is missing",
    id: "qG8OM8M72u",
    description: "Select Path missing value behavior setting",
  },
  selectPathMissingError: {
    defaultMessage: "Fail the step",
    id: "oRNiCCPUi7",
    description: "Select Path missing path error option",
  },
  selectPathMissingOptional: {
    defaultMessage: "Return an optional value",
    id: "aKysXi8qyT",
    description: "Select Path optional missing value option",
  },
  selectPathMissingDefault: {
    defaultMessage: "Use a default value",
    id: "dTqGntxrW3",
    description: "Select Path default missing value option",
  },
  selectPathDefaultValue: {
    defaultMessage: "Default value",
    id: "tt72kIaGyn",
    description: "Select Path default value input",
  },
  createObjectFields: {
    defaultMessage: "Create object fields",
    id: "XmEYDXugqn",
    description: "Create Object field list heading",
  },
  createObjectFieldsEmpty: {
    defaultMessage: "Add a named field to construct an object.",
    id: "kO17DbZxuG",
    description: "Empty Create Object field list help",
  },
  createObjectFieldName: {
    defaultMessage: "Object field {index} name",
    id: "Ha0TLn977I",
    description: "Create Object field name input",
  },
  createObjectFieldType: {
    defaultMessage: "Object field {index} type",
    id: "rh2+BteZ5e",
    description: "Create Object field type selector",
  },
  createObjectFieldDefault: {
    defaultMessage: "Object field {index} default",
    id: "qOKUAtOaFb",
    description: "Create Object field default value input",
  },
  createObjectUseDefault: {
    defaultMessage: "Use inline default",
    id: "VoaTgvMGb7",
    description: "Create Object checkbox to store an inline default value",
  },
  addCreateObjectField: {
    defaultMessage: "Add object field",
    id: "KdJvt1B/0f",
    description: "Add a Create Object field",
  },
  removeCreateObjectField: {
    defaultMessage: "Remove object field {index}",
    id: "BHHt9+y7Na",
    description: "Remove a Create Object field",
  },
  moveCreateObjectFieldUp: {
    defaultMessage: "Move object field {index} up",
    id: "8bubQShwFP",
    description: "Move a Create Object field upward",
  },
  moveCreateObjectFieldDown: {
    defaultMessage: "Move object field {index} down",
    id: "nB3IXQfE4i",
    description: "Move a Create Object field downward",
  },
  mergeObjectsConflictPolicy: {
    defaultMessage: "Conflict policy",
    id: "Z3cwlcqzDt",
    description: "Merge Objects conflict policy field",
  },
  mergeObjectsConflictReject: {
    defaultMessage: "Reject conflicts",
    id: "JlldqkR4C6",
    description: "Merge Objects policy that fails when keys overlap",
  },
  mergeObjectsConflictFirstWins: {
    defaultMessage: "First object wins",
    id: "GaqidMa6rb",
    description: "Merge Objects policy that keeps the earlier overlapping value",
  },
  mergeObjectsConflictLastWins: {
    defaultMessage: "Last object wins",
    id: "nWyqpLBFh/",
    description: "Merge Objects policy that keeps the later overlapping value",
  },
  mergeObjectsInputs: {
    defaultMessage: "Objects to merge",
    id: "Dx5wD+SCfe",
    description: "Merge Objects input list",
  },
  mergeObjectsInputName: {
    defaultMessage: "Merge object {index} name",
    id: "f/XNJ63dud",
    description: "Merge Objects input name field",
  },
  addMergeObjectsInput: {
    defaultMessage: "Add object input",
    id: "3PWsvMVfTw",
    description: "Add a Merge Objects input",
  },
  removeMergeObjectsInput: {
    defaultMessage: "Remove merge object {index}",
    id: "PV2k2eiaiP",
    description: "Remove a Merge Objects input",
  },
  moveMergeObjectsInputUp: {
    defaultMessage: "Move merge object {index} up",
    id: "gO4ZluW8Rk",
    description: "Move a Merge Objects input upward",
  },
  moveMergeObjectsInputDown: {
    defaultMessage: "Move merge object {index} down",
    id: "gBrgYSI8np",
    description: "Move a Merge Objects input downward",
  },
  nodeAi: {
    defaultMessage: "AI Agent",
    id: "mHug8Cyl7z",
    description: "Catalog title for the AI agent stub node",
  },
  nodeAiHint: {
    defaultMessage: "Placeholder agent step with tools.",
    id: "vQvodKQirM",
    description: "Catalog description for the AI agent stub node",
  },
  nodeDecide: {
    defaultMessage: "Decide",
    id: "Zt16yXKiyN",
    description:
      "Catalog title for the Decide node, which answers typed questions with a decision model",
  },
  nodeDecideHint: {
    defaultMessage:
      "Answer Yes/No, Choice or Score questions about text, images or video, and branch on the answer.",
    id: "BYdxdkYV0g",
    description: "Catalog description for the Decide node",
  },
  yesHandle: {
    defaultMessage: "yes",
    id: "ROUovJ6ey1",
    description: "Label on the Yes output handle of a Decide node",
  },
  noHandle: {
    defaultMessage: "no",
    id: "yi8hqViSiQ",
    description: "Label on the No output handle of a Decide node",
  },
  uncertainHandle: {
    defaultMessage: "uncertain",
    id: "LqZQR90AqD",
    description:
      "Label on the Uncertain output handle of a Decide node, taken when the answer is below the confidence threshold",
  },
  nodeLoop: {
    defaultMessage: "Loop",
    id: "0dJl0iGob6",
    description: "Catalog title for the for-each placeholder node",
  },
  nodeLoopHint: {
    defaultMessage: "Iterate over a collection sequentially.",
    id: "UBB7DkzFVO",
    description: "Catalog description for the for-each node",
  },
  nodeArrayTransform: {
    defaultMessage: "Array transform",
    id: "ZkImYkaYlt",
    description: "Catalog title for the array transform node",
  },
  nodeArrayTransformHint: {
    defaultMessage: "Filter, map, reduce, or find values in an ordered collection.",
    id: "5VQvCOhS8Q",
    description: "Catalog description for the array transform node",
  },
  nodeScheduledTrigger: {
    defaultMessage: "Schedule",
    id: "Q6fTrZjDFK",
    description: "Catalog title for the scheduled trigger node",
  },
  nodeScheduledTriggerHint: {
    defaultMessage: "Run on a recurring schedule.",
    id: "K8Rm2vBkxl",
    description: "Catalog description for the scheduled trigger node",
  },
  nodeGithubTrigger: {
    defaultMessage: "GitHub",
    id: "X6j8iQtiXf",
    description: "Catalog title for the GitHub trigger node",
  },
  nodeGithubTriggerHint: {
    defaultMessage: "Start when a repository event occurs.",
    id: "oJs8Cbpwe6",
    description: "Catalog description for the GitHub trigger node",
  },
  nodeSourceUploadTrigger: {
    defaultMessage: "Source upload",
    id: "3v87yVdwpX",
    description: "Catalog title for the source upload trigger node",
  },
  nodeSourceUploadTriggerHint: {
    defaultMessage: "Start when a source file is uploaded.",
    id: "96dcZwdhGc",
    description: "Catalog description for the source upload trigger node",
  },
  nodeJobChangedTrigger: {
    defaultMessage: "Job changed",
    id: "0Y+bOOsSA1",
    description: "Catalog title for the job changed trigger node",
  },
  nodeJobChangedTriggerHint: {
    defaultMessage:
      "Start when a job is created, changes status, is reassigned, or gets a new due date, title or description.",
    id: "YUtxC0iqlQ",
    description: "Catalog description for the job changed trigger node",
  },
  nodeTranslationAsSource: {
    defaultMessage: "Use translation as source",
    id: "yKQkhh2Nxy",
    description:
      "Catalog title for the step that sends a file's approved translation to another project as its source file",
  },
  nodeTranslationAsSourceHint: {
    defaultMessage:
      "Send a finished task's approved translation to another project as its source file.",
    id: "1bycYfb4oW",
    description: "Catalog description for the use translation as source step",
  },
  translationAsSourceDestination: {
    defaultMessage: "Send to project",
    id: "gCwJ0sQiJR",
    description:
      "Project picker label for the use translation as source step: the project that takes the file as its source",
  },
  translationAsSourceHint: {
    defaultMessage:
      "The file is sent once every string is approved. Until then the step fails, and the run can be retried.",
    id: "9eLvYD6Mmc",
    description: "Help text above the settings of the use translation as source step",
  },
  translationAsSourceJobIdHint: {
    defaultMessage:
      "The finished task, from a Job changed trigger with Job kinds set to Proofread and New status set to Succeeded.",
    id: "X9/tMTQPl+",
    description: "Help text under the Job ID setting of the use translation as source step",
  },
  translationAsSourceDestinationHint: {
    defaultMessage: "Its source language must be one the task's project translates into.",
    id: "Qne7ssswyd",
    description:
      "Help text under the Send to project setting of the use translation as source step",
  },
  jobChangedProject: {
    defaultMessage: "Project",
    id: "AYk2MYcXaX",
    description: "Project picker label for the job changed trigger",
  },
  jobChangedEventTypes: {
    defaultMessage: "Changes",
    id: "v1D5AwYN+5",
    description: "Label above the job change type checkboxes on the job changed trigger",
  },
  jobChangedEventCreated: {
    defaultMessage: "Job created",
    id: "OzxhHflCxK",
    description: "Checkbox on the job changed trigger for runs when a job is created",
  },
  jobChangedEventStatusChanged: {
    defaultMessage: "Status changed",
    id: "U9+1FmfAQd",
    description: "Checkbox on the job changed trigger for runs when a job changes status",
  },
  jobChangedEventAssigneeChanged: {
    defaultMessage: "Assignee changed",
    id: "YQQTccmttg",
    description: "Checkbox on the job changed trigger for runs when a job is reassigned",
  },
  jobChangedEventDueDateChanged: {
    defaultMessage: "Due date changed",
    id: "wPTA4YSzzl",
    description: "Checkbox on the job changed trigger for runs when a job's due date changes",
  },
  jobChangedEventUrgencyChanged: {
    defaultMessage: "Marked as urgent or not",
    id: "8I8ZXoUXME",
    description:
      "Checkbox on the job changed trigger for runs when a job or a file in it is marked as urgent, or no longer is",
  },
  jobChangedEventDetailsChanged: {
    defaultMessage: "Title or description changed",
    id: "9VyHOZMJ55",
    description:
      "Checkbox on the job changed trigger for runs when a job's title or description changes",
  },
  jobChangedJobKinds: {
    defaultMessage: "Job kinds",
    id: "DIOqVd1e6E",
    description: "Label above the job kind checkboxes on the job changed trigger",
  },
  jobChangedToStatuses: {
    defaultMessage: "New status",
    id: "HomH2bbon7",
    description: "Label above the status checkboxes on the job changed trigger",
  },
  jobChangedFiltersHint: {
    defaultMessage: "Leave a group unticked to match all of it.",
    id: "7CQNMRs4uT",
    description:
      "Hint under the job changed trigger filters explaining that an empty group matches everything",
  },
  jobKindTranslation: {
    defaultMessage: "Translation",
    id: "sZQGYSlu1H",
    description: "Job kind option on the job changed trigger",
  },
  jobKindResearch: {
    defaultMessage: "Research",
    id: "reIlcT0QRC",
    description: "Job kind option on the job changed trigger",
  },
  jobKindReview: {
    defaultMessage: "Review",
    id: "O+emHrgUxr",
    description: "Job kind option on the job changed trigger",
  },
  jobKindPostEdit: {
    defaultMessage: "Post-edit",
    id: "OOGPf6At4J",
    description: "Job kind checkbox on the job changed trigger: a post-edit task for a person",
  },
  jobKindProofread: {
    defaultMessage: "Proofread",
    id: "T2vE02BwKa",
    description: "Job kind option on the job changed trigger",
  },
  jobKindSync: {
    defaultMessage: "Sync",
    id: "y2+HBcJTpS",
    description: "Job kind option on the job changed trigger",
  },
  jobKindAssetManagement: {
    defaultMessage: "Asset management",
    id: "sLTQn6B7e0",
    description: "Job kind option on the job changed trigger",
  },
  jobStatusQueued: {
    defaultMessage: "Queued",
    id: "79V3a1PcwL",
    description: "Job status option on the job changed trigger",
  },
  jobStatusRunning: {
    defaultMessage: "Running",
    id: "mJu4OMDjxt",
    description: "Job status option on the job changed trigger",
  },
  jobStatusSucceeded: {
    defaultMessage: "Succeeded",
    id: "rzBQEN3n2o",
    description: "Job status option on the job changed trigger",
  },
  jobStatusFailed: {
    defaultMessage: "Failed",
    id: "kGodH9H/M5",
    description: "Job status option on the job changed trigger",
  },
  jobStatusWaitingForReview: {
    defaultMessage: "Waiting for review",
    id: "0G2aUMQEkR",
    description: "Job status option on the job changed trigger",
  },
  jobStatusCancelled: {
    defaultMessage: "Cancelled",
    id: "Q1GxejEHOl",
    description: "Job status option on the job changed trigger",
  },
  nodeWebhookTrigger: {
    defaultMessage: "Webhook",
    id: "2kMmbwiZt+",
    description: "Catalog title for the webhook trigger node",
  },
  nodeWebhookTriggerHint: {
    defaultMessage: "Start when another system sends a request to the workflow's URL.",
    id: "me7VnT9zcz",
    description: "Catalog description for the webhook trigger node",
  },
  nodeNotifySlack: {
    defaultMessage: "Notify Slack",
    id: "t2I2Yj3t0M",
    description: "Catalog title for the notify Slack action node",
  },
  nodeNotifySlackHint: {
    defaultMessage: "Send a Slack message to a channel.",
    id: "5/GGmNLCh0",
    description: "Catalog description for the notify Slack action node",
  },
  nodeNotifyEmail: {
    defaultMessage: "Send email",
    id: "EfYrVZH3dW",
    description: "Catalog title for the notify email action node",
  },
  nodeNotifyEmailHint: {
    defaultMessage: "Send a transactional email through Resend or SendGrid.",
    id: "Crp/piiRbB",
    description: "Catalog description for the notify email action node",
  },
  addNode: {
    defaultMessage: "Add node",
    id: "H541+RZh2a",
    description: "Accessible label for the plus control that opens the node picker",
  },
  stepPanel: {
    defaultMessage: "Workflow steps",
    id: "NUsQy/82EP",
    description: "Accessible name of the side panel where people pick and set up workflow steps",
  },
  addNodeFromHandle: {
    defaultMessage: "Add node from {handle}",
    id: "8UCB2eKoiL",
    description: "Accessible label for a per-output quick-add control on a node handle",
  },
  contextPickerTitle: {
    defaultMessage: "Add a step",
    id: "I4W/7/gfOu",
    description: "Heading of the menu that appears when adding a step on the canvas",
  },
  insertOnWire: {
    defaultMessage: "Insert a step on this wire",
    id: "opXOXg+I3A",
    description: "Accessible label for the plus control in the middle of a workflow wire",
  },
  duplicateNodes: {
    defaultMessage: "Duplicate",
    id: "xdd2UBxiby",
    description: "Shortcut label for duplicating the selected workflow steps",
  },
  backToPicker: {
    defaultMessage: "Back",
    id: "OJJq7qIvtH",
    description: "Button to leave node config and return to the picker",
  },
  configTitle: {
    defaultMessage: "Configure step",
    id: "t4mVRTnKLW",
    description: "Right panel heading when a node is selected",
  },
  stepSettingsTabs: {
    defaultMessage: "Step settings",
    id: "kzH21n29Rp",
    description:
      "Accessible name of the tabs that switch between the parts of a workflow step's settings",
  },
  ifStepFails: {
    defaultMessage: "If this step fails",
    id: "wBBk0AbwLo",
    description:
      "Heading of the collapsed part of a workflow step's settings that holds its error behaviour",
  },
  insertField: {
    defaultMessage: "Insert a field into {label}",
    id: "7zsudhIRfP",
    description:
      "Accessible name of the button that puts a field of an earlier workflow step into a setting's text; {label} is the setting",
  },
  insertFieldTitle: {
    defaultMessage: "Insert a field from an earlier step",
    id: "it+CxLEVkH",
    description:
      "Tooltip of the button that puts a field of an earlier workflow step into a setting's text",
  },
  insertFieldSearch: {
    defaultMessage: "Find a field",
    id: "V2whWmooom",
    description: "Search box of the menu that lists the fields of earlier workflow steps",
  },
  insertFieldEmpty: {
    defaultMessage: "No fields from earlier steps.",
    id: "u9Qg5J09WM",
    description: "Shown when the menu of fields from earlier workflow steps has nothing to list",
  },
  fieldReferenceUnavailable: {
    defaultMessage: "{reference} cannot be read here: that step does not run before this one.",
    id: "WYSFWtMM/n",
    description:
      "Tooltip of a field pill in a workflow step's setting whose step is gone or runs later; reference is the step and field, such as 'HTTP request › status'",
  },
  connectOnCanvas: {
    defaultMessage: "Connect this on the canvas.",
    id: "hLqs+EeEG8",
    description:
      "Shown in place of the editor of a workflow step setting that only a data wire can feed",
  },
  disconnectInput: {
    defaultMessage: "Disconnect",
    id: "kEhYEqOX8G",
    description: "Button that removes the data wire feeding a workflow step's setting",
  },
  removeBinding: {
    defaultMessage: "Remove",
    id: "cRhF5oMlHA",
    description: "Button that removes the stored binding feeding a workflow step's setting",
  },
  fixedValueSource: {
    defaultMessage: "Fixed value",
    id: "Dhw0m5NXT1",
    description:
      "Name of a stored literal binding shown as the source of a workflow step's setting",
  },
  templateSource: {
    defaultMessage: "Template",
    id: "2+el5hYSzQ",
    description:
      "Name of a stored template binding shown as the source of a workflow step's setting",
  },
  credentialSource: {
    defaultMessage: "Saved credential",
    id: "FWjftu2kiI",
    description:
      "Name of a stored credential binding shown as the source of a workflow step's setting",
  },
  configurationTab: {
    defaultMessage: "Configuration",
    id: "GxutMPC4gp",
    description: "Tab of a workflow step's settings that holds the step's own form",
  },
  outputsTab: {
    defaultMessage: "Outputs",
    id: "mqq6dTwRZM",
    description: "Visual workflow editor control",
  },
  testTab: {
    defaultMessage: "Test",
    id: "VjG0Zt9Hr8",
    description:
      "Tab of a workflow step's settings that holds the values the step uses in a test run",
  },
  testDataTriggerDescription: {
    defaultMessage:
      "The event this trigger passes on when you test the workflow. Real runs use the real event.",
    id: "kC1soSUZq7",
    description: "Explains the Test tab of a workflow trigger",
  },
  testDataActionDescription: {
    defaultMessage:
      "What this step returns in a test run while it uses its test data, in place of doing its work. Nothing is made up: a value left empty stops the test.",
    id: "kHvyGVv5TJ",
    description: "Explains the Test tab of a workflow step that calls out to another service",
  },
  testDataFillExamples: {
    defaultMessage: "Fill with examples",
    id: "kN6qwzFh/5",
    description:
      "Button on a workflow step's Test tab that writes example values into its empty fields",
  },
  testDataUseLastRun: {
    defaultMessage: "Use last run",
    id: "JVogogkuBP",
    description:
      "Button on a workflow step's Test tab that copies the step's output from the last run",
  },
  testDataClear: {
    defaultMessage: "Clear",
    id: "1U9PZ5VcN2",
    description: "Button on a workflow step's Test tab that removes all its test values",
  },
  testDataOptional: {
    defaultMessage: "optional",
    id: "Bb2iyK74xB",
    description: "Marks a test value a workflow step can do without",
  },
  testDataNeeded: {
    defaultMessage: "Needed for a test run.",
    id: "zRCtWtCl4W",
    description: "Under an empty required test value of a workflow step",
  },
  testDataReadByStep: {
    defaultMessage: "Another step reads this, so a test run needs it.",
    id: "NbAZVkN3TH",
    description: "Under an empty optional test value that another workflow step uses",
  },
  testDataNotSet: {
    defaultMessage: "Not set",
    id: "wQGnFQYS2q",
    description: "Placeholder of a true or false test value that has no value yet",
  },
  testDataChooseProject: {
    defaultMessage: "Choose a project",
    id: "zDoKlB01Q1",
    description: "Placeholder of the project picker on a workflow trigger's Test tab",
  },
  testDataJson: {
    defaultMessage: "All test data (JSON)",
    id: "T17lvAfQL0",
    description: "Label of the box that shows all of a workflow step's test values as JSON",
  },
  testDataInvalidJson: {
    defaultMessage: "Enter valid JSON.",
    id: "JQuMZXhBtU",
    description: "Under a test value of a workflow step whose JSON cannot be read",
  },
  testRunMissingData: {
    defaultMessage:
      "{count, plural, one {A test value is missing} other {# test values are missing}}",
    id: "c43lsobCtO",
    description: "Toast when a workflow test run is not started because test values are not set",
  },
  testRunMissingDataFirst: {
    defaultMessage: "Set {path} on the Test tab of {step}.",
    id: "ch9gwSSThi",
    description:
      "Under the missing test values toast: the first one to set. {path} is a field name, {step} a step's name",
  },
  testRunMissingDataShow: {
    defaultMessage: "Show",
    id: "mqYq/LYRBZ",
    description: "Action of the missing test values toast that opens the step's Test tab",
  },
  testRunCouldNotStart: {
    defaultMessage: "Couldn't start the test run.",
    id: "4he1etKKLy",
    description: "Toast when the request that starts a workflow test run fails",
  },
  testSettingsHint: {
    defaultMessage:
      "Each trigger and each step that calls out has a Test tab in its settings for the values a test run uses.",
    id: "0pyGkDDDgZ",
    description: "In the test settings popover of the workflow editor, where test values are set",
  },
  runCopiedToTestData: {
    defaultMessage: "{count, plural, one {Copied to # step} other {Copied to # steps}}",
    id: "iyJpa45O0c",
    description:
      "Shown for two seconds beside a button, after a past run's values were copied into the steps' test data",
  },
  runNotCopiedToTestData: {
    defaultMessage: "Couldn't use this run as test data",
    id: "kFF9dVmql4",
    description: "Under a past workflow run, when none of its values could be copied",
  },
  runNotCopiedToTestDataReason: {
    defaultMessage: "No step in this workflow has a result from this run. Choose another run.",
    id: "x9YlpHXJIV",
    description: "Why none of a past run's values were copied into the steps' test data",
  },
  useRunAsTestData: {
    defaultMessage: "Use as test data",
    id: "CQU1/0C8er",
    description: "Button on a past workflow run that copies its values into the steps' test data",
  },
  triggerType: {
    defaultMessage: "Trigger",
    id: "cSkIY27SIk",
    description: "Label for changing the selected visual workflow trigger type",
  },
  deleteStep: {
    defaultMessage: "Delete step",
    id: "d/T+F7hGuw",
    description: "Button that removes the selected node from the visual workflow canvas",
  },
  deleteWorkflow: {
    defaultMessage: "Delete",
    id: "nqnh5BEInQ",
    description: "Button that deletes the current visual workflow",
  },
  httpMethod: {
    defaultMessage: "Method",
    id: "42t+jTqT0q",
    description: "HTTP node method field label",
  },
  httpUrl: {
    defaultMessage: "URL",
    id: "k66v97xuuE",
    description: "HTTP node URL field label",
  },
  httpQueryParams: {
    defaultMessage: "Query parameters",
    id: "ZlYq8eSzg2",
    description: "HTTP node query parameters label",
  },
  httpHeaders: {
    defaultMessage: "Headers",
    id: "UPSrigC8qi",
    description: "HTTP node headers label",
  },
  httpBodyType: {
    defaultMessage: "Body type",
    id: "gXUXFoSBuO",
    description: "HTTP node body type label",
  },
  httpBodyNone: {
    defaultMessage: "None",
    id: "jtMuzhGEyo",
    description: "HTTP node body type none option",
  },
  httpBodyJson: {
    defaultMessage: "JSON",
    id: "n5goMj2vzm",
    description: "HTTP node body type json option",
  },
  httpBodyText: {
    defaultMessage: "Text",
    id: "8Xv6VRwnt8",
    description: "HTTP node body type text option",
  },
  httpBody: {
    defaultMessage: "Body",
    id: "Ajr/yjqPyf",
    description: "HTTP node body field label",
  },
  httpAuthType: {
    defaultMessage: "Authentication",
    id: "YHVrBzelKI",
    description: "HTTP node auth type label",
  },
  httpAuthNone: {
    defaultMessage: "None",
    id: "LfRnarhSYl",
    description: "HTTP node auth none option",
  },
  httpAuthBearer: {
    defaultMessage: "Bearer token",
    id: "VaBWbObFr8",
    description: "HTTP node bearer auth option",
  },
  httpAuthApiKey: {
    defaultMessage: "API key",
    id: "JxY8wqGfw1",
    description: "HTTP node api key auth option",
  },
  httpAuthToken: {
    defaultMessage: "Credential ID",
    id: "LDHGi8vihl",
    description: "HTTP node auth token label",
  },
  httpAuthHeaderName: {
    defaultMessage: "Header name",
    id: "GYOEi48Bxv",
    description: "HTTP node api key header name label",
  },
  httpParseJson: {
    defaultMessage: "Parse JSON response",
    id: "2tQhE9LloD",
    description: "HTTP node parse json checkbox label",
  },
  httpFailOnError: {
    defaultMessage: "Fail on HTTP error status",
    id: "HCpKchokfS",
    description: "HTTP node fail on error checkbox label",
  },
  onErrorLabel: {
    defaultMessage: "On error",
    id: "NFSiCA4x/F",
    description: "Label for node error behavior select",
  },
  onErrorStop: {
    defaultMessage: "Stop workflow",
    id: "lPNvi3t9/d",
    description: "Stop workflow on node error",
  },
  onErrorContinue: {
    defaultMessage: "Continue workflow",
    id: "1GLSyoUT4Z",
    description: "Continue workflow on node error",
  },
  onErrorBranch: {
    defaultMessage: "Error branch",
    id: "UJFX+3Y3fz",
    description: "Route to error branch on node error",
  },
  errorHandle: {
    defaultMessage: "error",
    id: "nYOxYYV5jF",
    description: "Label on error output handle",
  },
  jsonSuccessHandle: {
    defaultMessage: "success",
    id: "pHz3Uy2BNF",
    description: "Label on the success output handle of a JSON parse, stringify, or validate node",
  },
  invalidHandle: {
    defaultMessage: "invalid",
    id: "z3fkYQNXlF",
    description: "Label on the invalid output handle of a JSON parse or schema validate node",
  },
  eachHandle: {
    defaultMessage: "Each item",
    id: "7eZfUxSh+m",
    description: "Workflow loop body connection",
  },
  doneHandle: {
    defaultMessage: "Done",
    id: "zZIbqHg71N",
    description: "Workflow loop completion connection",
  },
  nodeRetry: {
    defaultMessage: "Retry",
    id: "2RORR1xT6r",
    description: "Retry policy node title",
  },
  nodeHumanApproval: {
    defaultMessage: "Human approval",
    id: "49xYhuwsTz",
    description: "Human Approval node title",
  },
  nodeHumanApprovalHint: {
    defaultMessage: "Pause until an authorized reviewer makes a decision",
    id: "z9oHNrIi/C",
    description: "Human Approval node picker hint",
  },
  nodeWait: {
    defaultMessage: "Wait",
    id: "nncYBDQUwE",
    description: "Wait node title",
  },
  nodeWaitHint: {
    defaultMessage: "Pause until a duration, timestamp, or condition",
    id: "5ZZS0Al3rv",
    description: "Wait node picker hint",
  },
  nodeStop: {
    defaultMessage: "Stop workflow",
    id: "3zOQAJ9ZJz",
    description: "Catalog title for the terminal workflow stop node",
  },
  nodeStopHint: {
    defaultMessage: "Complete or intentionally cancel this workflow.",
    id: "iBvzNp8B3k",
    description: "Catalog description for the terminal workflow stop node",
  },
  nodeReturn: {
    defaultMessage: "Return outputs",
    id: "BRru1MZaa7",
    description: "Catalog title for the terminal workflow return node",
  },
  nodeReturnHint: {
    defaultMessage: "Complete this workflow with declared typed outputs.",
    id: "mrbQRCFXKI",
    description: "Catalog description for the terminal workflow return node",
  },
  nodeFail: {
    defaultMessage: "Fail workflow",
    id: "UYOEsTHp00",
    description: "Catalog title for the terminal workflow failure node",
  },
  nodeFailHint: {
    defaultMessage: "Stop with a controlled error code and safe message.",
    id: "jDzOaWf1E5",
    description: "Catalog description for the terminal workflow failure node",
  },
  stopOutcome: {
    defaultMessage: "Outcome",
    id: "pesQwlzvp0",
    description: "Stop workflow outcome field",
  },
  stopCompleted: {
    defaultMessage: "Complete successfully",
    id: "pjmwxFyZ2z",
    description: "Successful Stop outcome",
  },
  stopCancelled: {
    defaultMessage: "Cancel intentionally",
    id: "3hgvf7DCgl",
    description: "Cancelled Stop outcome",
  },
  stopReason: {
    defaultMessage: "Reason (optional)",
    id: "1X3/JFUGHK",
    description: "Stop workflow reason field",
  },
  returnOutputs: {
    defaultMessage: "Returned outputs",
    id: "nAUAvUF3jq",
    description: "Return workflow output list",
  },
  returnOutputsEmpty: {
    defaultMessage: "No outputs declared. The workflow will return successfully without data.",
    id: "PcwPy1ufB6",
    description: "Empty Return output list help",
  },
  returnOutputName: {
    defaultMessage: "Returned output {index}",
    id: "dKnZgBqrxq",
    description: "Return output name field",
  },
  returnOutputType: {
    defaultMessage: "Returned output {index} type",
    id: "L1do6DT9ul",
    description: "Return output type field",
  },
  addReturnOutput: {
    defaultMessage: "Add returned output",
    id: "Shn4LOznrH",
    description: "Add Return output button",
  },
  removeReturnOutput: {
    defaultMessage: "Remove returned output {index}",
    id: "EHt7HrHrIe",
    description: "Remove Return output button",
  },
  failErrorCode: {
    defaultMessage: "Error code",
    id: "eXkQXUV5Ys",
    description: "Controlled failure error code field",
  },
  failMessage: {
    defaultMessage: "Safe error message",
    id: "EgYdnRGDaG",
    description: "Controlled failure safe message field",
  },
  nodeMerge: {
    defaultMessage: "Merge",
    id: "c0/sujExf3",
    description: "Merge node title",
  },
  nodeMergeHint: {
    defaultMessage: "Coordinate multiple incoming execution paths.",
    id: "xwmJvqOv1C",
    description: "Merge node picker hint",
  },
  nodeSequence: {
    defaultMessage: "Sequence",
    id: "vp7tRvtQmV",
    description: "Sequence node title",
  },
  nodeSequenceHint: {
    defaultMessage: "Dispatch execution paths in a configured order.",
    id: "4cYBnVImbP",
    description: "Sequence node picker hint",
  },
  nodeTryCatch: {
    defaultMessage: "Try / Catch",
    id: "F5g64/zxdN",
    description: "Visual workflow Try / Catch node title",
  },
  nodeTryCatchHint: {
    defaultMessage: "Handle failures from a bounded execution region",
    id: "X5HXzEgA4e",
    description: "Visual workflow Try / Catch node picker hint",
  },
  nodeCallWorkflow: {
    defaultMessage: "Call workflow",
    id: "AX4bE25lbf",
    description: "Visual workflow Call Workflow node title",
  },
  nodeCallWorkflowHint: {
    defaultMessage: "Run a pinned version of a reusable workflow.",
    id: "EIF7eE+7GJ",
    description: "Visual workflow Call Workflow node picker hint",
  },
  sequenceOutputs: {
    defaultMessage: "Execution outputs",
    id: "y+ijUpauzH",
    description: "Sequence execution output list",
  },
  sequenceOutputsEmpty: {
    defaultMessage: "No outputs configured.",
    id: "9DlFb+wOTr",
    description: "Message shown when a Sequence has no outputs",
  },
  sequenceOutputLabel: {
    defaultMessage: "Output {index}",
    id: "zljXhBmvix",
    description: "Sequence execution output label",
  },
  addSequenceOutput: {
    defaultMessage: "Add output",
    id: "NVCqz7i9kK",
    description: "Add a Sequence execution output",
  },
  removeSequenceOutput: {
    defaultMessage: "Remove output {index}",
    id: "NJNmXs5MqR",
    description: "Remove a Sequence execution output",
  },
  moveSequenceOutputUp: {
    defaultMessage: "Move output {index} up",
    id: "OKuhgUJXOJ",
    description: "Move a Sequence output upward",
  },
  moveSequenceOutputDown: {
    defaultMessage: "Move output {index} down",
    id: "exjYr2VS99",
    description: "Move a Sequence output downward",
  },
  mergeMode: {
    defaultMessage: "Merge mode",
    id: "GafA21RnmS",
    description: "Merge node mode field",
  },
  mergeModeAll: {
    defaultMessage: "All selected paths",
    id: "JmHjqkDgSi",
    description: "Wait for all selected Merge inputs",
  },
  mergeModeAny: {
    defaultMessage: "Any selected path",
    id: "CVYpUuUKdZ",
    description: "Continue after any selected Merge input",
  },
  mergeModeFirstSuccess: {
    defaultMessage: "First successful path",
    id: "r9FOHZyK+0",
    description: "Continue after the first successful Merge input",
  },
  mergeInputs: {
    defaultMessage: "Execution inputs",
    id: "KZhZYT6je6",
    description: "Merge execution input list",
  },
  mergeInputName: {
    defaultMessage: "Input {index}",
    id: "bL+wwPFNwO",
    description: "Merge execution input name placeholder",
  },
  addMergeInput: {
    defaultMessage: "Add input",
    id: "rKDq5xVpUS",
    description: "Add a Merge execution input",
  },
  removeMergeInput: {
    defaultMessage: "Remove input {index}",
    id: "FdmB8M+qZc",
    description: "Remove a Merge execution input",
  },
  moveMergeInputUp: {
    defaultMessage: "Move input {index} up",
    id: "V99Pmv6BsN",
    description: "Move a Merge input upward",
  },
  moveMergeInputDown: {
    defaultMessage: "Move input {index} down",
    id: "QugOsjCCw4",
    description: "Move a Merge input downward",
  },
  mergeTimeoutMs: {
    defaultMessage: "Timeout (ms, optional)",
    id: "M1ITBSXE+Q",
    description: "Optional Merge timeout",
  },
  completedHandle: {
    defaultMessage: "Completed",
    id: "w2tot+OYiM",
    description: "Wait completion output",
  },
  approvedHandle: {
    defaultMessage: "Approved",
    id: "wxMPaxWGqe",
    description: "Human Approval approved execution branch",
  },
  rejectedHandle: {
    defaultMessage: "Rejected",
    id: "AaJTPoHaG4",
    description: "Human Approval rejected execution branch",
  },
  changesRequestedHandle: {
    defaultMessage: "Changes requested",
    id: "hfibk5yUP6",
    description: "Human Approval changes requested execution branch",
  },
  timedOutHandle: {
    defaultMessage: "Timed out",
    id: "1XJEkWqFT6",
    description: "Wait timeout output",
  },
  waitMode: {
    defaultMessage: "Wait mode",
    id: "bUh5gPU+mn",
    description: "Wait node mode field",
  },
  humanApprovalReviewerType: {
    defaultMessage: "Reviewer type",
    id: "+nKpOXtDzW",
    description: "Human Approval reviewer type field",
  },
  humanApprovalReviewerUser: {
    defaultMessage: "User",
    id: "BC+EYtp52c",
    description: "Human Approval user reviewer option",
  },
  humanApprovalReviewerTeam: {
    defaultMessage: "Team",
    id: "DgvKFCDcyk",
    description: "Human Approval team reviewer option",
  },
  humanApprovalReviewerId: {
    defaultMessage: "Reviewer or team ID",
    id: "yC1DFxWE4z",
    description: "Human Approval reviewer identifier field",
  },
  humanApprovalPrompt: {
    defaultMessage: "Approval request",
    id: "vW4Y6bvp8n",
    description: "Human Approval prompt field",
  },
  humanApprovalArtifactReference: {
    defaultMessage: "Artifact reference (optional)",
    id: "NCCUCBym5a",
    description: "Human Approval protected artifact reference field",
  },
  humanApprovalJobReference: {
    defaultMessage: "Job reference (optional)",
    id: "JHWc0sKhNb",
    description: "Human Approval job reference field",
  },
  humanApprovalDeadline: {
    defaultMessage: "Deadline",
    id: "sSzIe3av3r",
    description: "Human Approval deadline field",
  },
  humanApprovalDeadlineHint: {
    defaultMessage:
      "A fixed date and time. Leave it empty in a workflow that runs more than once, and set the hours below.",
    id: "PVA3iyttSq",
    description: "Hint under the Human Approval deadline field",
  },
  humanApprovalDueInHoursHint: {
    defaultMessage:
      "Counted from when the step asks for the approval, for example 48 for two days. Used when the deadline above is empty.",
    id: "5QWcD3fyOp",
    description: "Hint under the Due in (hours) setting of a Human Approval step",
  },
  waitModeDuration: {
    defaultMessage: "Duration",
    id: "CPWLg67zI3",
    description: "Wait for a duration mode",
  },
  waitModeTimestamp: {
    defaultMessage: "Until timestamp",
    id: "EgoeBfG+CV",
    description: "Wait until a timestamp mode",
  },
  waitModeCondition: {
    defaultMessage: "Until condition",
    id: "4B/yIypHTz",
    description: "Wait until a condition mode",
  },
  waitDurationMs: {
    defaultMessage: "Duration (ms)",
    id: "m4Ahgxr1sR",
    description: "Wait duration in milliseconds",
  },
  waitTimestamp: {
    defaultMessage: "Timestamp",
    id: "bxWXLOi+RW",
    description: "Absolute timestamp to resume a workflow",
  },
  waitCondition: {
    defaultMessage: "Condition",
    id: "v1chSgy0BK",
    description: "Condition polled by a Wait node",
  },
  waitPollingIntervalMs: {
    defaultMessage: "Polling interval (ms)",
    id: "r3XB1uKkxA",
    description: "Wait condition polling interval",
  },
  waitTimeoutMs: {
    defaultMessage: "Timeout (ms)",
    id: "ivmGcv+k23",
    description: "Maximum condition wait duration",
  },
  nodeRetryHint: {
    defaultMessage: "Re-run a body region with backoff",
    id: "L+aQftO9Id",
    description: "Retry policy node picker hint",
  },
  attemptHandle: {
    defaultMessage: "Attempt",
    id: "akMqVdhYbU",
    description: "Retry body connection",
  },
  succeededHandle: {
    defaultMessage: "Succeeded",
    id: "r9cem/tyVw",
    description: "Retry success exit",
  },
  exhaustedHandle: {
    defaultMessage: "Exhausted",
    id: "gJ4nnkkpNU",
    description: "Retry exhaustion exit",
  },
  tryHandle: {
    defaultMessage: "Try",
    id: "rpDF9CZYBO",
    description: "Try / Catch protected region connection",
  },
  successHandle: {
    defaultMessage: "Success",
    id: "J3yZ0R6Av/",
    description: "Try / Catch success exit",
  },
  catchHandle: {
    defaultMessage: "Catch",
    id: "RwXMampnc5",
    description: "Try / Catch handled failure exit",
  },
  finallyHandle: {
    defaultMessage: "Finally",
    id: "0T2mAMiIVh",
    description: "Try / Catch final exit",
  },
  invalidTryCatchRegion: {
    defaultMessage: "Connect a valid, bounded Try region.",
    id: "HafJerv4wF",
    description: "Validation issue for an invalid Try / Catch region",
  },
  overlappingTryCatchRegion: {
    defaultMessage: "Try / Catch regions cannot overlap ambiguously.",
    id: "aB/GAdDVH3",
    description: "Validation issue for overlapping Try / Catch regions",
  },
  retryMaxAttempts: {
    defaultMessage: "Max attempts",
    id: "+fsq3dqMqp",
    description: "Retry policy max attempts field",
  },
  retryInitialDelay: {
    defaultMessage: "Initial delay (ms)",
    id: "oE/d+yPnQC",
    description: "Retry initial delay field",
  },
  retryBackoffMultiplier: {
    defaultMessage: "Backoff multiplier",
    id: "HoA+8TKVfD",
    description: "Retry exponential backoff multiplier",
  },
  retryAcknowledgeDuplicateRisk: {
    defaultMessage: "Allow duplicate side effects on retry",
    id: "buLiPCDEq1",
    description: "Retry non-idempotent acknowledgement checkbox",
  },
  nestedRetry: {
    defaultMessage: "Nested retry regions are not supported.",
    id: "E+E8CAWOEz",
    description: "Validation issue for nested retry",
  },
  invalidRetry: {
    defaultMessage:
      "Wire the steps to retry from Attempt, and carry on from Succeeded or Exhausted.",
    id: "FA90V8BUuU",
    description: "Validation issue for invalid retry graph",
  },
  retryForEachNesting: {
    defaultMessage: "Retry and For each cannot wrap each other.",
    id: "7pn2UnpCsA",
    description: "Validation issue for retry/for each nesting",
  },
  triggerProjectRequired: {
    defaultMessage:
      "Choose the project: Use translation as source would otherwise send finished tasks from every project. To mean that, tick Send tasks from any project on each Use translation as source step.",
    id: "OuhJgSgMVm",
    description:
      "Validation issue on a Job changed trigger with no project in a workflow that has a Use translation as source step",
  },
  translationAsSourceSameProject: {
    defaultMessage: "Choose another project: this is the Job changed trigger's project.",
    id: "LWzKak1wim",
    description:
      "Validation issue when Use translation as source would send files back to the trigger's project",
  },
  translationAsSourceAnyProject: {
    defaultMessage: "Send tasks from any project",
    id: "6dIZQRvuRQ",
    description:
      "Checkbox on the Use translation as source step: accept a Job changed trigger with no project, so tasks of every project are sent",
  },
  nonIdempotentRetry: {
    defaultMessage: "Acknowledge duplicate risk or add idempotency for actions in the retry body.",
    id: "/8/pZ5ze7R",
    description: "Validation issue for non-idempotent retry body",
  },
  invalidRetryPolicy: {
    defaultMessage: "Retry policy values are out of range.",
    id: "bHCCUqEOmY",
    description: "Validation issue for retry policy config",
  },
  switchExpression: {
    defaultMessage: "Expression",
    id: "vKVR+7LwqC",
    description: "Switch node expression field label",
  },
  switchCases: {
    defaultMessage: "Cases",
    id: "0vaHgLAQkS",
    description: "Switch node cases section label",
  },
  switchCaseValue: {
    defaultMessage: "Case {index}",
    id: "bE+/1fvD7l",
    description: "Placeholder for switch case value input",
  },
  addSwitchCase: {
    defaultMessage: "Add case",
    id: "n4hpRZLl37",
    description: "Button to add a switch case",
  },
  removeSwitchCase: {
    defaultMessage: "Remove case {index}",
    id: "FcPrCbZm2T",
    description: "Accessible label for removing a numbered switch case",
  },
  switchCaseHandle: {
    defaultMessage: "Case {index}",
    id: "04QgRuZsOk",
    description: "Label for numbered switch output handle",
  },
  switchDefaultHandle: {
    defaultMessage: "default",
    id: "F9TbntyBsV",
    description: "Label for switch default output handle",
  },
  setAssignments: {
    defaultMessage: "Field assignments",
    id: "VMyrNr9Y/C",
    description: "Set node assignments section label",
  },
  setFieldName: {
    defaultMessage: "Field name",
    id: "UWp9ixlYUw",
    description: "Set node field name placeholder",
  },
  setFieldValue: {
    defaultMessage: "Value",
    id: "B6FNmz1hFv",
    description: "Set node field value placeholder",
  },
  removeKeyValuePair: {
    defaultMessage: "Remove row {number}",
    id: "ei4R+ePmou",
    description:
      "Screen reader name of the trash button beside one row of the key-value editor. {number} is the position of the row.",
  },
  keyValueFieldName: {
    defaultMessage: "{list}: {field} {row, number}",
    id: "WJqvvSuNyt",
    description:
      "Name for screen readers of one field in a list of key and value pairs, such as Headers: Key 2",
  },
  keyValueKey: {
    defaultMessage: "Key",
    id: "Is9VBW0Pl3",
    description: "Key placeholder for key-value editor",
  },
  keyValueValue: {
    defaultMessage: "Value",
    id: "umK6yIapNV",
    description: "Value placeholder for key-value editor",
  },
  addKeyValuePair: {
    defaultMessage: "Add row",
    id: "fYm7crAvvb",
    description: "Button to add key-value row",
  },
  nodeOutputTitle: {
    defaultMessage: "Last output",
    id: "I4MDdItT7N",
    description: "Heading for inline node output inspector",
  },
  ifCondition: {
    defaultMessage: "Condition",
    id: "SiAf9HT3yg",
    description: "If node condition field label",
  },
  aiPrompt: {
    defaultMessage: "Prompt",
    id: "DZ8tm3n3xg",
    description: "AI node prompt field label",
  },
  aiPromptHint: {
    defaultMessage:
      "The task for this run. Use earlier steps' fields to give it the data to work on.",
    id: "oPFY7EKKHF",
    description: "Help text under the AI agent step's prompt field",
  },
  aiInstructions: {
    defaultMessage: "Instructions",
    id: "AIoF9sLbud",
    description: "AI agent step field label for standing guidance",
  },
  aiInstructionsHint: {
    defaultMessage:
      "How the agent should work on every run: tone, format, rules and what to leave out.",
    id: "jYFDvRM8aI",
    description: "Help text under the AI agent step's instructions field",
  },
  aiInstructionsPlaceholder: {
    defaultMessage: "Reply in Markdown. Keep it under 200 words.",
    id: "sp2r08Jepe",
    description: "Placeholder example in the AI agent step's instructions field",
  },
  aiSkills: {
    defaultMessage: "Skills",
    id: "BTiUc80mTu",
    description: "Heading for the skills an AI agent step can follow",
  },
  aiSkillsHint: {
    defaultMessage:
      "Ready-made procedures the agent follows. Adding one turns on the tools it needs.",
    id: "oIKSBKjR6W",
    description: "Help text under the AI agent step's skills heading",
  },
  aiTools: {
    defaultMessage: "Tools",
    id: "ZpwnU/dZlk",
    description: "Heading for the tools an AI agent step can use",
  },
  aiToolsHint: {
    defaultMessage:
      "What the agent may use while it works. With no tools, it answers from the prompt alone.",
    id: "NUm8MTN9Iw",
    description: "Help text under the AI agent step's tools heading",
  },
  aiToolWebSearch: {
    defaultMessage: "Search the web",
    id: "9NjFRgZVd1",
    description: "AI agent tool: search the live web",
  },
  aiToolWebSearchHint: {
    defaultMessage: "Looks up current facts, news and competitors, with sources.",
    id: "2sXsEe65Vu",
    description: "Description of the web search tool for the AI agent step",
  },
  aiToolFetchUrl: {
    defaultMessage: "Read web pages",
    id: "nSlUOlCKOC",
    description: "AI agent tool: open and read a URL",
  },
  aiToolConflict: {
    defaultMessage:
      "Can't be on with {tool} in the same step, so repository content stays private.",
    id: "cKOhNhLylN",
    description:
      "Note under an AI agent step tool. {tool} is the name of the other tool that cannot be turned on at the same time",
  },
  aiToolFetchUrlHint: {
    defaultMessage: "Opens a public URL and reads its text.",
    id: "QVIM/OKT+p",
    description: "Description of the read web pages tool for the AI agent step",
  },
  aiToolGlossary: {
    defaultMessage: "Look up glossary terms",
    id: "FZH1zfg60K",
    description: "AI agent tool: search the workspace glossaries",
  },
  aiToolGlossaryHint: {
    defaultMessage: "Finds approved and forbidden terms in your glossaries.",
    id: "Gif0fYZhZx",
    description: "Description of the glossary tool for the AI agent step",
  },
  aiToolGuidelines: {
    defaultMessage: "Search guidelines",
    id: "TIo505tanl",
    description: "AI agent tool: search uploaded guideline documents",
  },
  aiToolGuidelinesHint: {
    defaultMessage: "Finds passages in your uploaded style guides and brand rules.",
    id: "oqOWFkZcTt",
    description: "Description of the guidelines tool for the AI agent step",
  },
  aiToolGithub: {
    defaultMessage: "Read a GitHub repository",
    id: "/n8sH/HNlJ",
    description: "AI agent tool: read a GitHub repository",
  },
  aiToolGithubHint: {
    defaultMessage: "Reads files and history in a repository. It changes nothing.",
    id: "U80C11QFD0",
    description: "Description of the GitHub repository tool for the AI agent step",
  },
  aiGithubRef: {
    defaultMessage: "Branch, tag or commit",
    id: "L96rOHwlKK",
    description: "AI agent step field label for which Git ref to read",
  },
  aiGithubRefHint: {
    defaultMessage: "Leave blank for the repository's default branch.",
    id: "OXiwf6EFzl",
    description: "Help text under the AI agent step's Git ref field",
  },
  aiGithubNotConnected: {
    defaultMessage: "Connect GitHub in Settings to let the agent read a repository.",
    id: "YaItCut3JK",
    description: "Shown in the AI agent step when GitHub is not connected",
  },
  aiSkillNeedsTool: {
    defaultMessage: "Turning this off also removes {skills}, which needs it.",
    id: "iNEanBEy7h",
    description: "Hint shown when a tool is required by an added skill",
  },
  aiModelSlot: {
    defaultMessage: "Chat model",
    id: "m0gQ9lgLTM",
    description: "Disabled AI node slot label for a chat model",
  },
  aiToolsSlot: {
    defaultMessage: "Tools",
    id: "4nvKEU8P6F",
    description: "Disabled AI node slot label for tools",
  },
  stubSlotHint: {
    defaultMessage: "Uses the workspace AI Engine.",
    id: "GOCzWjzueG",
    description: "Hint under disabled AI agent configuration slots",
  },
  noConfig: {
    defaultMessage:
      "This step has nothing to set up. Its outputs are on the Outputs tab, and its sample event on the Test tab.",
    id: "iUENcP8UXx",
    description: "Config panel empty copy for a manual trigger, which has no fields",
  },
  noSettings: {
    defaultMessage: "This step has nothing to set up. Its outputs are on the Outputs tab.",
    id: "KbaeWqdfEa",
    description: "Config panel empty copy for a step without fields",
  },
  editBindingAsText: {
    defaultMessage: "Edit as text",
    id: "X+6eLCg8p5",
    description:
      "Button that turns a stored fixed value or template of a workflow step's setting into the setting's own text",
  },
  testSettings: {
    defaultMessage: "Test settings",
    id: "mhtqPj5f5v",
    description:
      "Name of the button and popover beside Test workflow that holds the live test switch",
  },
  testWorkflow: {
    defaultMessage: "Test workflow",
    id: "7A2BIhpV5s",
    description: "Bottom-center button that runs the fake workflow animation",
  },
  testRunFailed: {
    defaultMessage: "Workflow test run failed.",
    id: "z5dStQCLpf",
    description: "Toast when a server-backed visual workflow test run fails",
  },
  testRunNeedsAttention: {
    defaultMessage: "The test run needs your attention",
    id: "zXwjGkjrpL",
    description: "Above the test button, when a test run stopped and a person has to look at it",
  },
  testRunCancelled: {
    defaultMessage: "The test run was cancelled",
    id: "QDvpPMencU",
    description: "Above the test button, when a test run was cancelled",
  },
  testRunShow: {
    defaultMessage: "See run",
    id: "dgt4unu+4f",
    description: "Button beside the result of a test run that opens the run",
  },
  testingWorkflow: {
    defaultMessage: "Testing…",
    id: "yDT7YBlKvk",
    description: "Label on the test button while the fake run is in progress",
  },
  missingTrigger: {
    defaultMessage: "Add a trigger to start the workflow.",
    id: "R4/gdgFOXs",
    description: "Validation message when the canvas has no trigger node",
  },
  multipleTriggers: {
    defaultMessage: "Use a single trigger in each workflow.",
    id: "QYO84wfpXR",
    description: "Validation message when more than one trigger is on the canvas",
  },
  orphanNode: {
    defaultMessage: "Connect every step to the workflow.",
    id: "Mepjj5xstx",
    description: "Validation message when a node has no incoming edge",
  },
  invalidEdge: {
    defaultMessage: "Remove edges that point to missing steps.",
    id: "UvtZVrIkJR",
    description: "Validation message when an edge references a missing node",
  },
  invalidTriggerConfig: {
    defaultMessage: "Fix the trigger configuration before activating this workflow.",
    id: "7j13INCpbH",
    description: "Validation message when trigger config is invalid for activation",
  },
  nestedForEach: {
    defaultMessage: "Nested For Each loops are not supported yet.",
    id: "pyS8Vyq98T",
    description: "Validation message when a for-each loop contains another for-each loop",
  },
  invalidNodeConfig: {
    defaultMessage: "Fix the step configuration before saving this workflow.",
    id: "2963Vncu1b",
    description: "Validation message when a non-trigger node config is invalid",
  },
  issueFieldRequired: {
    defaultMessage: "{field} is required.",
    id: "1J0yKtBoRi",
    description:
      "Validation message when a setting or input of a step is empty. {field} is the setting's label as its settings panel shows it, such as Slack channel",
  },
  issuePickAssigneeNobody: {
    defaultMessage: "Choose who gets the work: add people to a rule, or to Everyone else.",
    id: "HLdveHtNAe",
    description:
      "Validation message on a Pick assignee step when no rule and no fallback lists anyone to give the work to",
  },
  issueFieldInvalid: {
    defaultMessage: "{field} is not valid.",
    id: "W92uIyyvgq",
    description:
      "Validation message when a setting or input of a step has a value that cannot be used. {field} is the setting's label as its settings panel shows it, such as Timezone",
  },
  issueFieldUnreadableReference: {
    defaultMessage:
      "{field} reads a value that a run cannot find. Choose it from the fields of earlier steps instead.",
    id: "TR+YEQamo/",
    description:
      "Validation message when a setting of a workflow step holds a reference in double curly brackets that does not point at the trigger or an earlier step. {field} is the setting's label as its settings panel shows it, such as Project",
  },
  issuePosition: {
    defaultMessage: "Issue {current} of {total}",
    id: "2fPK5TW6va",
    description:
      "Which of the workflow's validation issues is shown, above the issue. {current} and {total} are numbers",
  },
  previousIssue: {
    defaultMessage: "Previous issue",
    id: "GSFsE42qE6",
    description: "Button that shows the previous validation issue of a visual workflow",
  },
  nextIssue: {
    defaultMessage: "Next issue",
    id: "We3SJU9IT4",
    description: "Button that shows the next validation issue of a visual workflow",
  },
  stepHasIssue: {
    defaultMessage: "This step has a problem",
    id: "22szuz+pVL",
    description: "Label of the warning mark on a canvas step that a validation issue is about",
  },
  showStepOnCanvas: {
    defaultMessage: "Show on canvas",
    id: "1oDvFz2774",
    description:
      "Button beside a validation issue that selects its step and moves the canvas to it",
  },
  issueLiteralCredential: {
    defaultMessage:
      "Use a saved credential for secret values instead of typing them into the step.",
    id: "mCqI44HE9m",
    description:
      "Validation message when an HTTP step holds a token or secret header as plain text",
  },
  trueHandle: {
    defaultMessage: "true",
    id: "76uDSBNqg0",
    description: "Label on the if-node true output handle",
  },
  falseHandle: {
    defaultMessage: "false",
    id: "kXUdWEZuUt",
    description: "Label on the if-node false output handle",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the workflow",
    id: "6+mpSMVi2J",
    description: "Toast when saving a visual workflow fails",
  },
  statusConflict: {
    defaultMessage: "This workflow was changed somewhere else. Reload to get the latest version.",
    id: "9Z4RmfuZsn",
    description:
      "Toast when publishing or pausing a visual workflow fails because another save happened first",
  },
  statusReload: {
    defaultMessage: "Reload",
    id: "94Z/BEkYHW",
    description: "Toast action that reloads the visual workflow after a conflicting save",
  },
  statusInvalidGraph: {
    defaultMessage: "Fix the issues in the workflow before publishing.",
    id: "b8ye1senrU",
    description: "Toast when publishing a visual workflow fails because its graph has issues",
  },
  statusInvalidTrigger: {
    defaultMessage:
      "Use a schedule, GitHub, source upload, job changed, or webhook trigger before activating.",
    id: "ZQ3jq911qr",
    description:
      "Toast when activating a visual workflow fails because its trigger only runs manually",
  },
  forEachCollection: {
    defaultMessage: "Collection expression",
    id: "TSLfOgCp9k",
    description: "Label for for-each collection expression field",
  },
  arrayTransformOperation: {
    defaultMessage: "Operation",
    id: "4zBhSf3vTo",
    description: "Array transform operation field",
  },
  arrayTransformItemType: {
    defaultMessage: "Item type",
    id: "HmWwCwYFtV",
    description: "Array transform item type field",
  },
  arrayTransformResultType: {
    defaultMessage: "Result type",
    id: "cFRjw0ewOm",
    description: "Array transform result type field",
  },
  arrayTransformInitialValue: {
    defaultMessage: "Initial value",
    id: "LgF4rByVBa",
    description: "Array reduce initial value field",
  },
  textTemplateValue: {
    defaultMessage: "Template",
    id: "3bcQMgduJp",
    description: "Text template source label",
  },
  textTemplateHint: {
    defaultMessage:
      "Insert configured placeholders by name with double braces. Prefix the opening braces with a backslash to keep them literal.",
    id: "qXJTvRFZiH",
    description: "Text template source help",
  },
  textPlaceholders: {
    defaultMessage: "Placeholders",
    id: "4Zj9YBFUdj",
    description: "Text template placeholders section label",
  },
  textPlaceholderName: {
    defaultMessage: "Placeholder {index} name",
    id: "6wDuyq0cpl",
    description: "Accessible label for a text placeholder name",
  },
  textPlaceholderType: {
    defaultMessage: "Placeholder {index} type",
    id: "N/NbzFAz+G",
    description: "Accessible label for a text placeholder type",
  },
  textMissingBehavior: {
    defaultMessage: "Missing value behavior {index}",
    id: "8bgQoug2Ej",
    description: "Text input missing behavior label",
  },
  textMissingRequired: {
    defaultMessage: "Required",
    id: "x4f/rPerPG",
    description: "Required text input behavior",
  },
  textMissingOptional: {
    defaultMessage: "Optional (empty text)",
    id: "JpowxCgXLz",
    description: "Optional text input behavior",
  },
  textMissingFallback: {
    defaultMessage: "Use fallback",
    id: "Fz6zuA10PF",
    description: "Fallback text input behavior",
  },
  textFallbackValue: {
    defaultMessage: "Fallback value {index}",
    id: "rb6qeVq4O7",
    description: "Fallback value field label",
  },
  moveTextEntryUp: {
    defaultMessage: "Move {label} up",
    id: "6lpT4pRjNb",
    description: "Accessible label for moving a text entry up",
  },
  moveTextEntryDown: {
    defaultMessage: "Move {label} down",
    id: "7WssYa0TO4",
    description: "Accessible label for moving a text entry down",
  },
  removeTextEntry: {
    defaultMessage: "Remove {label}",
    id: "Zitgadw6n2",
    description: "Accessible label for removing a text entry",
  },
  addTextPlaceholder: {
    defaultMessage: "Add placeholder",
    id: "NesSqnxifw",
    description: "Add text template placeholder button",
  },
  concatenateSeparator: {
    defaultMessage: "Separator",
    id: "mGotLHc8fH",
    description: "Concatenate separator label",
  },
  concatenateSegments: {
    defaultMessage: "Segments",
    id: "jVOTi2/W2r",
    description: "Concatenate segments section label",
  },
  concatenateSegmentKind: {
    defaultMessage: "Segment {index} kind",
    id: "RMjxFA8Uzh",
    description: "Accessible label for concatenate segment kind",
  },
  concatenateLiteral: {
    defaultMessage: "Literal text",
    id: "LeIm9531Cr",
    description: "Concatenate literal segment kind",
  },
  concatenateInput: {
    defaultMessage: "Data input",
    id: "A4hE7lV4P0",
    description: "Concatenate input segment kind",
  },
  concatenateLiteralValue: {
    defaultMessage: "Segment {index} literal text",
    id: "TT61gWUTV6",
    description: "Accessible label for concatenate literal text",
  },
  concatenateInputName: {
    defaultMessage: "Segment {index} input name",
    id: "1/Kn2lUIgK",
    description: "Accessible label for concatenate input name",
  },
  concatenateInputType: {
    defaultMessage: "Segment {index} input type",
    id: "s2HeGRhd3V",
    description: "Accessible label for concatenate input type",
  },
  addConcatenateLiteral: {
    defaultMessage: "Add literal",
    id: "q5N5mrNO/W",
    description: "Add concatenate literal segment button",
  },
  addConcatenateInput: {
    defaultMessage: "Add input",
    id: "6eixEzMWy3",
    description: "Add concatenate input segment button",
  },
  slackChannelId: {
    defaultMessage: "Slack channel ID",
    id: "ALH+xiJiG8",
    description: "Label for Slack channel id on notify slack node",
  },
  slackMessage: {
    defaultMessage: "Message",
    id: "NGsHVcOyFb",
    description: "Label for Slack message on notify slack node",
  },
  emailProvider: {
    defaultMessage: "Provider",
    id: "wOs50wH/pI",
    description: "Label for email provider on notify email node",
  },
  emailProviderResend: {
    defaultMessage: "Resend",
    id: "thK9pQi9Ut",
    description: "Resend option on notify email node",
  },
  emailProviderSendgrid: {
    defaultMessage: "SendGrid",
    id: "ycIxrY94pB",
    description: "SendGrid option on notify email node",
  },
  emailFrom: {
    defaultMessage: "From address",
    id: "I+GDyUI23h",
    description: "Label for sender address on notify email node",
  },
  emailRecipients: {
    defaultMessage: "Recipients",
    id: "IVA7S1Pi6e",
    description: "Label for recipients on notify email node",
  },
  emailSubject: {
    defaultMessage: "Subject",
    id: "oLwNToY1hg",
    description: "Label for subject on notify email node",
  },
  emailMessage: {
    defaultMessage: "Message",
    id: "jApfF7IUNd",
    description: "Label for message body on notify email node",
  },
  githubRepository: {
    defaultMessage: "GitHub repository",
    id: "fi4BYzKe5I",
    description: "Label for the GitHub repository picker on the trigger node",
  },
  selectRepository: {
    defaultMessage: "Select a repository",
    id: "U6xvadCYhH",
    description: "Placeholder when no GitHub repository is selected",
  },
  githubRepositoryId: {
    defaultMessage: "GitHub repository ID",
    id: "a1/Cklodwn",
    description: "Label for GitHub installation repository id on trigger node",
  },
  githubBranches: {
    defaultMessage: "Branch patterns",
    id: "IsFQvqwJAO",
    description: "Label for GitHub branch patterns on trigger node",
  },
  githubEvents: {
    defaultMessage: "Events",
    id: "BFGbjLDQqh",
    description: "Label for GitHub events on trigger node",
  },
  githubEventPush: {
    defaultMessage: "Push",
    id: "h+QA+7BAPb",
    description: "GitHub push event checkbox label",
  },
  githubEventPullRequest: {
    defaultMessage: "Pull request",
    id: "qxdCTJo5wL",
    description: "GitHub pull request event checkbox label",
  },
  scheduleCadence: {
    defaultMessage: "Cadence",
    id: "+KX/fjdtO4",
    description: "Label for schedule cadence on scheduled trigger node",
  },
  scheduleHourly: {
    defaultMessage: "Hourly",
    id: "fB8k9m+qMa",
    description: "Hourly schedule cadence option",
  },
  scheduleDaily: {
    defaultMessage: "Daily",
    id: "yoc2jz/v8a",
    description: "Daily schedule cadence option",
  },
  scheduleWeekly: {
    defaultMessage: "Weekly",
    id: "xM1UVGq/9v",
    description: "Weekly schedule cadence option",
  },
  scheduleHour: {
    defaultMessage: "Hour (in the schedule's time zone)",
    id: "+j42r84I4Z",
    description: "Label for schedule hour field; the hour is read in the time zone picked below it",
  },
  scheduleDayOfWeek: {
    defaultMessage: "Day of week",
    id: "2HD/xUOuDn",
    description: "Label for weekly schedule day field",
  },
  scheduleTimezone: {
    defaultMessage: "Timezone",
    id: "TQPbZg8LsO",
    description: "Label for schedule timezone field",
  },
  scheduleSunday: {
    defaultMessage: "Sunday",
    id: "IDmuYPzcIE",
    description: "Sunday option for weekly schedule",
  },
  scheduleMonday: {
    defaultMessage: "Monday",
    id: "vy+5ISEhNS",
    description: "Monday option for weekly schedule",
  },
  scheduleTuesday: {
    defaultMessage: "Tuesday",
    id: "aewkbG6Jn7",
    description: "Tuesday option for weekly schedule",
  },
  scheduleWednesday: {
    defaultMessage: "Wednesday",
    id: "QVQzu9FFdo",
    description: "Wednesday option for weekly schedule",
  },
  scheduleThursday: {
    defaultMessage: "Thursday",
    id: "oF3U8SKzm3",
    description: "Thursday option for weekly schedule",
  },
  scheduleFriday: {
    defaultMessage: "Friday",
    id: "JLv9f0uEE2",
    description: "Friday option for weekly schedule",
  },
  scheduleSaturday: {
    defaultMessage: "Saturday",
    id: "yN3IaRAmIM",
    description: "Saturday option for weekly schedule",
  },
  sourceUploadProject: {
    defaultMessage: "Project",
    id: "K+mXcYVMPy",
    description: "Project picker label for the source upload trigger",
  },
  anyProject: {
    defaultMessage: "Any project",
    id: "SgSG4ibcXn",
    description: "Option that matches source uploads from every project",
  },
  sourceUploadProjectId: {
    defaultMessage: "Project ID (optional)",
    id: "ImtoSoLxJY",
    description: "Optional project filter for source upload trigger",
  },
  contentSyncProject: {
    defaultMessage: "Project",
    id: "nefEZhjUv2",
    description: "Project picker label on the content sync action",
  },
  contentSyncProvider: {
    defaultMessage: "Source",
    id: "Lti2GaN1c6",
    description: "Provider picker label on the content sync action",
  },
  contentSyncResource: {
    defaultMessage: "Resource",
    id: "ZmIJvp0JMb",
    description: "Repository or CMS space picker on the content sync action",
  },
  contentSyncProviderFolder: {
    defaultMessage: "Provider folder",
    id: "SxwdCDaQLJ",
    description: "Folder on the connected source for content sync",
  },
  contentSyncProjectFolder: {
    defaultMessage: "Project folder",
    id: "8R777UILAL",
    description: "Folder inside the Hyperlocalise project for content sync",
  },
  contentSyncGitLabNotConnected: {
    defaultMessage:
      "The workspace has no GitLab connection yet. An admin connects one under Integrations; a member's own GitLab.com sign-in is not used for syncs.",
    id: "V1PaomMYKB",
    description:
      "Hint under the GitLab project picker of the Content sync step when the workspace has no GitLab connection",
  },
  contentSyncBitbucketNotConnected: {
    defaultMessage: "Connect Bitbucket in Integrations to choose a repository.",
    id: "/NAL9lHNAV",
    description:
      "Hint under the content sync repository picker when the workspace hasn't connected Bitbucket",
  },
  contentSyncBranch: {
    defaultMessage: "Branch",
    id: "48BU/b+yFc",
    description: "Repository branch to read on the content sync action",
  },
  contentSyncBranchPlaceholder: {
    defaultMessage: "Default branch",
    id: "b/d4N94nLn",
    description: "Placeholder of the branch setting when the repository's default branch is used",
  },
  contentSyncPathTemplate: {
    defaultMessage: "Language file paths",
    id: "UwEjMjlBD5",
    description: "Path template setting on the content sync action",
  },
  contentSyncPathTemplatePlaceholder: {
    defaultMessage: "for example {example}",
    id: "PsfScgqwTN",
    description: "Placeholder of the path template setting, showing an example value",
  },
  contentSyncPathTemplateHelp: {
    defaultMessage:
      "Where each language's files sit under the repository folder, with {placeholder} for the language code: fr names your one French language, fr-FR names only fr-FR. The source language's files are imported; * matches within a folder and ** across folders.",
    id: "8bfWDHVAiv",
    description: "Help text under the path template setting",
  },
  localizationProjectId: {
    defaultMessage: "Project",
    id: "frAXBd97L5",
    description: "Project setting on the translation, task, progress, and QA steps",
  },
  localizationPickProject: {
    defaultMessage: "Choose a project",
    id: "oxzB/oMCuE",
    description: "Placeholder of the project picker that fills a step's project setting",
  },
  localizationProjectName: {
    defaultMessage: "Project: {name}",
    id: "RosMC3V8af",
    description: "Help text under a project setting naming the project its ID belongs to",
  },
  localizationSourceFileId: {
    defaultMessage: "Source file ID",
    id: "bEFIj9nf+a",
    description: "Source file setting on the translation, task, and progress steps",
  },
  localizationSourceFileIdOptional: {
    defaultMessage: "Source file ID (optional)",
    id: "IT9fuYzCqC",
    description:
      "Optional source file setting on the progress step; empty checks the whole project",
  },
  fileContent: {
    defaultMessage: "Content",
    id: "Pl+u+xnyRi",
    description: "File write node content field label",
  },
  fileName: {
    defaultMessage: "Filename",
    id: "jHz7qBLEBI",
    description: "File operation filename field label",
  },
  fileContentType: {
    defaultMessage: "Content type",
    id: "+3SmR81C/v",
    description: "File write node MIME content type field label",
  },
  fileEncoding: {
    defaultMessage: "Encoding",
    id: "GByeCLJS+6",
    description: "File operation encoding field label",
  },
  fileLocale: {
    defaultMessage: "Locale",
    id: "ym88cOvbnb",
    description: "File operation locale field label",
  },
  fileTargetFormat: {
    defaultMessage: "Target format",
    id: "mLZuHpUnUy",
    description: "File conversion target format field label",
  },
  fileConvertFilenamePlaceholder: {
    defaultMessage: "Derived automatically",
    id: "6RB0hyF0cE",
    description: "Placeholder for the optional output filename of a file conversion",
  },
  fileConvertLocalePlaceholder: {
    defaultMessage: "Preserve source locale",
    id: "CIcsaiziRl",
    description: "Placeholder for the optional locale of a file conversion",
  },
  localizationTargetLocales: {
    defaultMessage: "Target locales",
    id: "fPRMssSpBS",
    description: "Comma-separated target locales on the translation, task, and progress steps",
  },
  localizationTargetLocalesHint: {
    defaultMessage:
      "Separate locales with commas. Leave empty for every target locale of the project.",
    id: "o6AEWOMRJB",
    description: "Help text under the target locales setting",
  },
  machineTranslateUseMemory: {
    defaultMessage: "Reuse translation memory matches",
    id: "tfNftmyIRC",
    description: "Checkbox on the machine translate step",
  },
  createTranslationJobSourceKind: {
    defaultMessage: "Source type",
    id: "kcg9+yrlzC",
    description: "Source type setting on the create translation job step",
  },
  createTranslationJobSourceString: {
    defaultMessage: "Text",
    id: "/dc/w9u9zm",
    description: "Text source option on the create translation job step",
  },
  createTranslationJobSourceFile: {
    defaultMessage: "Stored file",
    id: "h5QP7DKHn0",
    description: "Stored file source option on the create translation job step",
  },
  createTranslationJobSourceText: {
    defaultMessage: "Source text",
    id: "yVIbEyWOOq",
    description: "Source text setting on the create translation job step",
  },
  createTranslationJobSourceLocale: {
    defaultMessage: "Source locale",
    id: "GzlzhrsNZ6",
    description: "Source locale setting on the create translation job step",
  },
  createTranslationJobInstructions: {
    defaultMessage: "Instructions",
    id: "4NrFt6runw",
    description: "Instructions setting on the create translation job step",
  },
  createTranslationJobTargetLocalesHint: {
    defaultMessage: "Separate one or more target locales with commas.",
    id: "fCJqBOlPJw",
    description: "Target locale help on the create translation job step",
  },
  createTranslationJobContextOverrides: {
    defaultMessage: "Context overrides",
    id: "qx3hu9ObBd",
    description: "Context overrides setting on the create translation job step",
  },
  createTranslationJobContextOverridesHint: {
    defaultMessage: "Optional bounded JSON object with translation context overrides.",
    id: "kk28w+hjbt",
    description: "Context override help on the create translation job step",
  },
  createTaskStep: {
    defaultMessage: "Task",
    id: "iVBQQpasX9",
    description: "Picker for the kind of work on the assign task step",
  },
  createTaskStepTranslate: {
    defaultMessage: "Translate",
    id: "iE7kZbhfQJ",
    description: "Assign task step option: a person translates from scratch",
  },
  createTaskStepEdit: {
    defaultMessage: "Post-edit",
    id: "JlYoa6li0M",
    description: "Assign task step option: a person edits machine or AI output",
  },
  createTaskStepProofread: {
    defaultMessage: "Proofread",
    id: "wEo1jzylG4",
    description: "Assign task step option: a person proofreads edited translations",
  },
  createTaskMode: {
    defaultMessage: "Who does it",
    id: "UC10ffBLTG",
    description:
      "Select on the assign task step: one named person, the first of a group to claim it, or one of a group picked automatically",
  },
  createTaskModeDirect: {
    defaultMessage: "One person",
    id: "YPbGgb/Wdr",
    description: "Assign task option: the task goes to one named assignee",
  },
  createTaskModeClaim: {
    defaultMessage: "First to claim it",
    id: "UioqQJc/Qf",
    description:
      "Assign task option: the task goes to a group of people and teams, and the first of them to claim it does it",
  },
  createTaskModeAuto: {
    defaultMessage: "Assign automatically",
    id: "dzxThkmGoE",
    description:
      "Assign task option: the platform gives the task to one of a group of people and teams when it opens",
  },
  createTaskAssignTo: {
    defaultMessage: "Assign to",
    id: "XXnBYhp3yZ",
    description: "Label of the list of people and teams on the assign task step",
  },
  createTaskAssignToHint: {
    defaultMessage:
      "People and teams this task is for. A row can come from an earlier step, such as Pick assignee.",
    id: "2I9GBBWcL5",
    description: "Help text under Assign to on the assign task step",
  },
  createTaskRowKind: {
    defaultMessage: "Type",
    id: "/fcP4ts5sx",
    description: "Select on an Assign to row: a person or a team",
  },
  createTaskRowPerson: {
    defaultMessage: "Person",
    id: "ixyryORAao",
    description: "Assign to row type, and the label of its person picker",
  },
  createTaskRowTeam: {
    defaultMessage: "Team",
    id: "1E9pdq0w6M",
    description: "Assign to row type, and the label of its team picker",
  },
  createTaskRowFromStep: {
    defaultMessage: "From an earlier step",
    id: "UpOuesxi6u",
    description:
      "Assign to row option that takes the person or team from an earlier workflow step, and the label of its text field",
  },
  createTaskRemoveRow: {
    defaultMessage: "Remove row {index}",
    id: "aKSua5gbBy",
    description: "Accessible label of the button that removes an Assign to row",
  },
  createTaskAddRow: {
    defaultMessage: "Add person or team",
    id: "kpVNA9lYXT",
    description: "Button that adds a row to Assign to on the assign task step",
  },
  createTaskAutoStrategy: {
    defaultMessage: "How to pick",
    id: "zDbIamgTWH",
    description: "Select on the assign task step: how the platform picks the person it assigns",
  },
  createTaskDifferentReviewerLabel: {
    defaultMessage: "Different reviewer",
    id: "jT40Rx6pvw",
    description:
      "Label of the select on the assign task step that keeps owners of earlier tasks in the chain from getting this one",
  },
  createTaskDifferentReviewerNone: {
    defaultMessage: "Off",
    id: "+3sr+SSzHb",
    description: "Different reviewer option: anyone in the audience may get the task",
  },
  createTaskDifferentReviewerPrevious: {
    defaultMessage: "Not whoever has the task before",
    id: "lQpLWJg1ir",
    description:
      "Different reviewer option: the owner of the task this one comes after may not get it",
  },
  createTaskDifferentReviewerAllEarlier: {
    defaultMessage: "Nobody who worked on an earlier step",
    id: "SFxOeazVYY",
    description:
      "Different reviewer option: the owners of every earlier task in the chain may not get it",
  },
  createTaskClaimRoles: {
    defaultMessage: "Only these roles",
    id: "7d+FYZBrtO",
    description: "Role picker that narrows who can claim a task on the assign task step",
  },
  createTaskClaimAnyRole: {
    defaultMessage: "Any role",
    id: "7HvgfxwU6I",
    description: "Placeholder in the role picker on the assign task step when no role is chosen",
  },
  createTaskExcludeHint: {
    defaultMessage: "People never given this task, for example whoever edited it before review.",
    id: "mwEHtisz4J",
    description: "Help text for the leave-out field on the assign task step",
  },
  createTaskClaimWithin: {
    defaultMessage: "Tell me if unclaimed after (hours)",
    id: "hbt1rzAtdo",
    description:
      "Number of hours after which the workflow's creator is told nobody claimed the task",
  },
  createTaskClaimWithinHint: {
    defaultMessage: "You are also told when an unclaimed task is due within a day.",
    id: "dclejqU3aF",
    description: "Help text for the unclaimed reminder field on the assign task step",
  },
  createTaskRoleAdmin: {
    defaultMessage: "Admin",
    id: "JrO/WQ0S+1",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskRoleLocalizationManager: {
    defaultMessage: "Localization manager",
    id: "cuYhlIMqZF",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskRoleDeveloper: {
    defaultMessage: "Developer",
    id: "HKTZw91/aR",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskRoleReviewer: {
    defaultMessage: "Reviewer",
    id: "5i74xWBPzd",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskRoleTranslator: {
    defaultMessage: "Translator",
    id: "7HdMbJhYHy",
    description: "Workspace role name in the assign task role picker",
  },
  createTaskAssignee: {
    defaultMessage: "Assignee",
    id: "qlnfAQRHov",
    description: "Member picker on the assign task step",
  },
  createTaskUnassigned: {
    defaultMessage: "Unassigned",
    id: "z6CwBj1X+C",
    description: "Assign task option that leaves the task without an assignee",
  },
  createTaskTitle: {
    defaultMessage: "Task title (optional)",
    id: "wFfOIZj5wX",
    description: "Title of the job the assign task step creates",
  },
  createTaskAfterJob: {
    defaultMessage: "Comes after",
    id: "0d5DFVkzn6",
    description:
      "Label for the Assign task workflow step's setting naming an earlier task that must be finished before this one opens",
  },
  createTaskAfterJobHint: {
    defaultMessage:
      "The job ID from an earlier Assign task or AI translate step. This task waits and opens when that job is marked done or finishes. If that job is cancelled, this task keeps waiting. Leave empty to open the task straight away.",
    id: "Dq8M5J+gji",
    description: "Help text for the Comes after setting of the Assign task workflow step",
  },
  taskDueAt: {
    defaultMessage: "Due date",
    id: "upV29iL/j6",
    description:
      "Label for the due date setting of the Assign task, Update job and Crowdin task workflow steps",
  },
  taskDueAtHint: {
    defaultMessage:
      "A date such as 2026-05-01T17:00Z, a period from when the step runs such as +3d or +12h, or a value from an earlier step. Leave empty for no due date.",
    id: "r//PBG5Cpu",
    description:
      "Help text for the due date setting of the Assign task and Crowdin task workflow steps",
  },
  listFilesPathPrefix: {
    defaultMessage: "Path starts with (optional)",
    id: "g2jirHyvIY",
    description: "Setting on the list source files step that keeps only files under a folder",
  },
  listFilesPathPrefixHint: {
    defaultMessage: "For example locales/en/. Up to 100 files are listed.",
    id: "ijFxeRDSFN",
    description: "Help text under the path setting of the list source files step",
  },
  listReviewWorkPathPrefixHint: {
    defaultMessage:
      "For example locales/en/. Up to 100 files and languages are listed; the rest come at the next run.",
    id: "wlp63zuJYJ",
    description: "Help text under the path setting of the list work to review step",
  },
  updateJobJobId: {
    defaultMessage: "Job ID",
    id: "DIN/SkRphQ",
    description: "Job setting on the update job step",
  },
  updateJobAssignee: {
    defaultMessage: "New assignee",
    id: "TWlwUYYnne",
    description: "Member picker on the update job step",
  },
  updateJobKeepAssignee: {
    defaultMessage: "Keep current assignee",
    id: "jA5QKi/1uK",
    description: "Update job option that leaves the job's assignee as it is",
  },
  updateJobTitle: {
    defaultMessage: "New title (optional)",
    id: "FUNWRUio8t",
    description: "Title setting on the update job step",
  },
  updateJobDueAtHint: {
    defaultMessage:
      "A date such as 2026-05-01T17:00Z, a period from when the step runs such as +3d or +12h, or a value from an earlier step. Leave empty to keep the current due date.",
    id: "9x6oc8jVLH",
    description: "Help text for the due date setting of the Update job workflow step",
  },
  updateJobHint: {
    defaultMessage: "Set a new assignee, a new title, or both.",
    id: "iJtjQD5vxd",
    description: "Help text on the update job step",
  },
  pickAssigneeLocale: {
    defaultMessage: "Locale",
    id: "KZChIBQMpx",
    description: "Pick assignee input: the locale of the work being routed",
  },
  pickAssigneeLocaleHint: {
    defaultMessage: "One locale, or several for a job in many locales.",
    id: "LAxJwBLxhc",
    description: "Help text under the pick assignee locale input",
  },
  pickAssigneeJobType: {
    defaultMessage: "Job type",
    id: "i6KGawBB4l",
    description: "Pick assignee input: the kind of work being routed",
  },
  pickAssigneeSize: {
    defaultMessage: "Size",
    id: "oppq51uTAm",
    description: "Pick assignee input: how big the work is",
  },
  pickAssigneeSizeHint: {
    defaultMessage: "A number of strings or words, usually from an earlier step.",
    id: "evEe+qGm1q",
    description: "Help text under the pick assignee size input",
  },
  pickAssigneeDueAt: {
    defaultMessage: "Due date",
    id: "qM5M7uefMN",
    description: "Pick assignee input: when the work is due",
  },
  pickAssigneeDueAtHint: {
    defaultMessage: "When the work is due, usually from an earlier step.",
    id: "KS8MsRJBMT",
    description: "Help text under the pick assignee due date input",
  },
  pickAssigneeExclude: {
    defaultMessage: "Leave out",
    id: "10TyBR58OA",
    description: "Label of the pick assignee input listing people who are never picked",
  },
  pickAssigneeExcludeHint: {
    defaultMessage:
      "People this step never picks, usually an earlier step's assignee, so one person does not review their own work.",
    id: "C+CHLWK1AO",
    description: "Help text under the pick assignee input listing people who are never picked",
  },
  pickAssigneeRuleNamePlaceholder: {
    defaultMessage: "French reviewers",
    id: "1rKbsS6oj6",
    description: "Example name for a pick assignee rule",
  },
  pickAssigneeRuleMinSize: {
    defaultMessage: "Min size",
    id: "4r4mzKbKI8",
    description: "Pick assignee rule condition: the smallest work the rule covers",
  },
  pickAssigneeRuleMaxSize: {
    defaultMessage: "Max size",
    id: "ElumubpTh/",
    description: "Pick assignee rule condition: the largest work the rule covers",
  },
  pickAssigneeRuleDueWithin: {
    defaultMessage: "Due within (hours)",
    id: "k3fkqe32vX",
    description: "Pick assignee rule condition: how soon the work is due",
  },
  pickAssigneeRuleDueWithinHint: {
    defaultMessage:
      "Matches work due within this many hours, or overdue. Work without a due date does not match.",
    id: "1r8n45NXR9",
    description: "Help text under a pick assignee rule's due date condition",
  },
  pickAssigneeAddRule: {
    defaultMessage: "Add rule",
    id: "+MVU0imCkb",
    description: "Button that adds a rule to the pick assignee rule table",
  },
  pickAssigneeRemoveRule: {
    defaultMessage: "Remove rule {number}",
    id: "w5MQavc77w",
    description: "Button that removes a pick assignee rule",
  },
  pickAssigneeMoveRuleUp: {
    defaultMessage: "Move rule {number} up",
    id: "xDzNX/iyQu",
    description: "Button that checks a pick assignee rule earlier",
  },
  pickAssigneeMoveRuleDown: {
    defaultMessage: "Move rule {number} down",
    id: "6kuZ6kPWkr",
    description: "Button that checks a pick assignee rule later",
  },
  pickAssigneeSearchPeople: {
    defaultMessage: "Search members",
    id: "ElbbeOt+Ym",
    description: "Placeholder of the pick assignee people search",
  },
  pickAssigneeNoPeople: {
    defaultMessage: "No matching members.",
    id: "bQ/4aoAdlV",
    description: "Shown when the pick assignee people search finds nobody",
  },
  pickAssigneePeopleSource: {
    defaultMessage: "People from",
    id: "Y9DpFK1RSa",
    description:
      "Label for choosing whether the Pick assignee step routes work to workspace members or Crowdin project members",
  },
  pickAssigneePeopleSourceHint: {
    defaultMessage:
      "Crowdin people are listed by user ID, and least busy counts their open Crowdin tasks. Switching clears the people in every rule.",
    id: "A9OqXwnNJP",
    description: "Help text under the Pick assignee people source setting",
  },
  pickAssigneeCrowdinIds: {
    defaultMessage: "Comma-separated Crowdin user IDs, such as 12, 14.",
    id: "hLM5fvNoUn",
    description: "Help text for a list of Crowdin user IDs in the Pick assignee step",
  },
  webhookUrl: {
    defaultMessage: "Webhook URL",
    id: "ERM4Ah2Swk",
    description: "Label of the URL that starts a workflow with a webhook trigger",
  },
  webhookUrlHint: {
    defaultMessage:
      "Send a POST request to this URL. Its JSON body is the trigger's body field. Anyone with the URL can start the workflow, so keep it secret.",
    id: "+EERKzwOLN",
    description: "Help text under a workflow's webhook URL",
  },
  webhookUrlUnsaved: {
    defaultMessage: "Save the workflow to get its webhook URL.",
    id: "QeTm6cGbAa",
    description: "Shown instead of the webhook URL before the workflow is saved",
  },
  webhookUrlLoadFailed: {
    defaultMessage: "Couldn't load the webhook URL.",
    id: "AsB7EApHDX",
    description: "Shown when the webhook URL fails to load",
  },
  webhookCopy: {
    defaultMessage: "Copy webhook URL",
    id: "egYJEaDvf/",
    description: "Button that copies a workflow's webhook URL",
  },
  webhookRotate: {
    defaultMessage: "Reset URL",
    id: "JJe6JcgNwt",
    description: "Button that replaces a workflow's webhook URL with a new one",
  },
  webhookRotateHint: {
    defaultMessage: "The old URL keeps working until you publish the workflow again.",
    id: "mCaWPrAH2w",
    description: "Help text under the button that resets a workflow's webhook URL",
  },
  webhookIdempotencyHint: {
    defaultMessage:
      "Send an Idempotency-Key header to make sure a retried request starts only one run.",
    id: "34vtfR8v8B",
    description: "Help text about avoiding duplicate runs from a webhook",
  },
  checkProgressJobId: {
    defaultMessage: "Job ID (optional)",
    id: "KnQWJg+k9n",
    description: "Job setting on the check progress step",
  },
  checkProgressHint: {
    defaultMessage:
      "To wait for people to finish, put this step in a Wait step's condition, for example isApproved.",
    id: "3kHwpx5fUv",
    description: "Help text on the check progress step",
  },
  crowdinProjectId: {
    defaultMessage: "Crowdin project ID",
    id: "t8uH650RAY",
    description: "Numeric Crowdin project setting on the Crowdin steps",
  },
  crowdinConnectionHint: {
    defaultMessage: "Runs with your Crowdin connection once you save the workflow.",
    id: "CuAE1UAURF",
    description: "Help text on Crowdin steps explaining whose Crowdin account they use",
  },
  crowdinFileIds: {
    defaultMessage: "Crowdin file IDs",
    id: "eM7fvx+kZE",
    description: "Comma-separated Crowdin file IDs on the Crowdin steps",
  },
  crowdinFileIdsOptional: {
    defaultMessage: "Crowdin file IDs (optional)",
    id: "yI2t/LpKKW",
    description: "Optional Crowdin file IDs on the Crowdin progress step; empty checks the project",
  },
  crowdinLanguageIds: {
    defaultMessage: "Crowdin language IDs",
    id: "rCZ7pu/N/u",
    description: "Comma-separated Crowdin language IDs on the Crowdin steps",
  },
  crowdinLanguageIdsHint: {
    defaultMessage:
      "Separate IDs with commas, for example fr, de. Leave empty for every target language of the project.",
    id: "bLUZ8jecPz",
    description: "Help text under the Crowdin language IDs setting",
  },
  crowdinPreTranslateMethod: {
    defaultMessage: "Method",
    id: "4lAOeUm1kD",
    description: "Picker for how the Crowdin pre-translate step translates",
  },
  crowdinMethodTm: {
    defaultMessage: "Translation memory",
    id: "Iz/vRg7yYf",
    description: "Crowdin pre-translate method option",
  },
  crowdinMethodMt: {
    defaultMessage: "Machine translation",
    id: "KGh/pkMCst",
    description: "Crowdin pre-translate method option",
  },
  crowdinMethodAi: {
    defaultMessage: "AI prompt",
    id: "d6RsWnHN5O",
    description: "Crowdin pre-translate method option",
  },
  crowdinEngineId: {
    defaultMessage: "MT engine ID",
    id: "apAI8tlflI",
    description: "Crowdin machine translation engine ID on the pre-translate step",
  },
  crowdinAiPromptId: {
    defaultMessage: "AI prompt ID",
    id: "o9f1rqFEpE",
    description: "Crowdin AI prompt ID on the pre-translate step",
  },
  crowdinTaskType: {
    defaultMessage: "Task type",
    id: "9Dyjsfw5UG",
    description: "Picker for the kind of Crowdin task",
  },
  crowdinAssigneeIds: {
    defaultMessage: "Assignee user IDs (optional)",
    id: "lOZKIlYzYj",
    description: "Comma-separated Crowdin user IDs to assign the task to",
  },
  crowdinTaskTitle: {
    defaultMessage: "Task title",
    id: "/uTD7y2d2Z",
    description: "Title of the Crowdin task",
  },
  crowdinTaskDescription: {
    defaultMessage: "Description (optional)",
    id: "JCMhEdFEIr",
    description: "Description of the Crowdin task",
  },
  crowdinTaskIds: {
    defaultMessage: "Crowdin task IDs (optional)",
    id: "tG8dpOeDYA",
    description: "Crowdin task IDs whose status the progress step reports",
  },
  crowdinPreTranslationId: {
    defaultMessage: "Pre-translation ID (optional)",
    id: "tsR11hdac9",
    description: "Crowdin pre-translation whose status the progress step reports",
  },
  crowdinProgressHint: {
    defaultMessage:
      "To wait for Crowdin, put this step in a Wait step's condition, for example tasksDone or isApproved.",
    id: "2CRZfybkI6",
    description: "Help text on the Crowdin progress step",
  },
  tmsProvider: {
    defaultMessage: "TMS",
    id: "61v5cMGSG4",
    description: "Picker for the translation management system a TMS step works with",
  },
  tmsProviderPlaceholder: {
    defaultMessage: "Select a TMS",
    id: "HPkgS8UBu0",
    description: "Placeholder when no translation management system is picked on a TMS step",
  },
  tmsProviderHint: {
    defaultMessage: "Runs with your connection to this TMS once you save the workflow.",
    id: "dwxBiBzyzk",
    description: "Help text on TMS steps explaining whose account they use",
  },
  tmsProviderSmartling: {
    defaultMessage: "Smartling",
    id: "9PZ9rbH4uy",
    description: "Smartling option in the TMS picker",
  },
  tmsProviderPhrase: {
    defaultMessage: "Phrase",
    id: "wGJtB3lUrS",
    description: "Phrase option in the TMS picker",
  },
  tmsProviderLokalise: {
    defaultMessage: "Lokalise",
    id: "exQvUaaACO",
    description: "Lokalise option in the TMS picker",
  },
  tmsProjectId: {
    defaultMessage: "TMS project ID",
    id: "oA/I9MpKdy",
    description: "Setting for the ID of the project in Smartling, Phrase or Lokalise",
  },
  tmsProjectIdHint: {
    defaultMessage: "Copy it from the address or the settings of the project in your TMS.",
    id: "6Mo3J1l5Fz",
    description: "Help text for the TMS project ID setting",
  },
  tmsLanguageIds: {
    defaultMessage: "Languages",
    id: "ExrLgi/raB",
    description: "Comma-separated languages of a TMS job",
  },
  tmsLanguageIdsHint: {
    defaultMessage:
      "Separate codes with commas, for example fr, de. Leave empty for every target language of the TMS project.",
    id: "FegsSt764r",
    description: "Help text for the languages of the TMS job step",
  },
  tmsJobLanguageIdsHint: {
    defaultMessage:
      "Separate codes with commas, for example fr, de. Leave empty for every language of the jobs.",
    id: "erntgs3m1v",
    description: "Help text for the languages of the step that brings translations back",
  },
  tmsJobTitle: {
    defaultMessage: "Job title",
    id: "V8W9SIyW+S",
    description: "Title of the job that the TMS job step opens",
  },
  tmsJobTitlePhraseHint: {
    defaultMessage:
      "Phrase names a job after its file and shows neither a title nor a description.",
    id: "yq4TGeGnjL",
    description: "Help text for the job title of the TMS job step when Phrase is picked",
  },
  tmsJobDescription: {
    defaultMessage: "Description (optional)",
    id: "TF2nAb0LDI",
    description: "Description of the job that the TMS job step opens",
  },
  tmsAssigneeIds: {
    defaultMessage: "Lokalise user IDs (optional)",
    id: "9419HSQ5Mh",
    description: "Comma-separated IDs of the Lokalise users a task goes to",
  },
  tmsJobIds: {
    defaultMessage: "Job IDs",
    id: "h6UjTiBsEB",
    description: "Comma-separated IDs of TMS jobs to bring translations back from",
  },
  tmsJobIdsOptional: {
    defaultMessage: "Job IDs (optional)",
    id: "0G+Pbv9iJ4",
    description: "Comma-separated IDs of TMS jobs whose progress the step reads",
  },
  tmsProgressHint: {
    defaultMessage:
      "Leave empty to look over every open job of the project. To wait for jobs, put jobsEnded in a Wait step's condition.",
    id: "HzMDxF0KHM",
    description: "Help text for the job IDs of the TMS progress step",
  },
  tmsImportMode: {
    defaultMessage: "Imported translations",
    id: "grcTv3Al3p",
    description: "Picker for what happens to translations that were brought back from a TMS",
  },
  tmsImportModeReview: {
    defaultMessage: "Send changes to review",
    id: "sJ8iRRhEBL",
    description: "Option: translations brought back from a TMS go to review",
  },
  tmsImportModeApprove: {
    defaultMessage: "Approve changes",
    id: "RvcjP37TrK",
    description: "Option: translations brought back from a TMS are approved",
  },
  tmsImportModeHint: {
    defaultMessage: "Translations that are already approved are never replaced.",
    id: "SZ8smVkspP",
    description: "Help text for what happens to translations that were brought back from a TMS",
  },
  selectProject: {
    defaultMessage: "Select a project",
    id: "vFjxVFIzmT",
    description: "Placeholder when no project is selected for content sync",
  },
  selectProvider: {
    defaultMessage: "Select a source",
    id: "NkvC0geGcc",
    description: "Placeholder when no content sync provider is selected",
  },
  selectResource: {
    defaultMessage: "Select a resource",
    id: "rXuCG4x28U",
    description: "Placeholder when no repository or CMS space is selected",
  },
  providerGithub: {
    defaultMessage: "GitHub",
    id: "IC/L6/ETfl",
    description: "GitHub provider label on the content sync action",
  },
  providerGitlab: {
    defaultMessage: "GitLab",
    id: "V0L6vHYKYa",
    description: "GitLab provider label on the content sync action",
  },
  providerBitbucket: {
    defaultMessage: "Bitbucket",
    id: "VOHjKf9pLF",
    description: "Bitbucket provider label on the content sync action",
  },
  providerContentful: {
    defaultMessage: "Contentful",
    id: "bWR03+Qpir",
    description: "Contentful provider label on the content sync action",
  },
  providerIntercom: {
    defaultMessage: "Intercom",
    id: "X0ufvWkg5R",
    description: "Intercom provider label on the content sync action",
  },
  triggerBadge: {
    defaultMessage: "Trigger",
    id: "vwVyosrRNf",
    description: "Accessible label for the lightning badge on trigger nodes",
  },
  undoTooltip: {
    defaultMessage: "Undo {action}",
    id: "h9hqEywbg6",
    description:
      "Tooltip of the visual editor's undo button; {action} is what the step did, such as 'adding a step'",
  },
  redoTooltip: {
    defaultMessage: "Redo {action}",
    id: "zfWAg4fbJG",
    description:
      "Tooltip of the visual editor's redo button; {action} is what the step did, such as 'adding a step'",
  },
  undoNothing: {
    defaultMessage: "Nothing to undo",
    id: "bwvCqV1CkU",
    description: "Tooltip of the visual editor's undo button when there is no step to take back",
  },
  redoNothing: {
    defaultMessage: "Nothing to redo",
    id: "2Gc1+aVeLn",
    description: "Tooltip of the visual editor's redo button when there is no step to put back",
  },
  undoActionAdd: {
    defaultMessage: "{count, plural, one {adding a step} other {adding # steps}}",
    id: "+HijiNTvvx",
    description: "What an undo step did, after 'Undo' or 'Redo': nodes were added to the workflow",
  },
  undoActionRemove: {
    defaultMessage: "{count, plural, one {removing a step} other {removing # steps}}",
    id: "mcpumDgw0v",
    description:
      "What an undo step did, after 'Undo' or 'Redo': nodes were removed from the workflow",
  },
  undoActionConnect: {
    defaultMessage: "connecting steps",
    id: "Fm7MxbuOiN",
    description: "What an undo step did, after 'Undo' or 'Redo': an edge was added",
  },
  undoActionDisconnect: {
    defaultMessage: "disconnecting steps",
    id: "t5xBIlTLwl",
    description: "What an undo step did, after 'Undo' or 'Redo': an edge was removed",
  },
  undoActionMove: {
    defaultMessage: "{count, plural, one {moving a step} other {moving # steps}}",
    id: "ZZerbQkD+z",
    description: "What an undo step did, after 'Undo' or 'Redo': nodes were moved on the canvas",
  },
  undoActionConfigure: {
    defaultMessage: "changing a step's settings",
    id: "gl6BIyGKNo",
    description: "What an undo step did, after 'Undo' or 'Redo': a node's settings were changed",
  },
  undoActionRetype: {
    defaultMessage: "changing a step's type",
    id: "enQcoq4887",
    description: "What an undo step did, after 'Undo' or 'Redo': a node was given another type",
  },
  undoActionRename: {
    defaultMessage: "renaming the workflow",
    id: "WdGY58H2dj",
    description: "What an undo step did, after 'Undo' or 'Redo': the workflow's name was changed",
  },
  undoActionEdit: {
    defaultMessage: "the last change",
    id: "8MkwvIyeaM",
    description:
      "What an undo step did, after 'Undo' or 'Redo', when it changed several things at once",
  },
  undoActionAssistant: {
    defaultMessage: "the assistant's changes",
    id: "5dSB/hCLGx",
    description:
      "What an undo step did, after 'Undo' or 'Redo': the assistant changed the workflow",
  },
  stepRunsForReal: {
    defaultMessage: "Runs for real in test runs",
    id: "YkGSzDTzNH",
    description:
      "Label of the mark on a canvas step that a test run runs for real, not on its test data",
  },
  testRunModeLabel: {
    defaultMessage: "In a test run",
    id: "u0c5HG4JX/",
    description:
      "Label of the choice on a workflow step's Test tab between its test data and running it for real",
  },
  testRunModeMocked: {
    defaultMessage: "Use test data",
    id: "CkFkjy7fQ+",
    description: "Choice on a workflow step's Test tab: a test run uses the step's test data",
  },
  testRunModeReal: {
    defaultMessage: "Run for real",
    id: "xsPz0jjx3+",
    description:
      "Choice on a workflow step's Test tab: a test run calls out for real for this step",
  },
  testRunModeRealDescription: {
    defaultMessage:
      "Test runs call out for real for this step: requests are sent, content is generated and messages are delivered. Its test data is kept for when it uses test data again.",
    id: "iUhV4+Yq09",
    description: "On a workflow step's Test tab, when a test run runs the step for real",
  },
  testOutcomeLabel: {
    defaultMessage: "Outcome",
    id: "ElvzqUrelV",
    description:
      "Label of the choice on a workflow step's Test tab of whether the step succeeds or fails in a test run",
  },
  testOutcomeSucceeds: {
    defaultMessage: "Succeeds",
    id: "JuzH9vR7ay",
    description: "Outcome on a workflow step's Test tab: the step returns its test data",
  },
  testOutcomeFails: {
    defaultMessage: "Fails",
    id: "qo0d24Hw+8",
    description:
      "Outcome on a workflow step's Test tab: the step fails with an error in a test run",
  },
  testFailureCode: {
    defaultMessage: "Error code",
    id: "Q7NvaWMPza",
    description: "Box on a workflow step's Test tab for the code of the error the step fails with",
  },
  testFailureMessage: {
    defaultMessage: "Error message",
    id: "MK78Fh8i76",
    description:
      "Box on a workflow step's Test tab for the message of the error the step fails with",
  },
  testFailureStops: {
    defaultMessage: "On error is set to Stop, so the test run stops at this step.",
    id: "M9MtJAsUOq",
    description:
      "On a workflow step's Test tab, what a failure does when the step's On error setting is Stop",
  },
  testFailureContinues: {
    defaultMessage: "On error is set to Continue, so the test run goes on past this step.",
    id: "HtVUcSTMS/",
    description:
      "On a workflow step's Test tab, what a failure does when the step's On error setting is Continue",
  },
  testFailureBranches: {
    defaultMessage: "On error is set to Branch, so the test run takes this step's error path.",
    id: "OiJHVksWWK",
    description:
      "On a workflow step's Test tab, what a failure does when the step's On error setting is Branch",
  },
  testSettingsRealCount: {
    defaultMessage:
      "{count, plural, =0 {Every step uses its test data.} one {# step runs for real.} other {# steps run for real.}}",
    id: "FhxuAfxzUP",
    description:
      "In the test settings popover, how many steps a test run runs for real instead of using test data",
  },
  testSettingsUseTestDataEverywhere: {
    defaultMessage: "Use test data everywhere",
    id: "we+P5cHH+C",
    description:
      "Button in the test settings popover that sets every step to use its test data in test runs",
  },
  testSettingsRunEverythingForReal: {
    defaultMessage: "Run every step for real",
    id: "0dFZxKMyvL",
    description:
      "Button in the test settings popover that sets every step that calls out to run for real in test runs",
  },
  testSettingsAllRealNote: {
    defaultMessage:
      "When every step runs for real, a test run is a live run: Wait steps really wait. It never publishes.",
    id: "m3elLgug6H",
    description: "In the test settings popover, what a test run does when every step runs for real",
  },
  confirmRealTestTitle: {
    defaultMessage: "Run {count, plural, one {# step} other {# steps}} for real?",
    id: "VElAUDjdAE",
    description: "Title of the dialog before a test run in which some steps call out for real",
  },
  confirmRealTestDescription: {
    defaultMessage:
      "These steps call out for real in this test run. What they do happens and cannot be undone.",
    id: "HmXZYnVvj0",
    description: "In the dialog before a test run with steps that run for real",
  },
  confirmRealTestFedBy: {
    defaultMessage: "Uses test data from {steps}",
    id: "XZ5ZBfMizx",
    description:
      "In the dialog before a test run, under a step that runs for real: the mocked steps whose test data it reads",
  },
  confirmRealTestRun: {
    defaultMessage: "Run test",
    id: "GcIOfZ18Z9",
    description: "Button that starts a test run in which some steps call out for real",
  },
  confirmRealTestCancel: {
    defaultMessage: "Cancel",
    id: "4fBLqa8Qde",
    description:
      "Button that closes the dialog before a test run with steps that run for real, without running",
  },
  executionRealStepCount: {
    defaultMessage: "{count, plural, one {# step ran for real} other {# steps ran for real}}",
    id: "HVa66T0BGY",
    description: "In a workflow's run history, how many steps of a test run called out for real",
  },
  executionRanForReal: {
    defaultMessage: "Ran for real",
    id: "r/zdhHnzwh",
    description: "Mark beside a step in a test run's step list: the step called out for real",
  },
  runQaScopeHint: {
    defaultMessage:
      "Leave the file, languages and job empty to check the whole project. Narrow it to check only the work this run produced.",
    id: "DHnnbTgHql",
    description: "Hint above the Run QA step's optional scope settings",
  },
  runQaMode: {
    defaultMessage: "QA input",
    id: "RQx5k3KVUL",
    description: "Label for choosing stored project content or an inline translation pair",
  },
  runQaModeProject: {
    defaultMessage: "Stored project content",
    id: "TZiuVmX3Li",
    description: "Run QA input mode using stored project content",
  },
  runQaModeInline: {
    defaultMessage: "Source and translation",
    id: "P85yq+Sbxp",
    description: "Run QA input mode using an inline translation pair",
  },
  runQaSource: {
    defaultMessage: "Source text",
    id: "7x3zO5jVnm",
    description: "Source text input for inline Translation QA",
  },
  runQaTranslation: {
    defaultMessage: "Translation",
    id: "+a66U3ztvM",
    description: "Translated text input for inline Translation QA",
  },
  runQaSourceLocale: {
    defaultMessage: "Source locale",
    id: "V98dNISM8Q",
    description: "Source locale input for inline Translation QA",
  },
  runQaTargetLocale: {
    defaultMessage: "Target locale",
    id: "WDIsaTgs7G",
    description: "Target locale input for inline Translation QA",
  },
  runQaSelectedChecks: {
    defaultMessage: "Checks",
    id: "MI/Sy9d1Z6",
    description: "Selected Translation QA checks",
  },
  runQaSelectedChecksHint: {
    defaultMessage: "Leave every check clear to use all deterministic checks.",
    id: "Q6EZugWCl5",
    description: "Hint for the selected Translation QA checks",
  },
  runQaProjectPolicies: {
    defaultMessage: "Project policies",
    id: "wlnwgHWUao",
    description: "Project policy overrides for inline Translation QA",
  },
  runQaGlossaryReferences: {
    defaultMessage: "Glossary references",
    id: "dwoJNHdLmv",
    description: "Glossary references for inline Translation QA",
  },
  runQaMemoryReferences: {
    defaultMessage: "Translation memory references",
    id: "ZrKu7ngmMP",
    description: "Translation memory references for inline Translation QA",
  },
  runQaJobId: {
    defaultMessage: "Job (optional)",
    id: "ef9NaZ7SyI",
    description: "Label of the Run QA setting that checks only one job's file and languages",
  },
  runQaJobHint: {
    defaultMessage:
      "Checks this job's file and languages, such as the task that was just marked done. A file or languages set above take precedence.",
    id: "M7UxdPJ+uA",
    description: "Hint under the Run QA step's job setting",
  },
  taskDueInHours: {
    defaultMessage: "Due in (hours)",
    id: "XaxUxOrSQ7",
    description:
      "Label of the setting that sets a task's due date a number of hours after the step runs",
  },
  taskDueInHoursHint: {
    defaultMessage: "Used when the due date above is empty, for example 48 for two days.",
    id: "6cEvqd8zKN",
    description: "Hint under the Due in (hours) setting",
  },
  translationModel: {
    defaultMessage: "Model",
    id: "PvztHJ7g/a",
    description: "Label of the model picker on the AI translate step",
  },
  translationModelOption: {
    defaultMessage: "{model} · {provider}",
    id: "Rj7lgPiXRv",
    description:
      "A model in the AI translate model picker. {model} is the model's name, such as Claude Sonnet 5; {provider} is its company, such as Anthropic",
  },
  translationModelEngine: {
    defaultMessage: "{engine} · Machine translation",
    id: "FNUVEfAYcf",
    description:
      "A machine translation engine in the AI translate model picker. {engine} is its product name, such as Lara",
  },
  translationModelWorkspaceDefault: {
    defaultMessage: "Workspace default ({model})",
    id: "t777vagH+l",
    description:
      "The first option of the AI translate model picker: use the workspace's default model, named in brackets",
  },
  translationModelHyperlocalise: {
    defaultMessage: "Hyperlocalise model",
    id: "591N1TWgL4",
    description: "Name of the model Hyperlocalise provides when the workspace has no model key",
  },
  translationModelHint: {
    defaultMessage: "Models come from the keys saved on the AI engine page.",
    id: "XC2yemH3ML",
    description: "Hint under the AI translate model picker when the workspace has model keys",
  },
  translationModelNoKeysHint: {
    defaultMessage: "Add your own model key on the AI engine page to pick another model.",
    id: "/zkSeTpsHc",
    description: "Hint under the AI translate model picker when the workspace has no model key",
  },
  translationModelKeyMissing: {
    defaultMessage:
      "The {provider} key was removed, so runs of this step will fail. Add the key back on the AI engine page, or pick another model.",
    id: "Jw3Gi+/gC4",
    description:
      "Warning under the AI translate model picker when the chosen model's provider no longer has a key. {provider} is a company such as Anthropic",
  },
  pickAssigneeWhoGetsWork: {
    defaultMessage: "Who gets the work",
    id: "aecsqY+pkY",
    description: "Heading of the Pick assignee step's rule list",
  },
  pickAssigneeFirstMatchHint: {
    defaultMessage:
      "Rules are checked from the top, and the first one that matches picks the people.",
    id: "Of0aXWl4vO",
    description: "Hint under the heading of the Pick assignee rule list",
  },
  pickAssigneePeopleWorkspaceShort: {
    defaultMessage: "Workspace",
    id: "o0hY5snMxf",
    description: "Switch option: Pick assignee chooses among workspace members",
  },
  pickAssigneePeopleCrowdinShort: {
    defaultMessage: "Crowdin",
    id: "0r+UlpiVyK",
    description: "Switch option: Pick assignee chooses among members of a Crowdin project",
  },
  pickAssigneeWhen: {
    defaultMessage: "When",
    id: "dvxgE7t/6r",
    description:
      "Start of a Pick assignee rule read as a sentence, before its conditions, such as: When French · Post-edit",
  },
  pickAssigneeGiveTo: {
    defaultMessage: "Give to",
    id: "pOc5aVf8Xb",
    description:
      "Part of a Pick assignee rule before the people it gives work to, and the label of that people picker",
  },
  pickAssigneeAnyWork: {
    defaultMessage: "Any work",
    id: "aJr8fROpL8",
    description: "A Pick assignee rule with no conditions, which matches all work",
  },
  pickAssigneeNobodyYet: {
    defaultMessage: "Add someone",
    id: "0QFOm4tJ8l",
    description: "Shown in a Pick assignee rule that lists nobody to give work to",
  },
  pickAssigneeEditRule: {
    defaultMessage: "Edit rule {number}",
    id: "dClinyXUcl",
    description: "Accessible name of the button that opens a Pick assignee rule for editing",
  },
  pickAssigneeDoneEditing: {
    defaultMessage: "Done",
    id: "+eA+5Vksp8",
    description: "Button that closes a Pick assignee rule after editing",
  },
  pickAssigneeAddCondition: {
    defaultMessage: "Add condition:",
    id: "Lk+TSYSzSV",
    description: "Label before buttons that add a condition to a Pick assignee rule",
  },
  pickAssigneeConditionLanguage: {
    defaultMessage: "Language",
    id: "nubkRotlhz",
    description: "Pick assignee rule condition: the languages the rule covers",
  },
  pickAssigneeConditionJobType: {
    defaultMessage: "Job type",
    id: "zT/bmgIKqw",
    description: "Pick assignee rule condition: the kinds of work the rule covers",
  },
  pickAssigneeConditionSize: {
    defaultMessage: "Size",
    id: "+Sqei0AfX1",
    description: "Pick assignee rule condition: how big the work is",
  },
  pickAssigneeConditionDueSoon: {
    defaultMessage: "Due soon",
    id: "aYWPIguuDf",
    description: "Pick assignee rule condition: the work is due within some hours",
  },
  pickAssigneeRemoveCondition: {
    defaultMessage: "Remove {condition}",
    id: "TFsFW5hVkk",
    description:
      "Accessible name of the button removing a condition from a Pick assignee rule. {condition} is such as Language",
  },
  pickAssigneeSizeBetween: {
    defaultMessage: "{min} to {max} strings",
    id: "o92FBRmzZ4",
    description: "A Pick assignee rule's size condition with a smallest and a largest size",
  },
  pickAssigneeSizeAtLeast: {
    defaultMessage: "At least {min} strings",
    id: "OgKjCjaCZy",
    description: "A Pick assignee rule's size condition with only a smallest size",
  },
  pickAssigneeSizeAtMost: {
    defaultMessage: "Up to {max} strings",
    id: "84KZCrfskL",
    description: "A Pick assignee rule's size condition with only a largest size",
  },
  pickAssigneeDueWithinSummary: {
    defaultMessage: "{hours, plural, one {Due within # hour} other {Due within # hours}}",
    id: "nn7p7k3j7J",
    description: "A Pick assignee rule's due date condition in a few words",
  },
  pickAssigneeRulePeopleRequired: {
    defaultMessage: "Choose at least one person, or this rule never gives anyone the work.",
    id: "8EkdWZQMfv",
    description: "Hint under the people of a Pick assignee rule that lists nobody",
  },
  pickAssigneeRuleNameOptional: {
    defaultMessage: "Name (optional)",
    id: "LKyA0dG5KX",
    description: "Pick assignee rule field: a label for the rule, shown in run results",
  },
  pickAssigneeEveryoneElse: {
    defaultMessage: "Everyone else",
    id: "ylYyK6Ghj/",
    description: "The last row of the Pick assignee rule list: the people for work no rule matches",
  },
  pickAssigneeEveryoneElseHint: {
    defaultMessage: "Work no rule matches goes to these people.",
    id: "rL3GEDge3g",
    description: "Hint under the Everyone else people of the Pick assignee step",
  },
  pickAssigneeEveryoneElseEmptyHint: {
    defaultMessage:
      "Nobody here: work no rule matches stops the workflow at this step, and its error branch can take over.",
    id: "ELa0f1e6vV",
    description:
      "Hint under the Everyone else people of the Pick assignee step when it lists nobody",
  },
  pickAssigneeSeveralPeople: {
    defaultMessage: "When a rule has several people",
    id: "fg7iDe+nGK",
    description:
      "Label of the Pick assignee setting for how one person is chosen from a rule's people",
  },
  pickAssigneeStrategyLeastBusyShort: {
    defaultMessage: "Least busy",
    id: "k2+UIyKvLw",
    description: "Pick assignee strategy: the person with the fewest open tasks",
  },
  pickAssigneeStrategyRoundRobinShort: {
    defaultMessage: "Take turns",
    id: "lYLmLt89sa",
    description: "Pick assignee strategy: each person in turn across runs",
  },
  pickAssigneeStrategyFirstShort: {
    defaultMessage: "Always first",
    id: "YNvlBu7SPQ",
    description: "Pick assignee strategy: always the first person of the rule",
  },
  pickAssigneeStrategyLeastBusyDescription: {
    defaultMessage: "Gives the task to whoever has the fewest open tasks.",
    id: "y2Gj4gWcEj",
    description: "Explains the Least busy strategy of the Pick assignee step",
  },
  pickAssigneeStrategyRoundRobinDescription: {
    defaultMessage: "Gives each task to the next person in the list, starting over after the last.",
    id: "ct6ilY5lQX",
    description: "Explains the Take turns strategy of the Pick assignee step",
  },
  pickAssigneeStrategyFirstDescription: {
    defaultMessage: "Always gives the task to the first person in the list.",
    id: "3aczxJY1Lc",
    description: "Explains the Always first strategy of the Pick assignee step",
  },
  pickAssigneeWorkDetails: {
    defaultMessage: "Work details",
    id: "9s4616Cllw",
    description:
      "Collapsible section of the Pick assignee step holding the language, job type, size and due date of the work being routed",
  },
  pickAssigneeWorkDetailsEmpty: {
    defaultMessage: "Not set yet",
    id: "ao1z6PozEJ",
    description: "Summary of the Pick assignee work details when none is set",
  },
  pickAssigneeWorkDetailsHint: {
    defaultMessage: "What the rules are checked against. Earlier steps usually fill these in.",
    id: "LhwzVEAhB/",
    description: "Hint at the top of the Pick assignee work details",
  },
  pickAssigneeWorkLanguageFrom: {
    defaultMessage: "Language from {step}",
    id: "DMOa+ySF7J",
    description:
      "Pick assignee work details summary: the language comes from an earlier step, named",
  },
  pickAssigneeWorkLanguage: {
    defaultMessage: "Language {value}",
    id: "M8dPjtBLmw",
    description: "Pick assignee work details summary: the language is set to a value",
  },
  pickAssigneeWorkJobTypeFrom: {
    defaultMessage: "Job type from {step}",
    id: "52S1occZjF",
    description:
      "Pick assignee work details summary: the job type comes from an earlier step, named",
  },
  pickAssigneeWorkJobType: {
    defaultMessage: "Job type {value}",
    id: "E8NdblNZqr",
    description: "Pick assignee work details summary: the job type is set, such as Post-edit",
  },
  pickAssigneeJobTypeNotSet: {
    defaultMessage: "Not set",
    id: "uuXUK3CnfB",
    description:
      "Option of the Pick assignee job type picker: no job type, so only rules without a job type condition match",
  },
  pickAssigneeJobTypeSelectHint: {
    defaultMessage: "Rules with a job type condition only match work of that type.",
    id: "jzeVm2VSD7",
    description: "Hint under the Pick assignee job type picker",
  },
  pickAssigneeLocaleInvalid: {
    defaultMessage: "{value} isn't a language code. Use one such as fr or de-DE.",
    id: "L3Y+RACw3s",
    description:
      "Error under the Pick assignee rule languages when a typed entry is not a language code",
  },
  pickAssigneeLocalesRegionHint: {
    defaultMessage:
      "Press Enter after each code. A language such as fr also matches fr-FR and fr-CA.",
    id: "vNgoNM2Hav",
    description: "Hint under the Pick assignee rule languages",
  },
  pickAssigneeAddLocale: {
    defaultMessage: "Add a language",
    id: "Z+lU+IDNMA",
    description:
      "Accessible name of the box where a language code is typed into a Pick assignee rule",
  },
  pickAssigneeRemoveLocale: {
    defaultMessage: "Remove {locale}",
    id: "zjC42pHmLh",
    description: "Accessible name of the button removing a language from a Pick assignee rule",
  },
  setupChecklistTitle: {
    defaultMessage: "Finish setting up",
    id: "bUpxVj2Eqt",
    description:
      "Heading of the checklist of steps that still need settings before the workflow can be published",
  },
  setupChecklistHint: {
    defaultMessage:
      "{count, plural, one {One step needs a setting before you can publish.} other {# steps need settings before you can publish.}} Select one to set it.",
    id: "7DSpENM0fR",
    description: "Text under the Finish setting up heading of the workflow editor",
  },
  pickAssigneeWorkFromEarlier: {
    defaultMessage: "Filled in by an earlier step",
    id: "b7qe1P2XlR",
    description:
      "Pick assignee work details summary when a setting is filled in by an earlier step",
  },
  translationModelWorkspaceDefaultUnknown: {
    defaultMessage: "Workspace default",
    id: "LfFRM9ATj1",
    description:
      "The first option of the AI translate model picker when the person cannot see which model the workspace uses",
  },
  stepToolbar: {
    defaultMessage: "Step actions",
    id: "LiPBg3SL4O",
    description: "Accessible name of the toolbar above the selected step on the workflow canvas",
  },
  duplicateStep: {
    defaultMessage: "Duplicate step",
    id: "b2PS+IZkKG",
    description: "Toolbar button that copies the selected workflow step beside itself",
  },
  wireToolbar: {
    defaultMessage: "Wire actions",
    id: "5ceCmWpjs6",
    description: "Accessible name of the toolbar on the selected wire of the workflow canvas",
  },
  removeWire: {
    defaultMessage: "Remove wire",
    id: "uWxE7kssLH",
    description: "Toolbar button that removes the selected wire between two workflow steps",
  },
  canvasOverview: {
    defaultMessage: "Workflow overview",
    id: "X2ueTrHn1p",
    description:
      "Accessible name of the small map of the whole workflow in the corner of a large canvas",
  },
  commitOrChangePlaceholder: {
    defaultMessage: "Commit SHA or prepared change ID",
    id: "Cvv3s1tAjU",
    description: "Placeholder of the field for a commit or a prepared change",
  },
  contractNoFields: {
    defaultMessage: "None",
    id: "uddyG7sUNw",
    description: "Shown when a workflow has no input or output fields",
  },
  executionInput: {
    defaultMessage: "Execution input",
    id: "5AUtIWhIQ7",
    description: "Screen reader name of the point where a workflow step is started from",
  },
  runModeLive: {
    defaultMessage: "live",
    id: "2El07LhKHm",
    description: "Run mode of a workflow run that did real work, not a test",
  },
  addStepDialog: {
    defaultMessage: "Add a step",
    id: "loMmEQfzgz",
    description: "Screen reader name of the popup that picks the next step of a workflow",
  },
  dataInput: {
    defaultMessage: "Data input: {name}, {type}",
    id: "K3LUBWZH0E",
    description: "Screen reader name of a data input of a workflow step",
  },
  dataInputOptional: {
    defaultMessage: "Data input: {name}, {type}, optional",
    id: "xOWt+brR1O",
    description: "Screen reader name of an optional data input of a workflow step",
  },
  dataOutput: {
    defaultMessage: "Data output: {name}, {type}",
    id: "6G5y2uQC7I",
    description: "Screen reader name of a data output of a workflow step",
  },
  dataOutputOptional: {
    defaultMessage: "Data output: {name}, {type}, optional",
    id: "HFJEYQo3UJ",
    description: "Screen reader name of an optional data output of a workflow step",
  },
  optionalType: {
    defaultMessage: "{type} (optional)",
    id: "zSS1ZXjmSU",
    description: "Type of an optional input or output of a workflow step, in its tooltip",
  },
  mergeInput: {
    defaultMessage: "Merge input: {name}",
    id: "d+bONYYZMb",
    description: "Screen reader name of an input of a workflow step that joins branches",
  },
  literalSegment: {
    defaultMessage: "Literal {number}",
    id: "8Yvg0g5L6b",
    description: "Name of a piece of fixed text in the step that joins text",
  },
  templatePlaceholder: {
    defaultMessage: "Hello, {token}!",
    id: "LUr39bmJIO",
    description:
      "Example in the text template field. {token} is a placeholder such as name in double braces.",
  },
  contractFieldOptional: {
    defaultMessage: "{type} · optional",
    id: "p2k1al6Y/F",
    description: "Type of a workflow field that can be left empty",
  },
  contractFieldRequired: {
    defaultMessage: "{type} · required",
    id: "vQPeCl00ud",
    description: "Type of a workflow field that must be filled in",
  },
  publishFailed: {
    defaultMessage: "Couldn't publish the workflow",
    id: "jjhpc3qm/4",
    description:
      "Title of the notice under the workflow editor header when turning a workflow on, or saving one that is on, fails to publish it",
  },
  pauseFailed: {
    defaultMessage: "Couldn't pause the workflow",
    id: "4i4TD/XO/+",
    description:
      "Title of the notice under the workflow editor header when turning a workflow off fails",
  },
  connectFailed: {
    defaultMessage: "Couldn't connect these steps",
    id: "bgBxfM3T8M",
    description:
      "Title of the notice beside a step when the line dropped on it is not allowed. The reason follows.",
  },
});
