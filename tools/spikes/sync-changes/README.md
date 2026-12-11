# Harmonia spikes: trigger-fed change log (HL-1088) and bulk-write cost (HL-1094)

Throwaway code. Nothing here is wired into a migration or a service.

## Verdict

Triggers are good enough. We do not need to tail the WAL to get a gap-free, ordered feed.

The reader's cursor must be a Postgres snapshot, though. A sequence-number cursor loses changes, and the transaction-id (xmin) watermark the ADR proposed keeps every change but can deliver a row's versions out of order.

## What was tested

`sync-changes.sql` adds a `version` column and two triggers to `project_translations`, and a `sync_changes` table. `reader.go` has three readers over that table.

`TestConcurrentWritersAcrossCodebases` runs these against one project at the same time:

- go-svc: `saveTranslation` (`apps/go-svc/spike-sync-writer_test.go`).
- Web app: Drizzle upserts through `writeProjectTranslations` (`apps/hyperlocalise-web/scripts/spike-sync-drizzle-writer.ts`).
- Public API: `putTranslation`, `updateString` with a source text change, and `deleteString` (`apps/public-api/spike-sync-writer_test.go`).
- Four raw-SQL writers that hold a transaction open for up to 200 ms, then commit or roll back.

All three readers poll every 2 ms while the writers run. Six runs, about 1,100 changes each, on Postgres 16.15:

| Reader | Cursor | Changes lost | Out of row order |
| -- | -- | -- | -- |
| Sequence number | `seq` | 64 to 84 per run | n/a |
| Xmin watermark | `(txid, seq)` | 0 | 0 to 7 per run |
| Snapshot | `pg_snapshot` | 0 | 0 |

For the snapshot reader the test also checks, after every batch, that a replica built from the feed equals `project_translations` as that batch's snapshot sees it. It held for every batch in every run.

## The reader that works

Each change records `pg_current_xact_id()`. The reader stores the snapshot of its last poll and asks for the changes of every transaction the current snapshot sees and the stored one did not:

```sql
WITH cur AS (SELECT pg_current_snapshot() AS s)
SELECT cur.s::text, c.*
FROM cur LEFT JOIN sync_changes c ON c.project_id = $1
    AND c.txid >= pg_snapshot_xmin($2::pg_snapshot)
    AND pg_visible_in_snapshot(c.txid, cur.s)
    AND NOT pg_visible_in_snapshot(c.txid, $2::pg_snapshot)
ORDER BY c.seq
```

- **Exactly once.** A transaction is in exactly one batch: the first poll after it commits.
- **Commit-consistent.** Each batch moves the replica from one real database state to the next. A transaction is never split across batches.
- **Row order.** Inside a batch, `seq` order is the order the row locks were taken in, so a row's versions arrive as 1, 2, 3.
- **No stalling.** A long-running write transaction does not hold back the ones that commit around it.

A new subscriber reads its initial state and `pg_current_snapshot()` in one `REPEATABLE READ` transaction and uses that snapshot as its first cursor.

## Why the xmin watermark is not enough

It delivers changes only from transactions older than the oldest one still running, ordered by `(txid, seq)`.

- Transaction ids are assigned at a transaction's first write, not at commit. A transaction that starts early and writes a row late has a lower id than the write it followed. `TestXminOrderIsNotCommitOrder` shows version 3 of a row arriving before version 2. A client would need to keep the highest version per row and remember tombstones.
- It waits behind any open write transaction in the whole database, including a long import on unrelated tables.

## Findings for the ADR

- **Tombstones work, including cascades.** Deleting a key logs one tombstone per translation. So does deleting a project or an organization, which floods the log. That case needs the "reset this scope" marker.
- **A tombstone cannot look anything up.** When a cascaded delete fires the trigger, the key row is already gone. The scope a client filters on must be on the translation row. `project_translations` has no branch column, so the spike log has key and locale but no branch.
- **Upserts are safe.** `INSERT ... ON CONFLICT DO UPDATE` fires the `BEFORE INSERT` trigger even when it becomes an update. The version bump is in the `BEFORE` triggers and the log write is in the `AFTER` triggers, so each write logs one change.
- **Rollbacks leave nothing**, including a rolled-back savepoint.
- **Every `UPDATE` bumps the version**, also one that changes no column. A `WHEN (OLD.* IS DISTINCT FROM NEW.*)` clause would stop that. Not tested.
- **The cursor is not a number.** It is a `pg_snapshot` as text, such as `1041:1047:1041,1044`, and it grows with the number of write transactions in flight.
- **Cursors die with the transaction-id space.** A dump and restore or a logical-replication cutover resets transaction ids. Every client must then re-snapshot.

## Not covered

- Trigger cost on bulk writes. See the HL-1094 section below.
- Postgres 18. The spike ran on 16.15 because Docker was not available. The snapshot functions exist since Postgres 13.
- Reading from a replica. The reader was only run against the primary.
- `TRUNCATE` and sessions with `session_replication_role = replica`. Row triggers do not fire for either.
- Actor and operation id. A trigger cannot see them, as the ADR already says.

## HL-1094: trigger cost on bulk writes

`TestTriggerCostOnBulkWrites` (`cost_test.go`) runs each bulk write on a fresh project with the triggers off, then on. It takes the median of 3 runs and vacuums the tables before each fixture. Postgres 16.15, local container:

| Write | Keys | Rows logged | Off | On | Slowdown |
| -- | -- | -- | -- | -- | -- |
| Branch create (clone) | 10,000 | 20,010 | 680 ms | 867 ms | 1.27× |
| Public API bilingual import (5,000 rows) | 10,000 | 5,000 | 601 ms | 580 ms | none measurable |
| Web app import of approved translations | 10,000 | 10,000 | 2.67 s | 2.51 s | none measurable |
| Source change resets every approved translation | 10,000 | 20,010 | 278 ms | 439 ms | 1.58× |
| Project delete (cascade) | 10,000 | 20,010 | 431 ms | 583 ms | 1.35× |
| Branch create (clone) | 50,000 | 100,010 | 4.96 s | 5.85 s | 1.18× |
| Public API bilingual import (5,000 rows) | 50,000 | 5,000 | 713 ms | 772 ms | 1.08× |
| Web app import of approved translations | 50,000 | 50,000 | 13.9 s | 12.7 s | none measurable |
| Source change resets every approved translation | 50,000 | 100,010 | 2.03 s | 2.78 s | 1.37× |
| Project delete (cascade) | 50,000 | 100,010 | 2.25 s | 3.01 s | 1.34× |

- **The trigger costs about 8 µs per logged row.** That is acceptable for every writer measured.
- **Branch merge is noisy and slow either way.** Identical runs of a 50,000-key merge took 20 s to 32 s with the trigger off. Measured with `pg_stat_statements`, one run took 30.6 s off and 33.4 s on. About 75% of that is one per-key lookup in `applyBranchChanges` (`internal/nativeproject/branches.go`): 2.3 ms × 10,000 calls. The trigger adds about 0.03 ms per translation upsert. HL-1137 fixes the lookup.
- **Cascades are not the problem.** `TestCascadeDeleteCost` deletes a source file with 50,000 keys: 2.68 s off, 3.31 s on. A `WHEN (pg_trigger_depth() < 2)` clause does not skip cascaded rows, because foreign-key actions do not raise the trigger depth.
- **Vacuum between runs.** Without it, after about 40 fixtures, a branch clone plan went from 5 s to 175 s.

Not run: snapshot size and the IndexedDB replica (`snapshot_test.go`, `replica-bench.mjs`). That is HL-1138.

## Run it

Needs a migrated database. The test installs `sync-changes.sql` itself. The concurrent test also needs `bun` and the web app's `node_modules`.

```
export DATABASE_URL=postgresql://hyperlocalise:hyperlocalise@localhost:5432/hyperlocalise
SPIKE_SYNC_CONCURRENT=1 go test ./tools/spikes/sync-changes/ -v -count=1
# HL-1094: slow (about 15 minutes). Filter with SPIKE_SYNC_COST_KEYS, SPIKE_SYNC_COST_ONLY,
# SPIKE_SYNC_COST_REPEATS and SPIKE_SYNC_COST_TRIGGER=on|off.
SPIKE_SYNC_COST=1 go test ./tools/spikes/sync-changes/ -run 'TriggerCost|CascadeDelete' -v -count=1 -timeout 2h
# HL-1138: snapshot sizes, then the browser replica benchmark on the files it writes.
SPIKE_SYNC_SNAPSHOT=1 SPIKE_SYNC_SNAPSHOT_DIR=/tmp/snapshots go test ./tools/spikes/sync-changes/ -run SnapshotSize -v
node tools/spikes/sync-changes/replica-bench.mjs /tmp/snapshots
psql "$DATABASE_URL" -f tools/spikes/sync-changes/sync-changes-down.sql
```
