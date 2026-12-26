package nativeproject

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
)

// A merge or sync compares two branches before its transaction, without holding up anybody who
// saves on them. What it writes or deletes later must still be what it compared, so it locks those
// strings and looks at their stamps again. Any difference starts the merge or sync over.

// branchAttempts is how often a merge or sync runs before it gives up on a branch that keeps
// changing.
const branchAttempts = 3

// errBranchChanged reports that a string changed after the branches were compared.
var errBranchChanged = errors.New("a string changed after the branches were compared")

// The database raises version on every change of a row. keyStampSQL needs the row k of a string and
// the row translations with the translationStampSQL of its translations t.
const (
	translationStampSQL = `sum(hashtextextended(t.id::text, t.version))`
	keyStampSQL         = `k.version || ':' || coalesce(translations.stamp::text, '')`
)

// untilUnchanged runs a merge or sync again when a string it compared changed meanwhile. A deadlock
// with another writer, or a string or file both add, are such changes too.
func untilUnchanged(ctx context.Context, run func() error) error {
	for attempt := 1; ; attempt++ {
		err := run()
		var pgErr *pgconn.PgError
		database := errors.As(err, &pgErr)
		added := database && pgErr.Code == "23505"
		if !added && !errors.Is(err, errBranchChanged) && (!database || pgErr.Code != "40P01") {
			return err
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if attempt < branchAttempts {
			continue
		}
		if added {
			// Three times the same clash is more likely a fault than another person's work.
			return err
		}
		return branchErr("branch_busy")
	}
}

// comparedKeys is the receiving branch as it was compared, to check the strings about to be written.
type comparedKeys struct {
	stamps     map[string]string
	identities map[string]bool
	// written has the strings this merge or sync wrote itself. Strings in no file can share a key,
	// and then a later one writes the same row again.
	written map[string]bool
}

func newComparedKeys(keys []keySnapshot) comparedKeys {
	compared := comparedKeys{
		stamps: stampsByID(keys), identities: make(map[string]bool, len(keys)), written: map[string]bool{},
	}
	for _, key := range keys {
		compared.identities[keyIdentity(key.sourcePath, key.key)] = true
	}
	return compared
}

// check returns errBranchChanged when a string of the group is no longer as it was compared. The
// caller holds the row locks of the strings that exist.
func (c comparedKeys) check(ctx context.Context, db DB, group []branchKeyWrite) error {
	ids := []string{}
	for _, write := range group {
		switch {
		case !write.existed:
			if c.identities[write.identity()] {
				return errBranchChanged
			}
		case !c.written[write.keyID]:
			ids = append(ids, write.keyID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	stamps, err := loadStamps(ctx, db, `k.id = any($1::uuid[])`, ids)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if compared, ok := c.stamps[id]; !ok || stamps[id] != compared {
			return errBranchChanged
		}
	}
	return nil
}

// lockUnchangedBranch locks a branch's files and strings until the transaction ends, and returns
// errBranchChanged when the strings are not the compared ones. A save or an upload that comes later
// waits, and then finds the branch merged.
func lockUnchangedBranch(ctx context.Context, db DB, projectID, branchName string, compared []keyDigest) error {
	// The lock on a file also holds up new strings in it, and the lock on a string new translations.
	for _, table := range []string{"repository_source_files", "project_translation_keys"} {
		if _, err := db.Exec(ctx, `
			select 1 from `+table+`
			where project_id = $1 and branch_name = $2
			order by id
			for update`, projectID, branchName); err != nil {
			return fmt.Errorf("lock merged branch: %w", err)
		}
	}
	stamps := make(map[[16]byte]uint64, len(compared))
	for _, key := range compared {
		stamps[key.id] = key.stamp
	}
	found := 0
	if err := eachStamp(ctx, db, `k.project_id = $1 and k.branch_name = $2`, []any{projectID, branchName}, func(id [16]byte, stamp string) error {
		found++
		if known, ok := stamps[id]; !ok || known != stampDigest(stamp) {
			return errBranchChanged
		}
		return nil
	}); err != nil {
		return err
	}
	if found != len(compared) {
		return errBranchChanged
	}
	return nil
}

func stampsByID(keys []keySnapshot) map[string]string {
	stamps := make(map[string]string, len(keys))
	for _, key := range keys {
		stamps[key.id] = key.stamp
	}
	return stamps
}

// loadStamps reads the stamps of the strings k that filter lets through.
func loadStamps(ctx context.Context, db DB, filter string, args ...any) (map[string]string, error) {
	stamps := map[string]string{}
	err := eachStamp(ctx, db, filter, args, func(id [16]byte, stamp string) error {
		stamps[uuid.UUID(id).String()] = stamp
		return nil
	})
	return stamps, err
}

// eachStamp calls each with the stamp of every string k that filter lets through, until it returns an
// error.
func eachStamp(ctx context.Context, db DB, filter string, args []any, each func(id [16]byte, stamp string) error) error {
	rows, err := db.Query(ctx, `
		select k.id, `+keyStampSQL+`
		from project_translation_keys k
		cross join lateral (
			select `+translationStampSQL+` as stamp from project_translations t where t.translation_key_id = k.id
		) translations
		where `+filter, args...)
	if err != nil {
		return fmt.Errorf("compare branch keys again: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id [16]byte
		var stamp string
		if err := rows.Scan(&id, &stamp); err != nil {
			return fmt.Errorf("compare branch keys again: %w", err)
		}
		if err := each(id, stamp); err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("compare branch keys again: %w", err)
	}
	return nil
}
