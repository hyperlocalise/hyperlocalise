# Reports: counting only changed strings

**Status:** Accepted

## Context

Every 15 minutes `/api/cron/reporting-capture` refreshes the [daily summary](./2026-10-23-reports-rework-design.md). A write marked its project and UTC day, and the refresh read every string of the marked days again, then every current string of the project. The cost followed the size of the project and of its busiest day, not the work that changed: with 1.26 million recorded strings in a project and 600,000 of them on one day, one saved string took 24.6 s and touched 26.5 GB of database pages.

## Decision

- Writers mark strings. `reporting_summary_strings` holds the organization, project and string (`segment_id`). Rows are only added by writers and only removed by the refresh, so a writer never waits for another writer or for a refresh. A string can be in it more than once.
- `reporting_counted_analyses` holds how each analysis was last counted: arrived, done, abandoned, the one the project counts, and when and by whom it was finished. Added up, a project's rows in it are its summary rows.
- A refresh applies differences. For each project with marks, in one transaction under the project's advisory lock, `refreshStrings` removes the marks of up to 5,000 strings, works out how each analysis of those strings counts now, takes away how it was counted before and adds the new counts to the summary rows. Every rule of the summary looks at one string of one project, so reading all analyses of the marked strings, in any task and language, is enough. The four summary tables and everything that reads them are unchanged.
- Projects take turns, one batch each, so a project with a lot waiting does not hold up the others. After a statement times out, the project takes half as many strings the next time and goes behind the others.
- A project waits for its running jobs. A running translation or review job marks the same strings again with every language it finishes, so a project with 1,000 marks or more is left for a later run while one runs, until its oldest mark is 60 minutes old. Reports says that recent work is still being counted meanwhile. A rebuild does not wait.
- A rebuild uses the same path. It marks every string of the project and sets `reporting_summary_projects.rebuilding`. Until the last string is counted, only `reporting_counted_analyses` is written and Reports keeps showing the last numbers; the new rows are then added up in `reporting_summary_rebuilt_rows`, 200,000 analyses in each transaction, and a last transaction puts them in the place of the summary rows. `reporting_summary_projects.rebuilt_until` keeps how far that is, so a run that is cut off, by its time limit or otherwise, loses one step and not the whole of it. A string that changes meanwhile adds its difference to the new rows when its analysis was already added up. A new `SUMMARY_VERSION` rebuilds every workspace this way.
- Nothing rebuilds a project on a schedule. Projects that changed were first rebuilt every seven days, to repair a number that something other than Reports' own writes made wrong. The only such change found in normal use was a task's status, which the next point covers, and the rebuild counted every string of the largest project each week. After a manual change to the data, or a fix to how strings are counted, run `vp run reporting:summary rebuild` or raise `SUMMARY_VERSION`.
- Tasks whose rows do not match their status are found, not only marked. Tasks are deleted, and change status, in many places, and a mark written after a status change can be lost. So each run compares `reporting_daily_by_task` with the tasks, and marks the strings of a task that ended or was deleted with unfinished strings not counted as abandoned, or that is open with some that are. Strings already marked are not marked again.
- Days marked by an older version still count. The web app, go-svc, public-api and the Lambdas are deployed on their own, so each run first turns days in `reporting_summary_queue` into marks for the strings that arrived or were finished on them. The table can be dropped once no older version runs.

## Consequences

- On the same invented data (local PostgreSQL 16, single runs): one changed string takes 0.10 s instead of 24.6 s, 2,000 changed strings 1.8 s instead of 24.8 s, and a new task of 10,000 strings 8.3 s. The rows were identical to a full recount by the previous version.
- `reporting_counted_analyses` takes about 115 bytes for each analysis (209 MB for 1.83 million).
- The first refresh after this is deployed rebuilds every workspace. It took 2 to 3.5 minutes for 1.83 million analyses, so a large workspace can need several runs. Reports says that recent work is still being counted meanwhile.
- `pendingDays` in the settings and public API answers keeps its name and is zero when nothing waits, but counts waiting strings, not days.
- New rules for the summary must depend only on the analyses of one string in one project. One that compares strings with each other cannot be kept this way.
- `work_mem` stays at 32 MB for a refresh. On 1.45 million analyses of 5,000 strings, with 4.9 million recorded, 256 MB was no faster (local PostgreSQL 16): comparing text while sorting takes the time, not writing the sorts to disk.
