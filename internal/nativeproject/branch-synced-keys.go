package nativeproject

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// syncedKeys is what is recorded about the parent keys a branch received, by its clone or a sync.
//
// go-svc and the migration that adds the tables can go live in any order, and two versions of
// go-svc can run at once. While the tables are missing nothing is recorded, and a record that a
// version without them has synced past is not used. Both leave a branch as it was before keys were
// recorded: a sync goes by their creation time, and mergeBranchSettings has no base.
type syncedKeys struct {
	// ready reports that the tables exist.
	ready bool
	// settings has an entry for each parent key the branch received: the settings both sides last
	// agreed on, or nil when those are not known. It is nil itself without a usable record.
	settings map[string]*branchSettings
}

// syncedKeysReady looks for the tables. One migration adds both.
func syncedKeysReady(ctx context.Context, db DB) (bool, error) {
	var ready bool
	if err := db.QueryRow(ctx, `select to_regclass('project_branch_synced_keys') is not null`).Scan(&ready); err != nil {
		return false, fmt.Errorf("find synced branch keys: %w", err)
	}
	return ready, nil
}

// findSyncedKeys looks for the record without reading its settings. usable reports that the branch
// has one that holds.
func findSyncedKeys(ctx context.Context, db DB, branch branchRow) (synced syncedKeys, usable bool, err error) {
	ready, err := syncedKeysReady(ctx, db)
	if err != nil || !ready {
		return syncedKeys{}, false, err
	}
	synced = syncedKeys{ready: true}
	var recordedAt time.Time
	err = db.QueryRow(ctx, `
		select recorded_at from project_branch_sync_records where branch_id = $1`, branch.ID).Scan(&recordedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return synced, false, nil
	}
	if err != nil {
		return syncedKeys{}, false, fmt.Errorf("load branch sync record: %w", err)
	}
	return synced, branch.LastSyncedAt == nil || !branch.LastSyncedAt.After(recordedAt), nil
}

// loadSyncedSettings reads the recorded settings that filter lets through, by the parent's key id.
func loadSyncedSettings(ctx context.Context, db DB, filter string, args ...any) (map[string]*branchSettings, error) {
	rows, err := db.Query(ctx, `
		select parent_key_id::text, settings from project_branch_synced_keys where `+filter, args...)
	if err != nil {
		return nil, fmt.Errorf("load synced branch keys: %w", err)
	}
	defer rows.Close()
	loaded := map[string]*branchSettings{}
	for rows.Next() {
		var id string
		var settings *branchSettings
		if err := rows.Scan(&id, &settings); err != nil {
			return nil, fmt.Errorf("load synced branch keys: %w", err)
		}
		loaded[id] = settings
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("load synced branch keys: %w", err)
	}
	return loaded, nil
}

// recordClonedKeys records the parent keys a new branch was cloned with. It goes by the keys the
// clone has, so one the parent gained while it was copied is left for the first sync.
func recordClonedKeys(ctx context.Context, db DB, projectID, branchID, branchName, parentName string) error {
	ready, err := syncedKeysReady(ctx, db)
	if err != nil || !ready {
		return err
	}
	pairs, err := loadBranchKeyPairs(ctx, db, projectID, branchName, parentName)
	if err != nil {
		return err
	}
	if _, err := db.Exec(ctx, `
		with pairs as (`+branchKeyPairsSQL+`)
		insert into project_branch_synced_keys (branch_id, parent_key_id, settings)
		select $3::uuid, p.to_key_id,
			jsonb_build_object('context', k.context, 'maxLength', k.max_length, 'tags', k.tags)
		from pairs p
		join project_translation_keys k on k.id = p.from_key_id
		on conflict do nothing`, pairs.from, pairs.to, branchID); err != nil {
		return fmt.Errorf("record cloned branch keys: %w", err)
	}
	return touchSyncRecord(ctx, db, branchID)
}

// loadReceivedKeys returns the ids of the parent keys the branch received, each with whether its
// settings are known.
func loadReceivedKeys(ctx context.Context, db DB, branchID string) (map[[16]byte]bool, error) {
	rows, err := db.Query(ctx, `
		select parent_key_id, coalesce(jsonb_typeof(settings) <> 'null', false)
		from project_branch_synced_keys where branch_id = $1`, branchID)
	if err != nil {
		return nil, fmt.Errorf("load received branch keys: %w", err)
	}
	defer rows.Close()
	received := map[[16]byte]bool{}
	for rows.Next() {
		var id [16]byte
		var known bool
		if err := rows.Scan(&id, &known); err != nil {
			return nil, fmt.Errorf("load received branch keys: %w", err)
		}
		received[id] = known
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("load received branch keys: %w", err)
	}
	return received, nil
}

// record notes parent keys a sync read as received: each is now on the branch, or was removed there
// before. written has the keys whose source text the sync wrote, with their settings. parentKeys and
// branchKeys are the keys as the sync read them. The caller dates the record with touchSyncRecord once
// it noted every key.
func (s syncedKeys) record(ctx context.Context, db DB, branchID string, parentKeys, branchKeys []keySnapshot, written map[string]bool) error {
	if !s.ready {
		return nil
	}
	before := make(map[string]keySnapshot, len(branchKeys))
	for _, key := range branchKeys {
		before[keyIdentity(key.sourcePath, key.key)] = key
	}
	ids := []string{}
	settings := []*string{}
	for _, parent := range parentKeys {
		agreed, had := s.settings[parent.id]
		changed := !had
		held, ok := before[keyIdentity(parent.sourcePath, parent.key)]
		if !had && !ok && parent.removedByUpload() {
			// The sync left it out, so it is still new to the branch if the parent brings it back.
			continue
		}
		if written[parent.id] ||
			(agreed == nil && ok && held.settings().equal(parent.settings())) {
			current := parent.settings()
			agreed, changed = &current, true
		}
		if !changed {
			continue
		}
		var encoded *string
		if agreed != nil {
			raw, err := json.Marshal(agreed)
			if err != nil {
				return err
			}
			text := string(raw)
			encoded = &text
		}
		ids = append(ids, parent.id)
		settings = append(settings, encoded)
	}
	if len(ids) > 0 {
		// The key share lock leaves out a key the parent deleted since, which could not be
		// referenced.
		if _, err := db.Exec(ctx, `
			insert into project_branch_synced_keys (branch_id, parent_key_id, settings)
			select $1::uuid, k.id, v.settings::jsonb
			from unnest($2::uuid[], $3::text[]) as v(id, settings)
			join project_translation_keys k on k.id = v.id
			order by k.id
			for key share of k
			on conflict (branch_id, parent_key_id) do update set settings = excluded.settings`,
			branchID, ids, settings); err != nil {
			return fmt.Errorf("record synced branch keys: %w", err)
		}
	}
	return nil
}

// touchSyncRecord dates the record. A sync sets last_synced_at in the same transaction, so to the
// same time.
func touchSyncRecord(ctx context.Context, db DB, branchID string) error {
	if _, err := db.Exec(ctx, `
		insert into project_branch_sync_records (branch_id, recorded_at) values ($1, now())
		on conflict (branch_id) do update set recorded_at = excluded.recorded_at`, branchID); err != nil {
		return fmt.Errorf("date branch sync record: %w", err)
	}
	return nil
}

// forget removes the record of a merged branch, which never syncs again.
func (s syncedKeys) forget(ctx context.Context, db DB, branchID string) error {
	if !s.ready {
		return nil
	}
	if _, err := db.Exec(ctx, `delete from project_branch_synced_keys where branch_id = $1`, branchID); err != nil {
		return fmt.Errorf("forget synced branch keys: %w", err)
	}
	if _, err := db.Exec(ctx, `delete from project_branch_sync_records where branch_id = $1`, branchID); err != nil {
		return fmt.Errorf("forget branch sync record: %w", err)
	}
	return nil
}
