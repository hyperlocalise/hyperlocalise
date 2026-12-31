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

export const addingStepsMessages = defineMessages({
  needsCrowdin: {
    defaultMessage: "Needs a Crowdin connection",
    id: "37OJh/FsJM",
    description: "Note under a Crowdin step in the step list, while Crowdin is not connected",
  },
  needsTms: {
    defaultMessage: "Needs a TMS connection",
    id: "f4KCiQxLOR",
    description:
      "Note under a step that works in a translation management system, while none is connected",
  },
  comingSoon: {
    defaultMessage: "Coming soon",
    id: "Pbjej2iS6R",
    description: "Tooltip when a visual editor control is not yet implemented",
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
    defaultMessage: "Import source files into a project and push ready translations back.",
    id: "5lxjVSyCbo",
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
    defaultMessage: "Assign job",
    id: "KdYuEg+wu8",
    description: "Catalog title for the node that assigns translation work to a person",
  },
  nodeCreateTaskHint: {
    defaultMessage: "Give a person a translate, post-edit, or proofread job.",
    id: "gzlTdjenPN",
    description: "Catalog description for the assign job node",
  },
  nodeApplyJobTemplate: {
    defaultMessage: "Apply job template",
    id: "BOsyCZVBSB",
    description:
      "Catalog title for the node that applies a saved job template: a chain of post-edit and proofread jobs",
  },
  nodeApplyJobTemplateHint: {
    defaultMessage:
      "Make a saved chain of post-edit and proofread jobs for each file and language.",
    id: "dFHAEXl7VZ",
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
  nodeListReviewWork: {
    defaultMessage: "List work to review",
    id: "x6+CVCpXnQ",
    description: "Catalog title for the step that lists files and languages with review work",
  },
  nodeListReviewWorkHint: {
    defaultMessage:
      "Find each file and language with translations that need review and that nobody has a job for.",
    id: "igAIaYIQ6N",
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
    defaultMessage: "Choose assignee",
    id: "TGNEhEhPTo",
    description: "Catalog title for the step that chooses who does a piece of work",
  },
  nodePickAssigneeHint: {
    defaultMessage: "Choose who does the work by language, job type, size or due date.",
    id: "PSjX9kAzAr",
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
      "Send a finished job's approved translation to another project as its source file.",
    id: "FE0g2mJA17",
    description: "Catalog description for the use translation as source step",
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
  nodeCreateIssue: {
    defaultMessage: "Create Linear or Jira issue",
    id: "lmuK0F+Vbv",
    description: "Catalog title for the workflow step that creates an issue in Linear or Jira",
  },
  nodeCreateIssueHint: {
    defaultMessage: "Create an issue in a Linear team or a Jira project.",
    id: "ENvaH1qGoO",
    description:
      "Catalog description for the workflow step that creates an issue in Linear or Jira",
  },
  contextPickerTitle: {
    defaultMessage: "Add a step",
    id: "I4W/7/gfOu",
    description: "Heading of the menu that appears when adding a step on the canvas",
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
  nodeRetryHint: {
    defaultMessage: "Re-run a body region with backoff",
    id: "L+aQftO9Id",
    description: "Retry policy node picker hint",
  },
  addStepDialog: {
    defaultMessage: "Add a step",
    id: "loMmEQfzgz",
    description: "Screen reader name of the popup that picks the next step of a workflow",
  },
});
