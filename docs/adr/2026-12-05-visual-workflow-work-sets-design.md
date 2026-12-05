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

1. **A run is one file.** The Source upload trigger fires once per uploaded file version (`dispatchSourceUploadAutomations`, called from the per-file ingest step). The run key is workflow, version and file. A sync that brings N files starts N runs that know nothing of each other. An import has no identity of its own: nothing in the ingest event says which files arrived together.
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

Three ideas, each usable without the others:

1. A run is about a **work set**: some files, some languages and some strings.
2. Steps take the work set whole and say how they **divide** it.
3. Messages are **gathered** where they are sent.

### 1. The work set

A work set is files × languages × a rule for strings. It is one value, passed between steps as one chip, and it always shows its size: **12 files · 3 languages · 418 strings · 5,210 words**.

The trigger gives the first one. For Source upload it is the files that arrived, the project's languages, and every string. Later steps narrow it, divide it, or use it.

#### One run for everything that arrived together

The Source upload trigger gains **Start a run**:

- **For everything that arrived together** (new default)
- **For each file** (today's behaviour; existing workflows keep it)

"Together" means one sync, one push, or one upload of several files. Imports get an id for this, given where the files enter (content sync, upload, API). Where no boundary is known, files for the same project and branch that arrive within two minutes of each other form one batch, closed after ten minutes at most. The run starts when the last file of the batch has been read, so string counts are right.

The trigger also gains **Skip files whose content did not change**, on by default. It ends the re-run on every commit described above.

The GitHub push trigger gives the changed files of the push as its work set, read from the commits, matched to the project's files by path.

A batch of more than 100 files is one run. The limit of 100 stays on For each; steps that take a work set are not loops and have their own limits (below).

#### Narrowing: the Choose work step

One new step, **Choose work**, takes a work set (or starts from a project when there is no trigger file, as on a schedule) and narrows it on three tabs.

**Files**

- From the trigger, or all files in the project, or a folder
- Path patterns, with the existing pattern field and "Try a path"
- File type
- New files only, or new and changed

**Languages**

- All of the project's languages
- Only these, or all except these
- A language group

**Strings**

- State: all, untranslated, not approved, or changed in this batch (new and edited source strings of the files that arrived)
- Tags: has any of, has all of, has none of
- Key name: contains, starts with, matches pattern
- Source text: contains
- Not already in an open task (on by default; the rule is the one **List work to review** uses)

Within a tab, every line must hold. A line that lists several values holds when any of them matches, unless it says "all of". There is one level of "or": **Add another way to match** beside the first group. This is the most that fits a form; anything beyond is two Choose work steps on two branches.

Under the tabs, a live count against the real project: **Would match now: 7 files · 3 languages · 212 strings · 2,840 words**, with **Show them** opening the list. This is the single most useful thing in the design. A manager checks a filter by seeing what it catches.

The step gives the narrowed work set, its counts, and three lists for the rare loop: `files`, `languages` and `pairs` (each file with each language).

**Language groups** are named sets of languages kept for the workspace ("Tier 1", "CJK", "Nordics"), made in workspace settings and offered wherever languages are chosen. A manager thinks in these, and they stop the same six codes being typed in ten steps.

**Changed in this batch** is the option that most needs the batch: twenty posts were synced, three sentences changed, and only those three go to a post-editor.

### 2. Steps take the work set and say how to divide it

AI translate, Assign task, Create translation job, Run QA and Check progress replace the two text fields (source file id, languages) with one field, **Work**, holding a work set chip. The old fields stay readable in existing workflows and are shown as a work set of one file.

**Assign task** gains **Make one task for**:

- **Each language** (default). Twenty posts into three languages is three tasks.
- **Each file**
- **Each file and language** (today's result, now without a loop)
- **Everything**
- **Each language, in parts of about N words**, for work too large for one person

**Pick assignee** moves inside Assign task as an option, **Choose who by rules**, applied to each task as it is made. The separate step stays for other uses. This is what removes the loop from every template: a loop existed only to pick a person per language.

**AI translate** takes the whole set and makes one job, on chosen strings across files when the set is narrower than whole files.

Each step states how many times it acts, on the card and in its settings, from the last test or run: **Makes 3 tasks**, **Translates 418 strings into 3 languages**. A For each card says **Runs 3 times**. Nothing runs a number of times the manager cannot see.

A step that makes several things gives a list (`tasks`, with language, assignee, word count, due date and link) and a count, so a message can show them.

**Routing by language or size.** Switch gains a mode for work sets, **Divide the work**: each branch takes part of the set by language group, by path pattern, or by words (under or over a number), and a last branch takes the rest. "Tier 1 to post-editors, the rest AI with a quality check" is one Switch and two branches, with no loop.

**Loops, for what is left.** For each accepts `pairs`, which covers "each file, then each language" without nesting. Nesting stays unsupported.

### 3. Messages gathered where they are sent

**Send Slack message** and **Send email** gain **Send**:

- **Each time this step runs** (today)
- **One message for runs close together**: messages from this step within a chosen time (5 minutes by default) become one
- **A summary every hour**, **every day at** a chosen time

This works whether or not the trigger batches, so it fixes workflows that keep "for each file" for a good reason (a file-level approval, a per-file webhook). Gathered sends are held in the outbox that exists and sent by its sweep.

The message editor gains a **list block**: pick a list from an earlier step (files, tasks), write one line for an item, and set how many to show before "and 14 more". With the block and the counts, the default message of the upload templates becomes:

> **20 files are being translated with AI into French, German and Japanese** (blog, 5,210 words)
> 3 post-edit tasks open when it is done: Camille (fr), Jonas (de), Yuki (ja). Due Tuesday.
> hyperlocalise-selected-for-slator…, hyperlocalisation-why-global-growth…, ai-translation-is-not-enough… and 17 more

Two more changes to the Slack step:

- **A channel picker** in place of the typed channel id.
- **Reply in the thread of an earlier message from this run.** "Translation started" and "Ready to review" then sit in one thread, and a failure is a reply where the manager is already looking.

### Testing with what really happened

The test panel gains **Try with a past sync**: pick one of the project's recent imports, and the run uses its files as the trigger's work set, with every step that writes or sends mocked unless switched to real. The result reads as a plan before it reads as a log:

> Would make 3 tasks (fr → Camille, de → Jonas, ja → Yuki) · Would send 1 Slack message to #localisation · Would translate 418 strings

With Choose work's live count, this is how a manager trusts a workflow before turning it on. No other tool reviewed has a dry run against real past events; n8n's pinned data and Orchestrator's test run come nearest.

### Templates

The five upload templates are rebuilt on the batch trigger, Choose work, divided Assign task and one gathered message. "MTPE: AI translation, then post-edit" goes from six steps with a loop to four:

**Source upload** (everything together) → **AI translate** → **Assign task** (each language, who by rules, comes after the AI job) → **Send Slack message**

Workflows already made from the old templates are not changed. The editor offers **Send one message per sync** on a Slack step that sent more than five messages inside five minutes in its last runs; accepting sets the gathering option and nothing else.

## Order of work

Each part ships alone and is useful alone.

1. **Stop the noise.** Gathering on Send Slack message and Send email, the channel picker, skip unchanged files, the offer on noisy steps. No change to how runs start. This alone would have turned the screenshot into one message.
2. **The batch.** Import ids, "everything that arrived together", the trigger's file list, the list block in messages, the rebuilt templates.
3. **The work set.** The Work field, Choose work with Files and Languages tabs and the live count, Assign task's "Make one task for" and "Choose who by rules", language groups, counts on cards.
4. **Strings.** The Strings tab, AI translate and tasks on chosen strings across files, "changed in this batch".
5. **Routing and proof.** Divide the work on Switch, `pairs` on For each, try with a past sync, replies in thread.

## To settle before building

- **Tasks across files.** Jobs on chosen strings span files today. Whether a post-edit or proofread task can cover several files, and how the editor opens it, decides how much of part 3 is new. If it cannot, "each language" first ships as one task per language holding a list of files.
- **Where an import gets its id.** Content sync, the upload dialog and the API each start ingest separately. The two-minute rule is the fallback, not the plan, for the first two.
- **A batch that is partly read.** If one file of twenty fails to read, the run should start with nineteen and name the one that failed in its work set, not wait.
- **Size limits for a work set.** A proposed start: 2,000 files and the existing limit on strings per job, with the task step dividing by words above it.
- **Counting words for the live count** must be quick enough to answer as the manager edits a filter; it may need stored per-file counts.

## What is not built

- **An expression language.** Chips, counts and the list block cover the messages asked for. Functions in templates would be a second way to do the same thing that only some users could read.
- **Nested loops.** Dividing a work set and looping over pairs cover the cases known. Nesting brings the question of which loop a value belongs to, which is where Blackbird and n8n users get lost.
- **Arbitrary and/or trees in filters.** One level of "another way to match" only.
- **Waiting for edits or uploads to go quiet as a step.** The batch boundary is found where files enter, and gathering is set where messages leave. A general "wait until quiet" step in the middle of a workflow has no clear owner for what it holds.
- **Changing existing workflows.** They keep per-file runs until their owner changes the trigger.
