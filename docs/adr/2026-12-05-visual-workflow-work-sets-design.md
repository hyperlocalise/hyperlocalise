# Visual workflows that work on a set of files, languages and strings

**Status:** Proposed

A review of the visual workflow builder as a localisation manager meets it, a comparison with Crowdin, Phrase, Blackbird and n8n, and a design that lets one run cover many files, many languages and chosen strings, in any combination.

## Context

A blog sync of some twenty posts put twenty messages in a Slack channel, one after another:

> \_posts/en/hyperlocalise-selected-for-slator-language-ai-50-under-50.md is being translated with AI
>
> \_posts/en/hyperlocalisation-why-global-growth-needs-more-than-translation.md is being translated with AI

The manager wanted one message, and behind it one piece of work: "these twenty posts, into these languages, post-edited by these people". The builder cannot say that today.

### What the builder does today

1. **A run is one file.** The Source upload trigger fires once per uploaded file version (`dispatchSourceUploadAutomations`, called from the per-file ingest step). The run key is workflow, version and file. A sync that brings N files starts N runs that know nothing of each other. The sync's run id is stored on each file version, but the trigger never reads it.
2. **Unchanged files run again.** A new commit re-imports every file in a synced folder, so the workflow runs on files whose content did not change (noted in `2026-11-04-project-sync-panel-design.md`).
3. **Scope is typed into each step as text.** AI translate, Assign task, Check progress and Run QA each take one source file id and a comma-separated list of languages. There is no shared idea of "the work this run is about", so the same scope is repeated in every step and can drift between them.
4. **Strings cannot be chosen.** No trigger or step filters by string. The jobs API already takes a job on chosen strings across files (`keysTranslationJobInputSchema`: `sourceFileIds`, `keys`, `tags`, `stringIds`, `needing`), but no workflow step reaches it.
5. **Files times languages cannot be built.** A For each cannot sit inside another, a loop stops at 100 items, and the shipped templates loop over languages inside a per-file run. The result is one task per file and language.
6. **Nothing gathers.** There is no step that collects results across runs or waits for a batch, and no grouping on a notification. The Slack step is a channel id typed by hand and a message; it sends once per run.
7. **The GitHub push trigger knows no files.** Its run gets the branch and commit ids only.
8. **The templates ship the noise.** The message in the screenshot is the default text of "MTPE: AI translation, then post-edit". Every upload template posts per file.

What is already good and stays: the path patterns with "Try a path", the test run with mock or real steps, run history with per-step input and output, retry, Pick assignee with its rule table, claim and auto assignment, Comes after, and due dates counted from the run.

### What other tools do

Read from their documentation through search results; the Crowdin, Phrase, Blackbird and n8n documentation sites could not be opened from the session that wrote this, so details marked "unconfirmed" should be checked before they are quoted to a customer.

| | Unit a rule works on | Many files, many languages | Filters | Notifications |
| --- | --- | --- | --- | --- |
| **Crowdin** | A string per language moving through workflow steps. Tasks are made apart from workflows. | A task can hold many files; choosing N languages makes N tasks. Files or strings can be split among assignees by word count. | Tasks: labels to include and exclude, each "any" or "all", and "modified within a period". Workflow routing needs a store app (path filter, router on text and length) or a code step. | Per event. Webhooks can be batched into one request. No digest found (unconfirmed). |
| **Phrase Strings** | An upload batch, a schedule or a manual run. | One job spans many keys and many languages. "Only updated languages". Keys already in an open job are skipped. | Key state (untranslated, unverified) and tags. No key-name or word-count filter found (unconfirmed). | Per event type: instant, every 4 hours, daily or never. |
| **Phrase TMS (APC)** | A scan of a watched folder. | A choice: one project for all changes, per folder, or per file. | File name pattern, folders, chosen files. | Email templates. |
| **Phrase Orchestrator** | An event starts one execution; loops inside it. | Loops and parallel branches; "Wait for trigger" pauses for an event. | Trigger filters and conditions on payload fields; jq for reshaping. | A Slack action; a summary is built by hand. |
| **Blackbird** | An event starts one "flight". Steps give named, typed outputs. | An explicit Loop over a list; steps outside it run once. Gathering results from a loop is awkward (unconfirmed). | Optional inputs on the trigger act as filters; a Decision step. | A Slack step placed after the loop. |
| **n8n** | A list of items flows between steps; most steps run once per item without saying so. | Split Out and Aggregate turn lists into items and back. | Filter, If and Switch; "all" or "any" but not both in one step. | One per item unless an Aggregate comes first. "Why did Slack send 50 messages" is a standing question in its forum. |

What to take:

- **Phrase Strings, the batch as the unit.** An upload batch starts one run, a job covers keys and languages together, and work already in an open job is left out. This is the closest to what the manager asked for.
- **Phrase APC, the grouping as one choice.** "For all changes, per folder or per file" is one setting, not a loop the manager draws.
- **Phrase Strings and Crowdin, how often to tell me.** Instant, every few hours or daily, set where the message is sent.
- **Crowdin, labels with any, all and exclude**, and splitting large work by word count.
- **Blackbird, pick an output, never type a path**, and waiting for a job as a plain step. The builder already has both.
- **n8n, see the data at every step.** A table of what a step received and gave, kept from the last run.

What to leave:

- **n8n's unstated once-per-item.** It is the same fault as ours: the manager cannot see how many times a step will run. How many times must be stated on the step.
- **Expression languages** (n8n's JavaScript, Orchestrator's jq, Crowdin's code step). A localisation manager should not need one to say "tier-one languages, untranslated strings".
- **Loops as the only way to cover many things.** Blackbird and Orchestrator make the manager draw a loop for languages and another for files. Nine times in ten the manager wants to say how work is divided, not to walk a list.

## Decision

No new step. The steps a manager already uses say what they work on, in one line that reads as a sentence, and each part of the sentence opens a short list of choices.

Three ideas, each usable without the others:

1. A run starts for **everything that arrived together**.
2. Each step has a **What** line: files, languages, strings.
3. Messages are **gathered** where they are sent.

### 1. One run for everything that arrived together

The Source upload trigger gains **Start a run**:

- **For each sync or upload** (new default)
- **For each file** (today's behaviour; existing workflows keep it)

and **Skip files whose content did not change**, on by default.

#### What "together" is

The identity already exists. Every file version stores `workflow_run_id`, `commit_sha` and `upload_surface` (`repository_source_file_versions`):

| Where files enter | What is stored today | Batch |
| --- | --- | --- |
| Repository sync (GitLab, Bitbucket) | The sync's run id on every version it stores (`storeRepositorySourceFile`), and the commit | The sync run |
| Repository sync (GitHub) | The same, through `uploadRepositorySourceFilesFromSandbox` | The sync run |
| Public API (`/v1` files) and the project upload route | `workflowRunId` if the caller sends one | The caller's id |
| Files page | The route accepts `workflowRunId`; the dialog sends none | One id per drop, made by the dialog (new) |
| Connectors (Sanity, Figma, Canva, Contentful and the rest) | One document per call | The document, as today |

So a batch is the project and the `workflow_run_id`. A version without one is a batch of itself, which is today's behaviour. There is no timer and no "wait until quiet".

Three things are missing:

- **The id does not reach the trigger.** The ingest event (`SourceFileIngestEventData`) carries the version, not the run, and `dispatchSourceUploadAutomations` is called per file. It reads the run id from the version it already has.
- **Nothing says a batch is complete.** For a sync, the sync knows: GitLab and Bitbucket already wait for every version to be read before they finish (`waitForSourceFileVersionIngest`), so the run starts there, once, with the versions that sync stored. GitHub's sync gains the same wait. For an upload with a caller's id, the run starts when a file finishes reading and no other version with that id is still pending or being read. A file that arrives under the same id after that starts a second run holding only the late files; the run key is the workflow, its version, the id and the first late version.
- **GitHub re-imports on every commit.** GitLab skips a file whose content matches the last version (`skipUnchanged: "content"`); GitHub skips only within the same commit. GitHub moves to the content rule. This is the cause of the repeats noted in `2026-11-04-project-sync-panel-design.md`, and it needs no trigger setting. The trigger's own skip covers API uploads that send the same bytes again.

A file that fails to read does not hold the batch: the run starts with the rest and names the failed file.

The trigger gives `files` (id, path, name, new or changed), `count`, the sync's commit and branch, and the fields it gives today when the run is for one file. The GitHub push trigger gives the push's changed files in the same shape, matched to project files by path.

### 2. The What line

AI translate, Assign task, Create translation job, Run QA and Check progress replace their two text fields (source file id, comma-separated languages) with one line at the top of the step's settings:

> Translate **the files from this sync** into **all languages**, **every string**

Each bold part is a button. It opens a short list, one choice already made, most choices needing nothing more.

**Files**

- The files from the trigger (default on the first step)
- The same as an earlier step (default on later steps)
- Files matching a pattern (the existing pattern field with "Try a path")
- Chosen files (the existing file picker)
- All files in the project
- A value from an earlier step

**Languages**

- All of the project's languages (default)
- Only these
- All except these
- A language group
- A value from an earlier step

**Strings**

- Every string (default)
- Untranslated
- Not approved
- Changed in this sync
- With tags (all of)
- With key names

The three parts are joined by "and": these files, in these languages, these strings. That is the combination asked for, and it needs no condition builder. **Add a filter** under the line adds one more narrowing of the same kind (a second pattern, a tag as well as a state) for the cases the one line does not reach.

Under the line, a count against the real project: **Now: 20 files · 3 languages · 212 strings · 2,840 words**, with **Show them**. The step's card on the canvas shows the same sentence, shortened: *20 files → 3 languages · untranslated*. Nothing runs a number of times, or on a scope, that the manager cannot see.

**Why this and not a step.** A separate "choose" step makes the manager build a thing, name it and wire it before anything happens, and the scope is then one click away from the step that uses it. On the step itself, the default sentence is already right for the common case, a change is one click, and "the same as an earlier step" keeps a chain of steps on one scope without anyone copying it.

**Language groups** are named sets kept for the workspace ("Tier 1", "CJK"), made in workspace settings and offered wherever languages are chosen.

#### Assign task: how the work is divided

**Assign task** gains **One task for**:

- **Each language** (default)
- **Each file**
- **Each file and language** (today's result, without a loop)
- **Everything**

and **Choose who by rules**, which applies Pick assignee's rule table to each task as it is made. This is what removes the loop from the templates: the loop was there only to pick a person per language. The step gives `tasks` (language, files, assignee, due date, link) and `count`.

#### What the engine can already do, and what it cannot

Checked in the code, since the first version of this record left it open.

- **AI translation across files: exists.** A job on chosen strings (`createKeyJob`, kind `translation`) takes up to 100 files, 5,000 strings or 10 tags on one branch, with `needing: "translation"` for untranslated and `overwriteUnapproved` for the rest. The AI translate step only has to call it when there is more than one file or a string choice.
- **Proofread task across files: exists.** The same job with kind `proofread`, with an owner, a due date and **Comes after**. Its strings are stored per job (`translation_job_keys`) and the editor already opens them.
- **Post-edit and translate tasks across files: did not exist (they do now, see "Limits of what was built").** `createWorkflowTaskJob` takes one file, and a job on chosen strings is always a proofread task (`keyJobInputPayload` strips any other step). Until that changes, **Each language** on a post-edit or translate step makes one task per file and language and shows them as one group in the step's output and in the message. Making it truly one task means letting a job on chosen strings carry the step name.
- **Claim, auto-assign and vendors.** Tasks on chosen strings take one owner only: no audience, no round-robin, and a vendor cannot own one (`refuseVendorOwnerUnlessFileTask`). **Choose who by rules** across files therefore needs the audience added to these tasks, and the vendor rule decided.
- **String choices.** State (untranslated, not approved) and tags (all of) exist. Key names match exactly, not by pattern. **Changed in this sync** does not exist: ingest knows which keys it added or changed for a version but does not keep the list. It is the most valuable choice and the one that needs new storage.
- **Not built at first:** source text contains, key-name patterns, tags "any of" and "none of", and splitting by word count. None has support underneath and none was asked for.

#### Routing and loops

There is no step that divides by language. Languages can be **a group** or **all except a group**, so "Tier 1 to post-editors, the rest to AI" is two work steps, one after the other, each with its own Languages. An earlier draft added a **Divide by language** branch; it was dropped because it put a branch in every tiered workflow for something two steps already say.

For each accepts the trigger's `files` directly. Nesting stays unsupported.

### 3. Messages gathered where they are sent

**Send Slack message** and **Send email** gain **Send**:

- **Each time this step runs** (today)
- **One message for runs close together**: messages from this step within a chosen time (5 minutes by default) become one
- **A summary every hour**, **every day at** a chosen time

This works whether or not the trigger batches, so it fixes workflows that keep "for each file". Gathered sends are held in their own table (`visual_workflow_pending_messages`) and sent by a sweep on the cron that already runs every minute. The existing outbox holds run starts, not messages, so it could not be used. A message is marked sent only after Slack or the mail service accepts it: the sweep takes a five-minute hold on the rows it sends, and a sweep that dies leaves them for the next one. A message may therefore arrive twice after a crash, never not at all. A gathered Slack message that is too long is shortened to one line for each message and, past that, continued in further messages; nothing is cut.

The message editor gains a **list block**: pick a list from an earlier step (files, tasks), write one line for an item, and set how many to show before "and 14 more". A list printed straight into a message or email subject reads "fr-FR, de-DE"; everywhere else (values, conditions, requests) it keeps its JSON form, as published workflows expect. The default message of the upload templates becomes:

> **20 files are being translated with AI into French, German and Japanese**
> 3 post-edit tasks open when it is done: Camille (fr), Jonas (de), Yuki (ja). Due Tuesday.
> hyperlocalise-selected-for-slator…, hyperlocalisation-why-global-growth…, ai-translation-is-not-enough… and 17 more

Two more changes to the Slack step: a **channel picker** in place of the typed channel id, and **Reply in the thread of an earlier message from this run**.

### Testing with what really happened

The test panel gains **Try with a past sync**: pick one of the project's recent sync runs or uploads (found by `workflow_run_id`), and the run uses its files, with every step that writes or sends mocked unless switched to real. The result reads as a plan:

> Would make 3 tasks (fr → Camille, de → Jonas, ja → Yuki) · Would send 1 Slack message to #localisation · Would translate 418 strings

### Templates

The five upload templates are rebuilt. "MTPE: AI translation, then post-edit" goes from six steps with a loop to four:

**Source upload** (each sync) → **AI translate** → **Assign task** (each language, who by rules, comes after the AI job) → **Send Slack message**

Workflows already made from the old templates are not changed. The editor offers **Send one message per sync** on a Slack step that sent more than five messages inside five minutes in its last runs.

## Architecture

Mock: https://claude.ai/artifact/LhiWaZJL1HT3212GEjhhd1 (editor, trigger, Slack step, architecture, templates).

Flexibility comes from every work step sharing one scope shape, not from more node types. Four parts.

### The scope, stored on the step

`config.scope` on `action.machine_translate`, `action.create_task`, `action.run_qa` and `action.check_progress`, in `schema/types.ts` and `schema/definition-schema.ts`:

```ts
type VisualWorkScope = {
    files:
        | { mode: "trigger" }
        | { mode: "step"; nodeId: string }
        | { mode: "patterns"; syntax: "glob" | "regex"; patterns: string[] }
        | { mode: "picked"; sourceFileIds: string[] }
        | { mode: "project" }
        | { mode: "value"; template: string };
    languages:
        | { mode: "project" }
        | { mode: "only"; locales: string[] }
        | { mode: "except"; locales: string[] }
        | { mode: "group"; groupId: string }
        | { mode: "except_group"; groupId: string }
        | { mode: "value"; template: string };
    /** Joined by "and". */
    strings: {
        state: "all" | "untranslated" | "unapproved";
        changedInBatch?: boolean;
        tags?: string[];
        keys?: string[];
    };
};
```

A config without `scope` is read as `{ files: picked [sourceFileId], languages: only [targetLocales] or project, strings: all }`, so no stored workflow changes.

### The resolver

One function, `resolveWorkScope(scope, run)`, in `runtime/`, used by the editor's count (a new read route), the test run and the real run:

```ts
type ResolvedWork = {
    projectId: string;
    branch: string;
    files: { id: string; path: string; isNew: boolean }[];
    languages: string[];
    strings: { needing?: "translation" | "approval"; tags?: string[]; keys?: string[]; versionIds?: string[] };
    counts: { files: number; languages: number; strings: number; words: number };
};
```

It only reads. `step(nodeId)` returns that step's stored `work` output, so later steps see exactly what the earlier one acted on, not a second evaluation of its rules.

### The planner

Each work step turns resolved work into units, and units into jobs:

```ts
type WorkSplit = "language" | "file" | "fileAndLanguage" | "all";
type WorkUnit = { key: string; files: string[]; languages: string[]; strings: ResolvedWork["strings"] };
```

- A unit of one whole file becomes a file job (`enqueueFileTranslationJob`, `createWorkflowTaskJob`), as today.
- A unit of several files, or of narrowed strings, becomes a job on chosen strings (`createKeyJob`).
- A unit above 100 files or 5,000 strings becomes several jobs reported as one unit.
- The idempotency key is the step's key plus the unit's key, so a retry makes nothing twice.

Every work step gives `{ work, jobs | tasks, count }`.

### The trigger payload

```ts
type VisualTriggerBatch = {
    batch: { id: string; source: "sync" | "upload" | "api" | "push"; commit?: string; branch: string };
    files: { id: string; path: string; name: string; isNew: boolean }[];
    count: number;
    failedFiles: { path: string; reason: string }[];
};
```

Every trigger that knows files gives this shape, so any work step follows any trigger. A per-file run is a batch of one and keeps today's fields.

### The node set

| Group | Nodes | Carries |
| --- | --- | --- |
| Start | Source upload, Repository push, Schedule, Job changed, Manual, Webhook | `files[]` in one shape |
| Work | AI translate, Assign task, Run QA, Check progress, Export translations | `scope`; Assign task also `split` and who |
| Route | If, Wait for jobs, Approval, For each | Unchanged |
| Tell | Send Slack message, Send email, Call a URL | `send: each | gather | hourly | daily`, thread, list blocks |

### Templates as recipes

A template is a graph plus the scope parts it leaves open (`VisualWorkflowTemplate.asks`: project, patterns, languages, strings, who, channel). Setting one up is a form of those questions with the count and a "with your last sync this would have" line; **Create and turn on** never opens the canvas. The set:

1. AI translate every sync
2. MTPE: AI translation, then post-edit
3. Tiered: people for Tier 1, AI for the rest
4. TEP: translate, edit, proofread
5. Only what changed
6. Morning review round-up
7. Release gate on a branch
8. Legal strings to counsel

## How it was built

In one change, not in parts. The pieces and where they live:

- **Schema.** `scope`, `split`, rules, `startRun`, `skipUnchanged` and `send` in `schema/types.ts` and `schema/definition-schema.ts`; tables for held messages, Slack threads and language groups; `automation_batch_dispatched_at`, `automation_batch_claim_id` and `automation_batch_claimed_at` on file versions and `source_changed_version_id` on keys.
- **The batch.** `dispatch/source-batch.ts` starts one run for the versions of a sync or upload when they have all been read. The read versions are claimed in a short transaction (a claim id and a five-minute lease), the runs are started outside it, each keyed on workflow, batch and claim, and only then are the claim's versions marked. A crash or a failed start leaves the claim until its lease runs out; the next caller takes the same claim again, so a run that started is not started twice, and files that joined meanwhile go into a new claim. The lease is also the backoff that keeps a failing batch from holding the sweep. A workflow keeps per-file runs until its trigger says otherwise.
- **The scope.** `runtime/work-scope.ts` resolves a scope to files, languages and strings; the work steps and the preview route use the same resolver, so the count in the editor is the count the step acts on.
- **Messages.** `pending-messages.ts` and `runtime/notify-actions.ts`; list blocks in `runtime/expressions.ts`.

## Limits of what was built

- **One task across files** is made for every step (translate, post-edit, proofread) and every way of choosing who: a named person, rules, people who claim it, or a team it is given to automatically. Such a task names no file, so whoever does it works through the project: of the people it is for, only those who can work in the project may take it (the rule a translate task already had, in `task-audience.ts` and `internal/taskaudience`). A vendor works only through tasks on one file, so a task owned by a vendor, or for people and teams with a vendor among them, is opened as one task for each file and shown as one task for each language.
- **A step that follows another** gives each of its tasks the earlier task for the same file and language to wait for. A task waits for one task, so a task that covers several earlier ones waits for the last of them.
- **A job on chosen strings** takes 100 files and 5,000 strings. A larger sync is divided into several jobs by the step and reported as one.
- **Run QA** scans one file alone; several files scan the project in the step's languages, and the Strings part is ignored.
- **AI translate on several files** always uses translation memory.
- **Choose who by rules** works on a step with a What line. A step on one file keeps one assignee.
- **A gathered message** may arrive twice after a crash, never not at all.

## What is not built

- **An expression language.** Chips, counts and the list block cover the messages asked for. Functions in templates would be a second way to do the same thing that only some users could read.
- **Nested loops.** **One task for** and the What line cover the cases known. Nesting brings the question of which loop a value belongs to, which is where Blackbird and n8n users get lost.
- **A condition builder with and/or trees.** Files, languages and strings are joined by "and"; a second scope is a second branch.
- **A separate step for choosing work.** The first version of this record had one. The choice sits on the step that uses it.
- **Waiting for uploads to go quiet.** A batch is a sync run or a caller's id, both stored already. Gathering is set where messages leave.
- **Changing existing workflows.** They keep per-file runs until their owner changes the trigger.
