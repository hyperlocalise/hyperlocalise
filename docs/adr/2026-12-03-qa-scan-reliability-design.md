# QA scan reliability

**Status:** Accepted

A project QA scan must end with a published result whenever any of its translations could be checked. Timeouts and retries alone did not give that.

## Context

A production scan's finalize step ran for 17+ minutes and pinned database CPU. The fix for that (indexes, per-finding carry lookups, a 2-minute statement timeout) turned slow finalizes into failed ones. Review of the workflow found that a scan could also end with no result when:

- any step failed three times: the workflow's catch-all failed the whole run, including for the optional MQM score, reviewer carry-over or a database blip;
- finalize crashed after marking the run succeeded: the retry saw the run was no longer running and skipped closing older findings and stamping `qaScanLastRunAt`;
- the workflow died or was cancelled: stale runs were reclaimed only by the daily 05:00 cron or a new claim, and the page disables Run while a scan runs, so a project stayed stuck for up to a day;
- a page held too many segments (250 keys × every language) or one segment crashed the sandbox CLI: the same input failed every retry;
- a stuck run was reclaimed as failed, because its page cursor lived only in workflow memory.

## Decision

**The rule checks are the result; everything else is an extra.** `driveTranslationQaScan` (`src/lib/qa/qa-scan-driver.ts`) orders the steps and is shared by the durable workflow and inline scans. Quality estimation, reviewer carry-over, the MQM score and the estimate summary each degrade to a summary flag (`estimationIncomplete`, `carryIncomplete`, `scoreUnavailable`) when they give up; the scan still publishes and the page shows a notice. A step that cannot finish (database or go-svc down) **pauses** the scan: the run stays running with its progress, and the recovery sweep resumes it. Only a step's own checks end a run early: stopped, project gone, or the lease moved.

**Progress and leases on the run.** `translation_qa_runs` gains `progress` (phase, key and translation cursors, source word count), `lease_id` and `resume_count`. Every step commits its findings together with the advanced cursor in one transaction that locks the run row and checks the lease and the cursor (`commitTranslationQaScanStep`). A retried step whose earlier attempt committed writes nothing; a workflow whose lease was rotated stops writing.

**Atomic publish.** `publishTranslationQaRun` counts findings (in SQL), marks the run succeeded, closes older findings it no longer finds and stamps `qaScanLastRunAt` in one transaction. Closing older findings runs in a savepoint: on timeout the run publishes with `resolvePending` and the sweep retries.

**Recovery sweep every 15 minutes.** The `translation-qa-scan` cron now runs every 15 minutes. It resumes runs with no progress for 20 minutes under a new lease (up to 3 times, then `qa_scan_stale`), retries pending resolves, and deletes findings of failed runs after 10 minutes. It then starts due daily scans, once per 05:00 UTC slot: a project skipped at the slot (a scoped scan held the lock) starts on a later tick; a scheduled scan that failed waits for the next slot.

**Pages sized and isolated.** A page holds about 2,000 segments (10–250 keys depending on language count). If the sandbox fails, or the step is a retry (`getStepMetadata().attempt > 1`), the page is checked one segment at a time through go-svc. Segments that still fail are recorded as unchecked (`uncheckedSegmentCount`; their keys in progress) and their older findings stay open; if more than 10% of a page fails, the step throws instead of publishing a hollow page.

**Published runs only.** Carry-over and resolve read only findings of succeeded runs, so a stopped or failed scan's leftovers are never carried or counted. Source words for the MQM score are counted as pages are checked, so finalize no longer re-reads every key.

## Consequences

- A scan publishes within about 35 minutes of its workflow dying (20-minute staleness plus a 15-minute sweep), or fails after three resumes.
- A slow but alive workflow that misses the staleness window is superseded: its next commit sees the new lease and stops. Its work is redone from the saved cursor, never duplicated.
- Events queued before this change have no lease; their steps skip the lease check until they finish or the sweep resumes them under a lease.
- Scoped scans still share the one-running-scan lock with full scans; the 15-minute catch-up replaces giving them their own lock.
