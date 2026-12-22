package main

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	memoryImportLookupBatchSize    = 2000
	memoryImportApplyItemSavepoint = "memory_import_apply_item"
)

// loadExistingEntriesForImport finds the entries the candidates could update. A candidate whose
// external key belongs to an entry in another target locale loses the key: files from other tools
// can use one key for every language, and the import must not replace another language's entry.
func loadExistingEntriesForImport(
	ctx context.Context,
	tx pgx.Tx,
	memoryID string,
	candidates []memoryinterchange.Candidate,
) (map[string]memoryinterchange.ExistingEntry, map[string]memoryinterchange.ExistingEntry, error) {
	existingByExternalKey := map[string]memoryinterchange.ExistingEntry{}
	externalKeys := make([]string, 0)
	seenExternal := map[string]struct{}{}
	for _, candidate := range candidates {
		if candidate.ExternalKey == nil || strings.TrimSpace(*candidate.ExternalKey) == "" {
			continue
		}
		key := *candidate.ExternalKey
		if _, ok := seenExternal[key]; ok {
			continue
		}
		seenExternal[key] = struct{}{}
		externalKeys = append(externalKeys, key)
	}
	keyLocales := map[string]string{}
	for start := 0; start < len(externalKeys); start += memoryImportLookupBatchSize {
		end := start + memoryImportLookupBatchSize
		if end > len(externalKeys) {
			end = len(externalKeys)
		}
		batch := externalKeys[start:end]
		rows, err := tx.Query(ctx, `select id::text, external_key, target_locale from memory_entries where memory_id=$1 and external_key = any($2::text[])`, memoryID, batch)
		if err != nil {
			return nil, nil, err
		}
		for rows.Next() {
			var id, targetLocale string
			var externalKey *string
			if err := rows.Scan(&id, &externalKey, &targetLocale); err != nil {
				rows.Close()
				return nil, nil, err
			}
			if externalKey != nil && strings.TrimSpace(*externalKey) != "" {
				existingByExternalKey[*externalKey] = memoryinterchange.ExistingEntry{ID: id, ExternalKey: externalKey}
				keyLocales[*externalKey] = targetLocale
			}
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, nil, err
		}
	}

	for i, candidate := range candidates {
		if candidate.ExternalKey == nil {
			continue
		}
		if locale, ok := keyLocales[*candidate.ExternalKey]; ok && locale != candidate.TargetLocale {
			candidates[i].ExternalKey = nil
		}
	}

	existingBySourceKey := map[string]memoryinterchange.ExistingEntry{}
	unresolved := make([]memoryinterchange.Candidate, 0, len(candidates))
	for _, candidate := range candidates {
		if candidate.ExternalKey != nil && *candidate.ExternalKey != "" {
			if _, ok := existingByExternalKey[*candidate.ExternalKey]; ok {
				continue
			}
		}
		unresolved = append(unresolved, candidate)
	}
	for start := 0; start < len(unresolved); start += memoryImportLookupBatchSize {
		end := start + memoryImportLookupBatchSize
		if end > len(unresolved) {
			end = len(unresolved)
		}
		batch := unresolved[start:end]
		sourceLocales := make([]string, 0, len(batch))
		targetLocales := make([]string, 0, len(batch))
		normalizedTexts := make([]string, 0, len(batch))
		contextKeys := make([]string, 0, len(batch))
		wanted := map[string]struct{}{}
		for _, candidate := range batch {
			sourceLocales = append(sourceLocales, candidate.SourceLocale)
			targetLocales = append(targetLocales, candidate.TargetLocale)
			normalized := memoryinterchange.NormalizeSourceText(candidate.SourceText)
			normalizedTexts = append(normalizedTexts, normalized)
			contextKeys = append(contextKeys, memoryinterchange.CandidateContextKey(candidate))
			wanted[memoryinterchange.CandidateLookupKey(candidate)] = struct{}{}
		}
		if len(sourceLocales) == 0 {
			continue
		}
		rows, err := tx.Query(ctx, `
			select id::text, source_locale, target_locale, normalized_source_text, context_key, external_key, target_text
			from memory_entries
			where memory_id=$1
			  and source_locale = any($2::text[])
			  and target_locale = any($3::text[])
			  and normalized_source_text = any($4::text[])
			  and context_key = any($5::text[])`,
			memoryID, sourceLocales, targetLocales, normalizedTexts, contextKeys,
		)
		if err != nil {
			return nil, nil, err
		}
		for rows.Next() {
			var id, sourceLocale, targetLocale, normalizedSourceText, contextKey, targetText string
			var externalKey *string
			if err := rows.Scan(&id, &sourceLocale, &targetLocale, &normalizedSourceText, &contextKey, &externalKey, &targetText); err != nil {
				rows.Close()
				return nil, nil, err
			}
			key := memoryinterchange.EntryLookupKey(sourceLocale, targetLocale, normalizedSourceText, contextKey)
			if _, ok := wanted[key]; ok {
				existingBySourceKey[key] = memoryinterchange.ExistingEntry{ID: id, ExternalKey: externalKey, TargetText: targetText}
			}
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, nil, err
		}
	}

	return existingByExternalKey, existingBySourceKey, nil
}

func applyPlannedMemoryImport(
	ctx context.Context,
	tx pgx.Tx,
	memoryID string,
	attemptID string,
	userID *string,
	planned []memoryinterchange.PlannedImport,
	options memoryinterchange.ImportOptions,
) (created, updated, variantCreated, skipped int, err error) {
	for _, item := range planned {
		switch item.Action {
		case memoryinterchange.ImportActionSkip:
			skipped++
		case memoryinterchange.ImportActionCreate, memoryinterchange.ImportActionVariant:
			candidate := item.Candidate
			normalized := memoryinterchange.NormalizeSourceText(candidate.SourceText)
			var entryID string
			var inserted bool
			// review_status is always explicit: the column default (approved) must not apply to
			// imported text.
			insertErr := tx.QueryRow(ctx, `
				insert into memory_entries (
					memory_id, source_locale, target_locale, source_text, normalized_source_text,
					target_text, match_score, provenance, created_by_user_id, import_batch_id, external_key,
					review_status, reviewed_by_user_id, reviewed_at, metadata
				) values ($1,$2,$3,$4,$5,$6,$7,'import',$8,$9,$10,$11,
					case when $11='approved' then $8::uuid end, case when $11='approved' then now() end, $12::jsonb)
				on conflict (memory_id, source_locale, target_locale, normalized_source_text, context_key) do nothing
				returning id::text, true`,
				memoryID, candidate.SourceLocale, candidate.TargetLocale, candidate.SourceText, normalized,
				candidate.TargetText, candidate.MatchScore, userID, attemptID, candidate.ExternalKey,
				options.StatusFor(candidate), memoryinterchange.ImportMetadataJSON(candidate),
			).Scan(&entryID, &inserted)
			if insertErr == pgx.ErrNoRows {
				skipped++
				continue
			}
			if insertErr != nil {
				return created, updated, variantCreated, skipped, insertErr
			}
			if item.Action == memoryinterchange.ImportActionVariant {
				variantCreated++
			} else {
				created++
			}
			if err := recordMemoryImportEntryEvent(ctx, tx, entryID, memoryID, userID, 1, "created"); err != nil {
				return created, updated, variantCreated, skipped, err
			}
		case memoryinterchange.ImportActionUpdate:
			if item.ExistingID == "" {
				skipped++
				continue
			}
			if err := beginMemoryImportItemSavepoint(ctx, tx); err != nil {
				return created, updated, variantCreated, skipped, err
			}
			candidate := item.Candidate
			normalized := memoryinterchange.NormalizeSourceText(candidate.SourceText)
			var version int
			if err := tx.QueryRow(ctx, `select version from memory_entries where id=$1 and memory_id=$2`, item.ExistingID, memoryID).Scan(&version); err != nil {
				if err == pgx.ErrNoRows {
					if rollbackErr := rollbackMemoryImportItemSavepoint(ctx, tx); rollbackErr != nil {
						return created, updated, variantCreated, skipped, rollbackErr
					}
					skipped++
					continue
				}
				return created, updated, variantCreated, skipped, err
			}
			nextVersion := version + 1
			// The new text has not been reviewed, so the status is reset to the import's status
			// rather than kept: a rejected entry must not stay rejected with different text, and an
			// approved one must not stay approved.
			tag, updateErr := tx.Exec(ctx, `
				update memory_entries
				set source_locale=$3, target_locale=$4, source_text=$5, normalized_source_text=$6,
				    target_text=$7, match_score=$8, provenance='import', modified_by_user_id=$9,
				    import_batch_id=$10, external_key=coalesce($11, external_key), version=$12, updated_at=now(),
				    review_status=$14,
				    reviewed_by_user_id=case when $14='approved' then $9::uuid end,
				    reviewed_at=case when $14='approved' then now() end,
				    metadata=coalesce(metadata, '{}'::jsonb) || $15::jsonb
				where id=$1 and memory_id=$2 and version=$13`,
				item.ExistingID, memoryID, candidate.SourceLocale, candidate.TargetLocale, candidate.SourceText, normalized,
				candidate.TargetText, candidate.MatchScore, userID, attemptID, candidate.ExternalKey, nextVersion, version,
				options.StatusFor(candidate), memoryinterchange.ImportMetadataJSON(candidate),
			)
			if updateErr != nil {
				if rollbackErr := rollbackMemoryImportItemSavepoint(ctx, tx); rollbackErr != nil {
					return created, updated, variantCreated, skipped, rollbackErr
				}
				if isUniqueViolation(updateErr) {
					skipped++
					continue
				}
				return created, updated, variantCreated, skipped, updateErr
			}
			if tag.RowsAffected() == 0 {
				if rollbackErr := rollbackMemoryImportItemSavepoint(ctx, tx); rollbackErr != nil {
					return created, updated, variantCreated, skipped, rollbackErr
				}
				skipped++
				continue
			}
			if err := recordMemoryImportEntryEvent(ctx, tx, item.ExistingID, memoryID, userID, nextVersion, "updated"); err != nil {
				if rollbackErr := rollbackMemoryImportItemSavepoint(ctx, tx); rollbackErr != nil {
					return created, updated, variantCreated, skipped, rollbackErr
				}
				return created, updated, variantCreated, skipped, err
			}
			if err := releaseMemoryImportItemSavepoint(ctx, tx); err != nil {
				return created, updated, variantCreated, skipped, err
			}
			updated++
		}
	}
	return created, updated, variantCreated, skipped, nil
}

func beginMemoryImportItemSavepoint(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, "savepoint "+memoryImportApplyItemSavepoint)
	return err
}

func rollbackMemoryImportItemSavepoint(ctx context.Context, tx pgx.Tx) error {
	if _, err := tx.Exec(ctx, "rollback to savepoint "+memoryImportApplyItemSavepoint); err != nil {
		return err
	}
	return releaseMemoryImportItemSavepoint(ctx, tx)
}

func releaseMemoryImportItemSavepoint(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, "release savepoint "+memoryImportApplyItemSavepoint)
	return err
}

func recordMemoryImportEntryEvent(ctx context.Context, tx pgx.Tx, entryID, memoryID string, userID *string, version int, eventType string) error {
	if _, err := tx.Exec(ctx, "savepoint memory_import_entry_event"); err != nil {
		return err
	}
	attributes, _ := json.Marshal(map[string]any{"provenance": "import"})
	_, err := tx.Exec(ctx, `
		insert into memory_entry_events (
			memory_entry_id, memory_id, event_type, actor_kind, actor_user_id, version, changed_fields, attributes
		) values ($1,$2,$3,'import',$4,$5,'["sourceLocale","targetLocale","sourceText","targetText","matchScore","provenance","externalKey","reviewStatus","metadata"]'::jsonb,$6::jsonb)`,
		entryID, memoryID, eventType, userID, version, attributes,
	)
	if err != nil {
		if _, rollbackErr := tx.Exec(ctx, "rollback to savepoint memory_import_entry_event"); rollbackErr != nil {
			return rollbackErr
		}
		if isUndefinedRelation(err) {
			return nil
		}
		return err
	}
	_, err = tx.Exec(ctx, "release savepoint memory_import_entry_event")
	return err
}

func isUndefinedRelation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "42P01"
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
