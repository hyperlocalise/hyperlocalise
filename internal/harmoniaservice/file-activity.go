package harmoniaservice

import (
	"context"
	"fmt"
	"strconv"

	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/jackc/pgx/v5"
)

// The rows of a file activity scope: see ListStatus in entities.proto.
const (
	fileSize    = "size"
	fileStrings = "strings"
	fileContent = "content"
)

// addedVersion is the version of a string that was just added.
const addedVersion = 1

// FileActivityStore says what happens in a file to those who follow only some of its strings. It
// never reads the file's rows, whatever its size: only how many strings there are, and the strings
// that are added.
type FileActivityStore struct{ Pool contenteditor.Pool }

func (s FileActivityStore) Snapshot(ctx context.Context, scope *harmoniav1.Scope, _ int, emit func([]*harmoniav1.Record) error) (string, error) {
	tx, cursor, err := beginSnapshot(ctx, s.Pool)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	var size int64
	if err := tx.QueryRow(ctx, `select count(*) from project_translation_keys k where `+scopeKeysSQL,
		scope.GetOrganizationId(), scope.GetProjectId(), scope.GetFileId(), scope.GetBranch()).Scan(&size); err != nil {
		return "", fmt.Errorf("count the file's strings: %w", err)
	}
	if err := emit([]*harmoniav1.Record{
		listStatus(fileSize, strconv.FormatInt(size, 10)),
		listStatus(fileStrings, cursor),
		listStatus(fileContent, cursor),
	}); err != nil {
		return "", err
	}
	return cursor, tx.Commit(ctx)
}

// Changes sends the strings that were added, and new marks. The log does not say which file a
// deleted string was in, so any one deleted on the branch moves the mark of the strings.
func (s FileActivityStore) Changes(ctx context.Context, scope *harmoniav1.Scope, changes []harmoniafeed.Change) ([]*harmoniav1.Change, error) {
	if len(changes) == 0 {
		return nil, nil
	}
	var touched, added []string
	isDeleted := false
	for _, c := range changes {
		switch {
		case c.Kind != harmoniafeed.KindTranslationKey:
			if c.KeyID != "" {
				touched = append(touched, c.KeyID)
			}
		case c.Deleted:
			isDeleted = true
		default:
			touched = append(touched, c.EntityID)
			if c.Version == addedVersion {
				added = append(added, c.EntityID)
			}
		}
	}

	var out []*harmoniav1.Change
	upsert := func(record *harmoniav1.Record) {
		out = append(out, &harmoniav1.Change{Change: &harmoniav1.Change_Upsert{Upsert: record}})
	}
	if len(added) > 0 {
		keys := scopeQueries[0]
		sql := keys.sql + ` and ` + iDColumn[keys.kind] + ` = any($6::uuid[])`
		// As they are now: a string that was changed since it was added is still a new one.
		if err := scanHarmoniaRecords(ctx, s.Pool, keys.kind, sql, append(scopeArgs(scope), added), func(record *harmoniav1.Record, _ int64) error {
			upsert(record)
			return nil
		}); err != nil {
			return nil, err
		}
	}
	isChanged := isDeleted || len(out) > 0
	mark := strconv.FormatInt(changes[len(changes)-1].Seq, 10)
	if isChanged {
		upsert(listStatus(fileStrings, mark))
	} else if len(touched) > 0 {
		var err error
		if isChanged, err = s.hasAny(ctx, scope, touched); err != nil {
			return nil, err
		}
	}
	if isChanged {
		upsert(listStatus(fileContent, mark))
	}
	return out, nil
}

// hasAny reports whether any of the keys is in the scope's file.
func (s FileActivityStore) hasAny(ctx context.Context, scope *harmoniav1.Scope, keyIDs []string) (bool, error) {
	rows, err := s.Pool.Query(ctx, `select exists (select 1 from project_translation_keys k where `+scopeKeysSQL+` and k.id = any($5::uuid[]))`,
		scope.GetOrganizationId(), scope.GetProjectId(), scope.GetFileId(), scope.GetBranch(), keyIDs)
	if err != nil {
		return false, fmt.Errorf("find the changed strings: %w", err)
	}
	found, err := pgx.CollectExactlyOneRow(rows, pgx.RowTo[bool])
	if err != nil {
		return false, fmt.Errorf("find the changed strings: %w", err)
	}
	return found, nil
}
