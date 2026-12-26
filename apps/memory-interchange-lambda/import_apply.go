package main

import (
	"context"
	"errors"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const memoryImportLookupBatchSize = 2000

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
		// A join, unlike "= any", stays fast when the planner's statistics are older than the memory's
		// entries: it never compares every entry with every key.
		rows, err := tx.Query(ctx, `
			select e.id::text, e.external_key, e.target_locale, e.source_locale, e.source_text, e.target_text, e.review_status
			from unnest($2::text[]) as k(external_key)
			join memory_entries e on e.memory_id=$1 and e.external_key=k.external_key`, memoryID, batch)
		if err != nil {
			return nil, nil, err
		}
		for rows.Next() {
			var entry memoryinterchange.ExistingEntry
			var targetLocale string
			if err := rows.Scan(&entry.ID, &entry.ExternalKey, &targetLocale, &entry.SourceLocale, &entry.SourceText, &entry.TargetText, &entry.ReviewStatus); err != nil {
				rows.Close()
				return nil, nil, err
			}
			if key := entry.ExternalKey; key != nil && strings.TrimSpace(*key) != "" {
				existingByExternalKey[*key] = entry
				keyLocales[*key] = targetLocale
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
		for _, candidate := range batch {
			sourceLocales = append(sourceLocales, candidate.SourceLocale)
			targetLocales = append(targetLocales, candidate.TargetLocale)
			normalized := memoryinterchange.NormalizeSourceText(candidate.SourceText)
			normalizedTexts = append(normalizedTexts, normalized)
			contextKeys = append(contextKeys, memoryinterchange.CandidateContextKey(candidate))
		}
		if len(sourceLocales) == 0 {
			continue
		}
		rows, err := tx.Query(ctx, `
			select e.id::text, e.source_locale, e.target_locale, e.normalized_source_text, e.context_key, e.external_key, e.source_text, e.target_text, e.review_status
			from unnest($2::text[], $3::text[], $4::text[], $5::text[]) as c(source_locale, target_locale, normalized_source_text, context_key)
			join memory_entries e on e.memory_id=$1
			  and e.source_locale=c.source_locale
			  and e.target_locale=c.target_locale
			  and e.normalized_source_text=c.normalized_source_text
			  and e.context_key=c.context_key`,
			memoryID, sourceLocales, targetLocales, normalizedTexts, contextKeys,
		)
		if err != nil {
			return nil, nil, err
		}
		for rows.Next() {
			var entry memoryinterchange.ExistingEntry
			var targetLocale, normalizedSourceText, contextKey string
			if err := rows.Scan(&entry.ID, &entry.SourceLocale, &targetLocale, &normalizedSourceText, &contextKey, &entry.ExternalKey, &entry.SourceText, &entry.TargetText, &entry.ReviewStatus); err != nil {
				rows.Close()
				return nil, nil, err
			}
			key := memoryinterchange.EntryLookupKey(entry.SourceLocale, targetLocale, normalizedSourceText, contextKey)
			existingBySourceKey[key] = entry
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, nil, err
		}
	}

	return existingByExternalKey, existingBySourceKey, nil
}

func isUndefinedRelation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "42P01"
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
