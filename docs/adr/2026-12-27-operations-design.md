# Operations

## Status

Accepted. Creating, merging and syncing version branches, and downloads from a TMS, use it. Imports and exports of glossaries and translation memories follow its rules for lost work.

## Context

Some requests do more work than a request has time for. Creating a branch copies every string, about 2 seconds for each 10,000, and go-svc stops at 55 seconds, so a project with a million strings could not have branches at all. When a request is cut off, the person does not know whether the work was done.

Imports, exports and builds already run in the background, but each in its own way: its own table, states, queue messages, retries and routes. Some lose work when a message or a worker is lost.

## Decision

One contract, `internal/operations`, for every action that can take **more than 10 seconds**. Actions of 2 to 10 seconds stay in the request, and we make them faster.

We say "operation" because "job" already means translation work.

### For clients

| | |
| --- | --- |
| Start | The action's own route with `Prefer: respond-async` answers `202` with the operation, `Location` and `Retry-After` |
| Follow | `GET …/operations/{operationId}`; wait `Retry-After` seconds between reads (1 to 10, longer for older operations) |
| Stop | `POST …/operations/{operationId}/cancel` |
| Repeat | The same `Idempotency-Key` returns the first request's operation for 30 days; with another body it is `422 idempotency_key_reused` |

An operation is `queued`, `running`, `succeeded`, `failed` or `cancelled`. The last three are final. It has a `result` or an `error` with `code`, `message` and `retryable`. The routes are under `/v1/orgs/{organizationSlug}` in go-svc and under `/v1` in the public API, with the same body.

What cannot work is refused at once with the action's usual error, so `202` means that the request was fine when it was made. A client that does not send `Prefer` gets the answer it always got. Installed Iris apps, the CLI and customers' scripts keep working, and keep the time limit of a request. `Prefer` is only a wish: a service without a queue does the work in the request, so clients handle both answers. It then saves the work as an operation that has succeeded, in the same transaction, so that a repeated `Idempotency-Key` finds it there too.

### The work

- **The row is the outbox.** Starting saves a row and sends its ID to a queue. When the message is lost, a sweep every minute sends another. There is no second table to keep in step.
- **It takes effect once.** A message can come twice, and a worker can die. The handler saves the result with `Run.Succeed` in the transaction that makes the change, and only the latest try may do so. So the change, its activity event and the operation's status are saved together or not at all.
- **A running worker holds a lease** of 1 minute and renews it every 5 seconds. Then it also hears that someone cancelled. The sweep gives an operation with an expired lease to another worker.
- **The work has a direct database connection.** A large copy is one transaction of several minutes, and through PgBouncer it would hold one of the connections that all services share. Each operation opens one connection and closes it, so there are never more than the 5 that the queue runs at once. Claims, leases and results are short and go through PgBouncer.
- **Three tries.** A refusal, such as a name that was taken meanwhile, ends the operation at the first. So does running out of time, because it would again. People read a message written for them, and our own errors stay in the logs.
- **Two hours in the queue** end an operation. By then the person has moved on, and a merge must not surprise them.
- **The branches that were accepted** are the ones used. The row keeps their IDs, so a branch that took the name meanwhile is refused as `branch_not_found`.
- **One Lambda** (`apps/operations-lambda`) does all types, for up to 15 minutes. It can wait for the longest work we know of, and the deployment role has room for few more functions.

Ended operations are removed after 30 days. Logs carry IDs, types and codes, never names or text.

### A new type

Add a handler to the worker's map, a `Start…` function that checks the request, and the choice between the two answers in the route. The change must be made in one transaction, or each part must be safe to repeat, with `Run.Succeed` in the last one.

### Glossary and translation memory runs

Imports and exports already had what a client needs: a `202` with the run's ID, and a route to follow it. The web app, Iris, the public API and the import history all use these. A second ID for the same work would only add a second status that can disagree. So the runs keep their tables, routes and workers, and take over the rest of the contract:

- The run's row is the outbox. `send_after` says when to look at it again, and the operations sweep sends its message again. When a queue cannot be reached, the person still gets the run, and it starts a little later.
- A message that waits in a busy queue looks like a lost one, so the sweep asks less and less often, up to once an hour.
- A run ends as failed after 5 tries, or 24 hours in the queue. `internal/interchangeruns` holds the rules and the SQL.
- Their workers live for at most 15 minutes and take a run back only after that, so they need no lease.

Copying a glossary or memory from a TMS first downloads it, for up to 10 minutes. That was done inside go-svc, where a deploy ended it. It is now an operation, `tms_import`, saved in the transaction that creates the run. In one transaction it succeeds and queues the run. People follow the run, as before. When the operation ends without a file, the sweep ends the run.

## Consequences

- A branch of any size that copies in 14 minutes works, for clients that ask for an operation. It still copies every string: this makes the wait safe, not shorter.
- The copy runs in one transaction, so it cannot say how far it is. `progress` is `null` until a type can.
- Cancelling is quick but not at once, and the work may finish first.
- The first answer is a little later than the work would be for small projects, because it goes through a queue.
- The operations Lambda reads the secret with which our services ask the web app for TMS tokens. It never gets the stored credentials.
