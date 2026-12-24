# Accept or decline a task

## Status

Accepted.

## Context

A task for people could be claimed and given back when it had a group, but a task given to one person could only be done or left lying. A manager learned that someone could not do it by asking, or when it was overdue. Other translation tools let a linguist answer.

## Decision

- `job_task_answers` holds one row per task and person: `accepted` or `declined`, the time, and an optional reason. No row means no answer yet.
- Accepting is optional. It does not hold up the editor or **Mark done**, so tasks that existed before this change, and people who never answer, work as before.
- Claiming is accepting. Giving a claimed task back deletes the answer.
- Declining takes the owner off. A direct task then waits for a manager, a claim task goes back to its group, and an auto task goes to the next person. Someone who could claim a task can decline it too.
- Someone who declined is not offered the task again: not in **Available to claim**, not in notices, not by automatic assignment. A new audience clears the declines, because it is a new offer. A manager can still give the task to them, and the page then asks again.
- The maker and the localization managers get a `job_declined` notice only when nobody is left who could do the task. For an auto task, the existing `job_unclaimed` notice says so.
- Only people who reach the job through its project see who declined and why. The activity log records that someone declined, not the reason.

## Consequences

- The rule for who may be offered a task lives twice, as before: `internal/taskaudience` in Go and `task-audience.ts` in the web app. Both leave out people who declined.
- The public API, the MCP tools and Iris do not offer accept or decline yet. Claiming through the public API records the acceptance.
