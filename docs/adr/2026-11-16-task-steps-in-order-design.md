# A file's human steps in order: post-edit, then proofread

**Status:** Accepted

Ships as two pull requests. This record is written before the first and is updated as each lands:

1. **A post-edit task can be finished.** **Mark done** works on post-edit tasks, and the **Job changed** trigger can tell a post-edit task from a proofread one.
2. **A task can wait for another.** Each step's task is made at the start, and a later one opens when the one before it is finished.

## Context

A customer moving from Phrase TMS asked for a workflow that machine translates a file, has it post-edited or revised by a named person with a deadline for each step, and is driven by their own scripts through the API. Phrase TMS, Smartling, memoQ, Smartcat, Lokalise, Crowdin, Transifex and XTM all offer this in some form; they were compared part by part, and each part was fitted to what the platform already has rather than copied from one of them.

What exists today:

- A **task** is one file, its languages and one step (translate, post-edit or proofread), with an owner and a due date. A visual workflow's **Assign task** step makes one.
- **Machine translate** fills a file, and a task labelled post-edit already has its own rates in Reports.
- **Mark done** finishes a proofread task. Nothing finishes a post-edit task: it stays open for good, although the API guide says such tasks finish on their own.
- The **Job changed** trigger starts a workflow when a job changes, but it cannot tell a post-edit task from a proofread one, because both are stored as the same kind of job.
- Through the public API, a script can make a task for a person only on a chosen set of strings. A job on a file is always work for the AI.
- Nothing joins one task to the next. A reviser's task either exists from the start, open beside the post-editor's, or has to be made by something that notices the post-editing has finished.

## What is built now, and what is not

Built: the two parts above, for people who are workspace members.

Not built here:

- **Outside vendors.** Who a task can be given to stays exactly as it is today: a member of the workspace (and, where the public API already asks for it, one who can open the project). Whether an agency or a freelancer is a new role, a team, or a linked workspace is a later and separate decision. Nothing here depends on it, and whichever way it goes adds to who can own a task without changing how tasks wait for one another. It was settled as a team: [Vendor teams](2026-11-20-vendor-teams-design.md).
- Accepting or declining a task, sending work back a step, a due date counted from when a task opens, and a project setting that chooses the steps.

## Decision

**A step is a task, and which steps run is simply which tasks are made.** No post-edit task means no post-editing. There is no new setting for it.

### Part 1: a post-edit task can be finished

- **Mark done** finishes a post-edit task as it does a proofread task, in the app and through the API's complete call, with the same rule for who may do it. A fixed fee set on the task is charged once, as for a proofread task. Translate tasks for people are left as they are.
- The **Job changed** trigger's **Job kinds** get a **Post-edit** choice. A post-edit task matches it and no longer matches **Proofread**, which keeps every other proofread job: tasks made in the app or of chosen strings, AI proofread jobs and tasks mirrored from a provider. A workflow already set to Proofread therefore does not start on a finished post-edit task, with no change to it. Only the trigger knows this kind: the job's stored kind, webhooks and the API still say proofread.
- The trigger passes on more about the job, so later steps need not look it up: its step as a task for people, its file, its languages, its owner and its due date. They are read from the job when the run starts, so they are the job's values then, not when it changed. The owner is passed as an id, as everything else the trigger passes is an id or a status, and a value the job does not have is left out.
- The two ship together. Once a post-edit task can be finished, a workflow that acts on finished proofread tasks would otherwise also start on a finished post-edit task.

### Part 2: a task can wait for another

- **A task can name the task it comes after.** It is made straight away, with its owner and due date, but it is **waiting**: it is in the job list and in its owner's jobs, it cannot be marked done, and its page says which task it waits for. A manager can change its owner or due date, or cancel it, at any time.
- **It opens when the earlier task is marked done or cancelled.** Once a minute, every waiting task whose earlier job has ended that way is opened, so a missed run is made up by the next and it does not matter which service finished the earlier job. A cancelled step is treated as a skipped one, so a chain does not stop silently. Opening is a job change like any other: webhooks send it, and a **Job changed** workflow can act on it. A failed job (only AI jobs fail) leaves the later task waiting until it is retried or cancelled.
- **Only post-edit and proofread tasks can wait.** A waiting task is stored with the status the platform already has for work that has not started (`queued`), plus one new link to the earlier job. For these two kinds of task nothing in the platform starts AI work from that status; for a translate task **Retry** would, so a translate task cannot wait.
- **What it comes after is fixed when the task is made**, and must be a job in the same project: usually the task before it on the same file, or the machine translation job, so post-editing opens when the translation finishes. To change it, cancel the task and make another.
- **Reports.** A waiting task counts as open work from the start, so its cost shows in what is still to come. Work saved in the editor goes to the task that was open at the time: a task that comes after another takes saves only from the moment the earlier one ended.
- **Public API.** Creating a file job takes `fileInput.step` (`post_edit` or `proofread`) to make a task for a person instead of AI work, and `fileInput.after` (a job id) to make it wait. Both job-creation routes take them, since the two hosts share one request shape and one set of idempotency keys. With the existing owner, due date, bulk update, complete call and webhooks, a script can set up and follow a whole file without a visual workflow. Reading a job returns its step and what it comes after, so a script that hears a task changed can tell a post-edit task from a proofread one.
- **Visual workflows.** **Assign task** takes an optional **Comes after** job id, usually an earlier Assign task step's output, so one run can machine translate, pick people, and make the post-edit and proofread tasks together.
- **The task's page** has a **Comes after** row linking to the earlier task, with a note while the task waits, and offers no **Open Editor** until the task opens. The editor itself is not locked.
- **Where the rules live.** Waiting and opening are in the web app (`waiting-task.ts`), run with the job changes that are already processed once a minute. The public API host creates waiting tasks by a copy of the same rules. On the files and jobs host a `step` or `after` outside `fileInput` is refused rather than ignored, since ignoring it would send the file to the AI.

## Alternatives considered

- **A finished task starts a workflow that makes the next task.** This needs no link between tasks. Not chosen: the later step cannot be seen, assigned or given a deadline ahead of time; its cost is missing from Reports until it exists; a paused or failed workflow leaves a file between steps with nothing to show for it; and a script using only the API cannot do it.
- **Steps as rows of one job**, as in Phrase TMS and memoQ. Closest to what the customer uses today, but a job here has one status, one owner and one due date, and everything from the job list to Reports reads it that way.
- **A separate Task step setting on the trigger** (built first, then replaced, 2026-11-17). It could also leave out AI jobs and mirrored tasks, but it was a second group for what people see as one choice, and every workflow already set to Proofread would have started on finished post-edit tasks until someone set it.
- **Keep the later task open and only refuse Mark done until the earlier one is finished.** No status change, but the two tasks look the same in every list, nothing announces that the later one can start, and Reports would give the post-editor's work to the reviser.
- **A new "waiting" status.** Clearer to read, but every list, filter, count and API client that knows the six statuses would have to learn a seventh.
- **Let translate tasks be finished and wait too.** Not asked for, and the waiting state is not safe for them without changing **Retry**. *Superseded in part on 2026-12-05:* translate tasks can now be finished (see Update below). They still cannot wait.

## Risks

- **Jobs, the public API and Reports are in use by customers.** Part 1 changes which tasks can be finished and what a workflow hears. A workflow with no job kind chosen starts on finished post-edit tasks as on any other job; one set to Proofread does not. A workflow set to Proofread that reacts to other changes, such as a task being created, no longer starts for post-edit tasks unless Post-edit is ticked too.
- **Open jobs limit.** When this was written, tasks on files counted towards a workspace's limit of 50 open jobs, so making every step's task at the start doubled how fast a workspace reached it. Since 2026-11-19 tasks for people, waiting ones included, do not count towards that limit; the limit of 120 jobs created an hour still applies to them.
- **Opening is not instant.** Waiting tasks are opened about once a minute, so one opens up to a minute after the earlier job is finished.
- **A task after an AI job.** A file translation that finishes only some languages counts as finished, so a task after it opens while the rest are still being translated; a job that never finishes, such as an AI review left waiting, keeps the task waiting until it is cancelled.
- **No notice of its own.** The owner of a task that opens is not sent a message by the platform; assigning a task sends none today either. They see it in their jobs, and a webhook or a workflow can tell them.
- **A status label.** A waiting task shows as Queued in lists, the word used for AI work that has not started. Its page says what it waits for.
- **Reports for tasks made on the public API host.** That host records a task without starting its Reports analysis, as it does for tasks made of chosen strings today, so such a task has no word counts or estimate until work is saved. A task made on the files and jobs host, or by a visual workflow, is analysed when it is made.

## What was checked

- Every place that starts AI work on a job takes only jobs of the translation kind (the AI run's claim, **Retry**, and handing an existing job to the AI), and no scheduled job looks for queued jobs. A test holds a queued task for a person against those paths.
- A test showed that today a waiting proofread task would take the post-editor's saves in Reports, which is why a later task takes saves only from when the earlier one ended.
- A test showed that marking a post-edit task done charges its fixed fee once, also when it is marked done twice.

## Update 2026-12-05: translate tasks finish, opened tasks notify

The TEP template (translate, then edit, then proofread) made the edit task wait for a translate task for a person, which nothing could finish. The edit and proofread tasks therefore never opened unless someone cancelled the translate task. Crowdin's pending proofreading task and Phrase TMS's workflow steps both open the next step when the translation step is completed, and both tell the next person.

- **Mark done finishes a translate task for a person**, in the app and through the API's complete call, with the same rules for who may do it, the same QA must-fix and open-query checks, and the same Reports handling. It matches a translation job only while it waits for review with `workflowTaskStep = translate` in its metadata, the rule `personTaskWhere` already uses: no AI translation job is ever in that status. A translate task still cannot wait, so **Retry** is unaffected.
- **An opened task tells its owner.** When a waiting task opens, its owner gets a `job_opened` notification ("Task open") in the Inbox, by email and in a vendor's task menu, instead of "ready for your review". Job notifications ([#3567](https://github.com/hyperlocalise/hyperlocalise/pull/3567)) came after this record; the "No notice of its own" consequence above no longer holds.
- **Pick assignee can leave people out** (`excludeAssigneeIds`), and TEP's proofread pick leaves out the editor.
- **The activity log follows the chain.** A new `job_opened` event (actor: system, with `afterJobId`) records each task `openWaitingTasks` opens. `job_created`, `job_completed`, `job_cancelled` and `job_opened` carry `taskStep` (`translate`, `edit` or `proofread`) for tasks for people, since `kind` cannot tell post-edit from proofread or a translate task from AI work. The Go public API sets the same field and, like the web app, lets its complete call finish a translate task.

