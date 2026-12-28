-- `prune_sync_changes` read the whole log on every call to find rows past retention. `seq` and
-- `created_at` are both set as a row is written, so the oldest rows have the lowest `seq`: look at
-- the first `batch_size` rows by primary key only, and delete the expired ones. Neighbouring rows
-- can be out of order by moments; one that is missed goes in a later call.
--
-- The BRIN index on `created_at` cannot do this job: a block range keeps its old minimum after its
-- rows are deleted, so once pruned space is reused, every range matches and the scan reads it all.
CREATE OR REPLACE FUNCTION prune_sync_changes(retention interval, batch_size integer) RETURNS integer AS $$
DECLARE
    deleted_rows integer;
    horizon xid8;
    cutoff timestamptz := clock_timestamp() - retention;
BEGIN
    WITH doomed AS (
        SELECT oldest.seq FROM (
            SELECT c.seq, c.created_at FROM sync_changes c ORDER BY c.seq LIMIT batch_size
        ) oldest
        WHERE oldest.created_at < cutoff
    ), gone AS (
        DELETE FROM sync_changes c USING doomed d WHERE c.seq = d.seq RETURNING c.txid
    )
    SELECT count(*)::integer, max(txid) INTO deleted_rows, horizon FROM gone;

    IF deleted_rows > 0 THEN
        INSERT INTO sync_changes_retention AS r (id, pruned_through_txid, pruned_at)
        VALUES (true, horizon, clock_timestamp())
        ON CONFLICT (id) DO UPDATE SET
            pruned_through_txid = greatest(r.pruned_through_txid, excluded.pruned_through_txid),
            pruned_at = excluded.pruned_at;
    END IF;

    -- Unbounded: one small row per finished writing transaction, and a backlog would only grow.
    DELETE FROM sync_changes_tx_scopes s
    WHERE s.txid < pg_snapshot_xmin(pg_current_snapshot());
    RETURN deleted_rows;
END;
$$ LANGUAGE plpgsql;
