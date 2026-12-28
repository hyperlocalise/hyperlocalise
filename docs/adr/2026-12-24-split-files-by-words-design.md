# Split files between people by words

## Status

Accepted.

## Context

Several people could share a job only by whole files. One large file went to one person, and the others got nothing. Other translation tools cut a file between linguists.

## Decision

- The New job dialog offers **Split by words** when two or more people are picked. It is a choice, not the default: whole files stay simpler for files of normal size.
- `POST /v1/orgs/{slug}/projects/{projectId}/jobs` takes `splitByWords` with two or more `assigneeUserIds`. It makes every task in one transaction, so a refusal leaves none behind.
- A part is a task on chosen strings, not a new kind of job. The editor, progress, word counts, overlap checks and **Mark done** already work for it. The part number is only in the title.
- Strings are read in the order of the editor and cut once for each person, so everyone gets a run of neighbouring strings with its context. Each cut is put where the part is closest to its share of the words that are left. This is even except where a single string is larger than a share.
- With a review step, one proofread task follows each part, on the same strings. The first finished part can be reviewed at once. Whoever translated a part can never own its review.
- Strings in open tasks are left out before the cut when only work left to do is asked for, or the parts would be uneven. The server finds them by writing one trial task and undoing it, so the rule has one home.
- Asked for every string, a file without strings is refused by name. It is usually still being imported, and would otherwise be missing from every task without a word.

## Consequences

- The limits of tasks on chosen strings apply: 5,000 strings for each part, no vendors, and only people who can work in the project.
- Repeated text can go to different people. Grouping it would break up the run of neighbouring strings.
- A string added later is in no part. A job for untranslated strings takes it, as before.
- The public API, the MCP tools and Iris do not offer the split yet.
