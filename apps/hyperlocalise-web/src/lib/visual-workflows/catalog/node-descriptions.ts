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
import type { VisualCatalogType } from "../schema/types";

/**
 * What each node is, in plain English, for the assistant's prompt. The node picker shows the
 * person the same words through its localised messages (`adding-steps.messages.ts`);
 * these are kept here because that file is client-only and the prompt is built on the server.
 */
export const VISUAL_NODE_DESCRIPTIONS: Record<
  VisualCatalogType,
  { title: string; purpose: string }
> = {
  "trigger.manual": { title: "Manual trigger", purpose: "Start this workflow on demand." },
  "trigger.scheduled": { title: "Schedule", purpose: "Run on a recurring schedule." },
  "trigger.github": { title: "GitHub", purpose: "Start when a repository event occurs." },
  "trigger.source_upload": {
    title: "Source upload",
    purpose:
      "Start when a source file is uploaded: new files only, or updated files too, optionally only paths matching glob or regex patterns. Gives the file's path, name, extension, branch, whether it is new, and the project's source and target locales.",
  },
  "trigger.webhook": {
    title: "Webhook",
    purpose:
      "Start when another system, such as a TMS, CMS or CI job, sends an HTTP POST to the workflow's webhook URL. The JSON body is available to later steps.",
  },
  "trigger.job_changed": {
    title: "Job changed",
    purpose:
      "Start when a job in the workspace is created, changes status, is reassigned, or gets a new due date, title or description. Filters narrow it to a project, job kinds, or the status the job moved to. Post-edit is a job kind of its own here: a post-edit task matches Post-edit and not Proofread, though its kind reads proofread everywhere else. Later steps get the job's id, kind, project, new status and previous status, and when the job has them its task step, file, languages, owner and due date.",
  },
  "action.http": { title: "HTTP Request", purpose: "Call an HTTP endpoint." },
  "action.content_sync": {
    title: "Content sync",
    purpose:
      "Pull source files into a project and send translations back: ready ones to GitHub, approved ones to GitLab or Bitbucket.",
  },
  "action.create_pull_request": {
    title: "Create pull request",
    purpose:
      "Open a pull or merge request for prepared repository changes, or return the existing request when the same head and base are replayed.",
  },
  "action.notify_slack": { title: "Notify Slack", purpose: "Send a Slack message to a channel." },
  "action.notify_email": {
    title: "Send email",
    purpose: "Send a transactional email through Resend or SendGrid.",
  },
  "action.create_issue": {
    title: "Create Linear or Jira issue",
    purpose:
      "Create an issue in a Linear team or a Jira project, with the account of the person who set up the step. Gives the issue's identifier and URL.",
  },
  "action.machine_translate": {
    title: "AI translate",
    purpose:
      "Translate a source file with AI and translation memory, with the workspace's default model or one the step names. Drafts land as needing review. The step ends as soon as its job is queued; the translation finishes later.",
  },
  "action.create_translation_job": {
    title: "Create translation job",
    purpose:
      "Create a durable translation job from text or a stored file for one or more target locales.",
  },
  "action.create_task": {
    title: "Assign task",
    purpose:
      "Give a person a translate, post-edit, or proofread task on a source file, with an optional due date or a number of hours until it is due, for MTPE and TEP steps. A post-edit or proofread task can come after an AI translate job or an earlier task: it is made at once, waits, and opens by itself when that job finishes or is marked done. If that job is cancelled, the task keeps waiting until a manager cancels it too.",
  },
  "action.apply_job_template": {
    title: "Apply job template",
    purpose:
      "Apply one of the workspace's job templates: one chain of post-edit and proofread tasks per file and language, each task after the one before, all made at once or none. The template revision chosen in the editor is pinned, so a template changed since then fails the step instead of making different tasks. Gives each chain's job ids, the first and last job of every chain, and the number of jobs.",
  },
  "action.check_progress": {
    title: "Check progress",
    purpose:
      "Count untranslated, needing-review and approved strings, and read a job's status, at the moment it runs. As the condition of a Wait it holds the workflow until a file is translated or approved, or a job is done, before a step that is not a task, such as a sync, an email or a message. It does not make a task wait: Assign task's Comes after does that.",
  },
  "action.run_qa": {
    title: "Run QA checks",
    purpose:
      "Run the project's QA checks and report errors and warnings: on the whole project, or only one source file, some languages, or the file and languages of a job. Reports the quality score when the project scores translations, the AI quality estimate when that check is on, and needsHumanReview: true when QA did not pass, the estimate flagged segments, or the project's content domain always needs review.",
  },
  "action.list_review_work": {
    title: "List work to review",
    purpose:
      "List each file and language of a project that has translations waiting for review and no open post-edit or proofread task, so a For each on a schedule can give each one to a person once. Each item has projectId, sourceFileId, path, targetLocale and needsReview. Edits made in the editor show up here at the next run; nothing starts from an edit itself.",
  },
  "action.list_source_files": {
    title: "List source files",
    purpose:
      "List a project's source files, optionally under a path, so a For each can translate or assign every file.",
  },
  "action.promote_to_master_tm": {
    title: "Promote to Master TM",
    purpose:
      "Write a project's approved translations into its Master TMs, in every language or one. Use it after a QA gate or approval so only signed-off work reaches the Master TM. A project with no Master TM promotes nothing and returns reason no_master_tm.",
  },
  "action.translation_as_source": {
    title: "Use translation as source",
    purpose:
      "Send a finished task's Word, Excel, JSON or HTML file to another project as its source file, with its approved translation in that project's source language. Takes jobId from a Job changed trigger on Proofread tasks with Changes set to status changed and New status Succeeded; the trigger's project must be the project the files are in, which the person chooses, and Send to project must be a different project. When nothing should be sent, sent is false and reason is one of already_sent, sent_from_destination, task_has_no_file, task_in_other_language, source_file_not_found, unsupported_file_format, no_strings, not_on_default_branch. When a person must act first (translations_not_approved, destination_file_replaced, destination_branch_protected, source_file_not_ready, source_file_read_failed, file_reads_differently, file_cannot_be_written, same_project, project_not_native) the step fails with that code: with On error set to stop, the run fails and can be retried once fixed; with an error branch, later steps can read error.code and error.message; with an error branch or continue, the run cannot be retried and the file is sent from the Files page.",
  },
  "action.find_string_context": {
    title: "Find string context",
    purpose:
      "Search the project's linked code repositories on GitHub, GitLab (including self-hosted) or Bitbucket for where each string of a source file is used and save what it is, where it shows and how to translate it, so translators and machine translation see it. Wire projectId, sourcePath and branchName from a Source upload trigger. By default only strings with no saved context for their current text are looked up (refresh looks every string up again), up to maxKeys per run; truncated is true when strings were left for the next run. A string the repository had nothing for is searched again after 7 days. Outputs repositoryFullName, foundCount, notFoundCount, skippedCount (already had context), previouslyNotFoundCount (found nothing in the last 7 days, not searched again yet), foundKeys and notFoundKeys. Runs before Create translation job so the job uses the context. Leave repositoryFullName empty to search the project's linked repositories (or the workspace's enabled GitHub repositories when the project links none), or set it to one `provider:fullName` repository key.",
  },
  "action.file_read": {
    title: "Read file",
    purpose: "Read bounded content and metadata from an organization-scoped stored file.",
  },
  "action.file_write": {
    title: "Write file",
    purpose: "Create an idempotent stored file with actor and provenance metadata.",
  },
  "action.file_convert": {
    title: "Convert file",
    purpose: "Create a derived localisation file in a supported lossless format.",
  },
  "action.update_job": {
    title: "Update job",
    purpose:
      "Reassign a job to a workspace member, rename it, or set its due date or a number of hours until it is due.",
  },
  "action.pick_assignee": {
    title: "Pick assignee",
    purpose:
      "Choose who does a piece of work from a rule table on locale, job type, size and due date, then spread it first-listed, round-robin or to the least busy person. People are workspace members or Crowdin project members. Wire the result into Assign task, Update job or Crowdin task.",
  },
  "action.crowdin_pre_translate": {
    title: "Crowdin pre-translate",
    purpose:
      "Pre-translate Crowdin files with translation memory, a machine translation engine, or an AI prompt.",
  },
  "action.crowdin_create_task": {
    title: "Crowdin task",
    purpose:
      "Create a Crowdin translate or proofread task for each target language, assigned to Crowdin users, with an optional deadline.",
  },
  "action.crowdin_check_progress": {
    title: "Crowdin progress",
    purpose:
      "Report Crowdin translation and approval progress, task statuses, and a pre-translation's status. Use it as the condition of a Wait to pause until Crowdin work is done.",
  },
  "action.tms_create_job": {
    title: "TMS job",
    purpose:
      "Send a source file to Smartling, Phrase or Lokalise and open a translation job for it there, with languages and an optional due date. Crowdin has its own Crowdin task step.",
  },
  "action.tms_check_progress": {
    title: "TMS progress",
    purpose:
      "Report how far Smartling, Phrase or Lokalise jobs are, or which open jobs of the project are late. Use jobsEnded as the condition of a Wait to pause until the jobs are done or cancelled.",
  },
  "action.tms_get_translations": {
    title: "Get translations from TMS",
    purpose:
      "Bring the translated files of Smartling, Phrase or Lokalise jobs back and import them into the project's source file. Approved translations are never replaced.",
  },
  "logic.if": { title: "If", purpose: "Branch on a condition." },
  "logic.switch": { title: "Switch", purpose: "Route to one of several branches." },
  "logic.set": { title: "Set fields", purpose: "Assign values into the workflow context." },
  "logic.create_object": {
    title: "Create object",
    purpose: "Construct an object from named typed values.",
  },
  "logic.merge_objects": {
    title: "Merge objects",
    purpose: "Combine objects with an explicit conflict policy.",
  },
  "logic.select_path": {
    title: "Get field",
    purpose: "Read a typed value from an object or array using a safe path.",
  },
  "logic.coalesce": {
    title: "Default value",
    purpose: "Return the first available value from an ordered list.",
  },
  "logic.compare": {
    title: "Compare",
    purpose: "Compare typed values or combine boolean predicates without implicit coercion.",
  },
  "logic.json_parse": {
    title: "Parse JSON",
    purpose: "Parse JSON text into a structured value.",
  },
  "logic.json_stringify": {
    title: "Stringify JSON",
    purpose: "Serialize a structured value as JSON text.",
  },
  "logic.schema_validate": {
    title: "Validate schema",
    purpose: "Validate a value against a bounded structured schema.",
  },
  "logic.text_template": {
    title: "Text template",
    purpose: "Build text from a template and stable typed placeholders.",
  },
  "logic.concatenate": {
    title: "Concatenate text",
    purpose: "Join ordered literals and typed input values into text.",
  },
  "ai.agent": {
    title: "AI Agent",
    purpose:
      "Runs an agent on a prompt with optional instructions, skills and tools (web search, fetch URL, glossary, guidelines, read a GitHub repository).",
  },
  "ai.decide": {
    title: "Decide",
    purpose:
      "Answers typed Yes/No, Choice or Score questions about text, images or video with calibrated probabilities. One Yes/No or Choice question can branch the workflow, with an Uncertain output for answers below the confidence threshold.",
  },
  "logic.for_each": { title: "Loop", purpose: "Iterate over a collection sequentially." },
  "logic.array_transform": {
    title: "Array transform",
    purpose: "Filter, map, reduce, or find values in an ordered collection.",
  },
  "logic.retry": { title: "Retry", purpose: "Re-run a body region with backoff." },
  "flow.human_approval": {
    title: "Human approval",
    purpose: "Pause until an authorized reviewer decides or the request expires.",
  },
  "flow.wait": { title: "Wait", purpose: "Pause until a duration, timestamp, or condition." },
  "flow.stop": {
    title: "Stop workflow",
    purpose: "Complete or intentionally cancel this workflow.",
  },
  "flow.return": {
    title: "Return outputs",
    purpose: "Complete this workflow with declared typed outputs.",
  },
  "flow.fail": {
    title: "Fail workflow",
    purpose: "Stop with a controlled error code and safe message.",
  },
  "logic.merge": { title: "Merge", purpose: "Coordinate multiple incoming execution paths." },
  "logic.sequence": {
    title: "Sequence",
    purpose: "Dispatch execution paths in a configured order.",
  },
  "logic.try_catch": {
    title: "Try / Catch",
    purpose: "Handle failures from a bounded execution region.",
  },
  "flow.call_workflow": {
    title: "Call workflow",
    purpose: "Run a published version of another workflow and use what it returns.",
  },
};
