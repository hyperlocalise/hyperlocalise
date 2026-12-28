package contenteditor

import (
	"context"
	"errors"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/sourcereview"
	"github.com/hyperlocalise/hyperlocalise/internal/synctag"
	"github.com/jackc/pgx/v5"
)

// A group save writes up to MaxGroupSaveOccurrences copies of a string. The functions here send the
// statements for all of them together, so a save makes as many trips to the database for one copy as
// for a thousand.

// savedCopy is a string a save is about to translate, as it is now.
type savedCopy struct {
	// validation has everything but the new text.
	validation ValidationInput
	// before is nil when the string has no translation in the locale yet.
	before *TranslationSnapshot
}

// readCopies reads the strings and locks their translations, in the order of keyIDs. The caller
// holds the locks of LockKeys, which also keep a missing translation from being added meanwhile.
func readCopies(ctx context.Context, tx pgx.Tx, organizationID, projectID, targetLocale, sourcePath string, keyIDs []string) ([]savedCopy, error) {
	if len(keyIDs) == 0 {
		return nil, nil
	}
	found := make(map[string]*savedCopy, len(keyIDs))
	batch := &pgx.Batch{}
	batch.Queue(`
        select k.id::text, k.source_text, coalesce(f.source_path, $4), k.max_length, coalesce(f.message_format, 'auto'),
            `+segmentvalidate.EffectivePlaceholderPatternsSQL("f.placeholder_patterns", "k.project_id")+`
        from project_translation_keys k
        left join repository_source_files f on f.id=k.repository_source_file_id
            and f.organization_id=k.organization_id and f.project_id=k.project_id
        where k.organization_id=$1 and k.project_id=$2 and k.id=any($3::uuid[])`,
		organizationID, projectID, keyIDs, sourcePath,
	).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var id string
			input := ValidationInput{TargetLocale: targetLocale}
			if err := rows.Scan(&id, &input.SourceText, &input.SourcePath, &input.MaxLength, &input.MessageFormat, &input.PlaceholderPatterns); err != nil {
				return err
			}
			found[id] = &savedCopy{validation: input}
		}
		return rows.Err()
	})
	batch.Queue(`
        select translation_key_id::text, `+snapshotColumns+`
        from project_translations
        where organization_id=$1 and translation_key_id=any($2::uuid[]) and target_locale=$3
        order by translation_key_id
        for update`,
		organizationID, keyIDs, targetLocale,
	).Query(func(rows pgx.Rows) error {
		for rows.Next() {
			var id string
			snapshot := &TranslationSnapshot{}
			if err := rows.Scan(append([]any{&id}, snapshot.fields()...)...); err != nil {
				return err
			}
			if copied := found[id]; copied != nil {
				copied.before = snapshot
			}
		}
		return rows.Err()
	})
	if err := tx.SendBatch(ctx, batch).Close(); err != nil {
		return nil, err
	}
	copies := make([]savedCopy, 0, len(keyIDs))
	for _, id := range keyIDs {
		copied := found[CanonicalID(id)]
		if copied == nil {
			return nil, pgx.ErrNoRows
		}
		copies = append(copies, *copied)
	}
	return copies, nil
}

// copySave is one copy of a save, and what writeCopies wrote for it.
type copySave struct {
	keyID      string
	sourcePath string
	before     *TranslationSnapshot
	qaCheck    RevisionQaCheck
	// unchanged is a copy that already holds the text. It counts as saved, and nothing is written.
	unchanged  bool
	written    manualTranslationRow
	revisionID string // empty when the write changed neither the text nor the status
}

// saveGuards is what decides whether strings may be saved.
type saveGuards struct {
	isProtected bool // one of them is on a protected branch
	// locked and waiting are string IDs in lower case. Waiting ones need their source text approved.
	locked, waiting map[string]bool
	// sourceText and groupID are those of the string the save was made from. The group is empty when
	// the string has no source file.
	sourceText, groupID string
	qaPolicy            []byte
}

func readSaveGuards(ctx context.Context, tx pgx.Tx, organizationID, projectID, targetLocale, keyID string, keyIDs []string) (saveGuards, error) {
	guards := saveGuards{locked: map[string]bool{}, waiting: map[string]bool{}}
	idsInto := func(set map[string]bool) func(pgx.Rows) error {
		return func(rows pgx.Rows) error {
			ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
			for _, id := range ids {
				set[CanonicalID(id)] = true
			}
			return err
		}
	}
	batch := &pgx.Batch{}
	batch.Queue(protectedKeysSQL, projectID, keyIDs).QueryRow(func(row pgx.Row) error { return row.Scan(&guards.isProtected) })
	batch.Queue(lockedKeysSQL, organizationID, projectID, targetLocale, UniqueIDs(keyIDs, len(keyIDs))).Query(idsInto(guards.locked))
	batch.Queue(sourcereview.AwaitingSQL, projectID, keyIDs).Query(idsInto(guards.waiting))
	batch.Queue(sourceTextSQL, keyID).QueryRow(func(row pgx.Row) error { return row.Scan(&guards.sourceText) })
	batch.Queue(groupIDSQL, organizationID, projectID, keyID).QueryRow(func(row pgx.Row) error {
		if err := row.Scan(&guards.groupID); !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		return nil
	})
	batch.Queue(QaPolicySQL, projectID, organizationID).QueryRow(func(row pgx.Row) error { return row.Scan(&guards.qaPolicy) })
	err := tx.SendBatch(ctx, batch).Close()
	return guards, err
}

// writeCopies tags the transaction and writes the same text to every copy that is not unchanged, and records its revision.
func writeCopies(ctx context.Context, tx pgx.Tx, tags synctag.Tags, write ManualTranslationWrite, actorUserID, operationID string, saves []*copySave) error {
	if !slices.ContainsFunc(saves, func(save *copySave) bool { return !save.unchanged }) {
		return nil
	}
	translations := &pgx.Batch{}
	if err := synctag.Queue(ctx, translations, tags); err != nil {
		return err
	}
	for _, save := range saves {
		if save.unchanged {
			continue
		}
		write.KeyID, write.Before = save.keyID, save.before
		translations.Queue(manualTranslationSQL, write.args()...).QueryRow(func(row pgx.Row) error {
			return row.Scan(save.written.fields()...)
		})
	}
	if err := tx.SendBatch(ctx, translations).Close(); err != nil {
		return err
	}
	revisions := &pgx.Batch{}
	for _, save := range saves {
		if save.unchanged {
			continue
		}
		save.sourcePath = save.written.SourcePath
		revision := RevisionWrite{
			TranslationID: save.written.ID,
			Before:        save.before,
			AfterText:     save.written.Text,
			AfterStatus:   save.written.Status,
			ActorUserID:   actorUserID,
			OperationID:   operationID,
			QaCheck:       EncodeRevisionQaCheck(save.qaCheck),
		}
		if revision.isUnchanged() {
			continue
		}
		if save.before != nil {
			revisions.Queue(baselineRevisionSQL, revision.baselineArgs(write.OrganizationID)...)
		}
		revisions.Queue(revisionSQL, revision.args(write.OrganizationID)...).QueryRow(func(row pgx.Row) error {
			return row.Scan(&save.revisionID)
		})
	}
	if revisions.Len() == 0 {
		return nil
	}
	return tx.SendBatch(ctx, revisions).Close()
}
