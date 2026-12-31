package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/background"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

// Project and file progress add up translation_progress_counts: one row for each file with its
// source strings, and one for each file and language with what is translated and approved. Counting
// every translation instead takes seconds in a large project.
//
// The database marks a file, or one language of it, in the transaction that changes it (migration
// 0373), and a mark is never trusted away: a read takes the marks, the stored rows and the strings
// from one snapshot, leaves out the stored rows that are marked, and counts those files and
// languages again. So an answer is as exact as one counted from the translations. After the answer,
// recountProgress stores the new counts and deletes the marks it counted.

// progressRulesVersion names the rules that the stored counts were made with. Raise it when a
// change to nativeProgressKeysSQL, nativeTranslatedSQL, nativeApprovedSQL, plural_category_used or
// the word count makes old counts wrong: projects counted with other rules are counted again.
const progressRulesVersion = 1

// Past these, naming what to count costs more than it saves. More languages are counted as whole
// files, and more files as the whole project, which is what every request did before.
const (
	maxProgressScopeLocales = 5_000
	maxProgressScopeFiles   = 5_000
)

// progressScope is what has to be counted from the strings, because its stored count is missing or
// out of date.
type progressScope struct {
	// all is the whole project. Nothing stored is used.
	all bool
	// fileIDs are files whose source strings changed, in every language.
	fileIDs []pgtype.UUID
	// withoutFile is the strings that belong to no file, in every language.
	withoutFile bool
	// localeFileIDs and locales are pairs: files of which only that language changed.
	localeFileIDs []pgtype.UUID
	locales       []string
}

func (s progressScope) empty() bool {
	return !s.countsSource() && len(s.localeFileIDs) == 0
}

// countsSource is true when source strings are counted, so their word counts are needed.
func (s progressScope) countsSource() bool {
	return s.all || s.withoutFile || len(s.fileIDs) > 0
}

// sourceSQL limits keys k to the strings whose source is counted.
func (s progressScope) sourceSQL(args *progressArgs) string {
	if s.all {
		return ""
	}
	files := ` and (k.repository_source_file_id = any(` + args.add(s.fileIDs) + `::uuid[])`
	if s.withoutFile {
		files += ` or k.repository_source_file_id is null`
	}
	return files + `)`
}

// without leaves files out. An invalid ID stands for the strings without a file.
func (s progressScope) without(fileIDs []pgtype.UUID) progressScope {
	s.withoutFile = s.withoutFile && !slices.Contains(fileIDs, pgtype.UUID{})
	s.fileIDs = slices.DeleteFunc(slices.Clone(s.fileIDs), func(id pgtype.UUID) bool { return slices.Contains(fileIDs, id) })
	return s
}

// forLocales leaves out the changed languages that are not in locales.
func (s progressScope) forLocales(locales []string) progressScope {
	fileIDs, changed := s.localeFileIDs, s.locales
	s.localeFileIDs, s.locales = nil, nil
	for i, locale := range changed {
		if slices.Contains(locales, locale) {
			s.localeFileIDs = append(s.localeFileIDs, fileIDs[i])
			s.locales = append(s.locales, locale)
		}
	}
	return s
}

// loadProgressScope reads the marks of a branch, or of every branch when branch is empty.
func loadProgressScope(ctx context.Context, q dictionaryDB, projectID, branch string) (progressScope, error) {
	var counted bool
	if err := q.QueryRow(ctx, `
		select exists(select 1 from translation_progress_projects where project_id = $1 and rules_version = $2)`,
		projectID, progressRulesVersion).Scan(&counted); err != nil {
		return progressScope{}, fmt.Errorf("get stored progress state: %w", err)
	}
	if !counted {
		return progressScope{all: true}, nil
	}
	rows, err := q.Query(ctx, `
		select file_id, bool_or(target_locale is null),
			coalesce(array_agg(distinct target_locale) filter (where target_locale is not null), '{}')
		from translation_progress_marks
		where project_id = $1 and ($2 = '' or branch_name = $2)
		group by file_id`, projectID, branch)
	if err != nil {
		return progressScope{}, fmt.Errorf("list progress marks: %w", err)
	}
	defer rows.Close()
	var scope progressScope
	for rows.Next() {
		var fileID pgtype.UUID
		var source bool
		var locales []string
		if err := rows.Scan(&fileID, &source, &locales); err != nil {
			return progressScope{}, fmt.Errorf("scan progress mark: %w", err)
		}
		switch {
		case !fileID.Valid:
			scope.withoutFile = true
		case source || len(scope.locales)+len(locales) > maxProgressScopeLocales:
			scope.fileIDs = append(scope.fileIDs, fileID)
		default:
			for _, locale := range locales {
				scope.localeFileIDs = append(scope.localeFileIDs, fileID)
				scope.locales = append(scope.locales, locale)
			}
		}
	}
	if err := rows.Err(); err != nil {
		return progressScope{}, fmt.Errorf("list progress marks: %w", err)
	}
	if len(scope.fileIDs) > maxProgressScopeFiles {
		return progressScope{all: true}, nil
	}
	return scope, nil
}

// progressArgs numbers a query's arguments. $1 and $2 are the organization and the project, as
// nativeProgressKeysSQL expects.
type progressArgs struct{ values []any }

func (a *progressArgs) add(value any) string {
	a.values = append(a.values, value)
	return fmt.Sprintf("$%d", len(a.values))
}

// progressCountColumns are the columns of countedProgressSQL and storedProgressSQL, in order.
const progressCountColumns = `branch_name, file_id, target_locale, plural_category, phrases, words,
	translated_phrases, translated_words, approved_phrases, approved_words, last_activity_at`

// countedProgressSQL counts the strings and translations of a scope. An empty branch counts every
// branch, and nil locales count every language that has translations. The scope's changed languages
// are all counted, so a caller with locales narrows them first, with forLocales. pending holds the
// word counts that are not stored yet.
func countedProgressSQL(args *progressArgs, scope progressScope, branch string, locales []string, pending []nativeWordCount) string {
	countJoin, values := nativeWordCountJoinSQL(pending, branch, args.values)
	args.values = values
	keys := nativeProgressKeysSQL
	if branch != "" {
		keys += ` and k.branch_name = ` + args.add(branch)
	}
	translations := `t.organization_id = $1 and t.project_id = $2 and ` + pluralFormAppliesSQL("k", "t.target_locale")
	finished := func(from, scope string) string {
		return `
		select branch_name, file_id, target_locale, '' as plural_category, 0 as phrases, 0 as words,
			count(*) filter (where translated) as translated_phrases,
			coalesce(sum(words) filter (where translated), 0) as translated_words,
			count(*) filter (where approved) as approved_phrases,
			coalesce(sum(words) filter (where approved), 0) as approved_words,
			max(updated_at) as last_activity_at
		from (
			select k.branch_name, k.repository_source_file_id as file_id, t.target_locale, t.updated_at,
				` + nativeWordCountSQL + ` as words, ` + nativeTranslatedSQL + ` as translated, ` + nativeApprovedSQL + ` as approved
			from ` + from + countJoin + `
			where ` + keys + ` and ` + translations + scope + `
		) marked
		group by branch_name, file_id, target_locale`
	}

	var parts []string
	if scope.countsSource() {
		files := scope.sourceSQL(args)
		wanted := files
		if locales != nil {
			wanted += ` and t.target_locale = any(` + args.add(locales) + `::text[])`
		}
		parts = append(parts, `
		select k.branch_name, k.repository_source_file_id as file_id, '' as target_locale,
			case when k.plural_target_only then k.plural_category else '' end as plural_category,
			count(*) as phrases, coalesce(sum(`+nativeWordCountSQL+`), 0) as words,
			0 as translated_phrases, 0 as translated_words, 0 as approved_phrases, 0 as approved_words,
			null::timestamptz as last_activity_at
		from project_translation_keys k`+countJoin+`
		where `+keys+` and (not k.plural_target_only or k.plural_category is not null)`+files+`
		group by 1, 2, 4`,
			finished(`project_translation_keys k
			join project_translations t on t.translation_key_id = k.id`, wanted))
	}
	if len(scope.localeFileIDs) > 0 {
		// The join on changed.locales is enough for the answer, but Postgres may read each string's
		// translations in every language to check it. It looks up a plain list of languages in the
		// index. One row for each file keeps it from joining files and translations by language alone.
		changed := slices.Compact(slices.Sorted(slices.Values(scope.locales)))
		pairs := args.add(scope.localeFileIDs) + `::uuid[], ` + args.add(scope.locales) + `::text[]`
		parts = append(parts, finished(`(
				select file_id, array_agg(locale) as locales
				from unnest(`+pairs+`) as pair(file_id, locale)
				group by file_id
			) changed
			join project_translation_keys k on k.repository_source_file_id = changed.file_id
			join project_translations t on t.translation_key_id = k.id and t.target_locale = any(changed.locales)`,
			` and t.target_locale = any(`+args.add(changed)+`::text[])`))
	}
	return strings.Join(parts, `
		union all`)
}

// storedProgressSQL reads the stored counts of a branch that are up to date. It names $1, which it
// does not need, because Postgres refuses a query with an argument it has no type for.
func storedProgressSQL(args *progressArgs, scope progressScope, branch string, locales []string) string {
	query := `
		select ` + progressCountColumns + `
		from translation_progress_counts c
		where $1::uuid is not null and c.project_id = $2 and c.branch_name = ` + args.add(branch) + `
			and (c.target_locale = '' or c.target_locale = any(` + args.add(locales) + `::text[]))`
	if scope.withoutFile {
		query += ` and c.file_id is not null`
	}
	if len(scope.fileIDs) > 0 {
		// A row without a file has no answer here, and must stay.
		query += ` and (c.file_id = any(` + args.add(scope.fileIDs) + `::uuid[])) is not true`
	}
	if len(scope.localeFileIDs) > 0 {
		query += ` and not exists (
			select 1 from unnest(` + args.add(scope.localeFileIDs) + `::uuid[], ` + args.add(scope.locales) + `::text[]) as changed(file_id, locale)
			where changed.file_id = c.file_id and changed.locale = c.target_locale)`
	}
	return query
}

// readProgress runs a query over the up-to-date counts of a branch, for the given locales. query
// gets the SQL of the counts, with progressCountColumns, and the arguments to add its own to.
func (api *projectAPI) readProgress(
	ctx context.Context, organizationID, projectID, branch string, locales []string,
	query func(counts string, args *progressArgs) string, scan func(pgx.Rows) error,
) error {
	if locales == nil {
		locales = []string{}
	}
	var pending []nativeWordCount
	var scope progressScope
	// stored is false on a database without the tables of migration 0373. Everything is counted
	// there, as before, so this service and the migration can go out in either order.
	stored := true
	read := func() error {
		// The marks, the missing word counts and the counts must come from one snapshot. A save
		// between them would be in neither, or in both, or would clear a word count unseen.
		tx, err := api.pool.Begin(ctx)
		if err != nil {
			return fmt.Errorf("begin progress read: %w", err)
		}
		defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
		if _, err := tx.Exec(ctx, `set transaction isolation level repeatable read read only`); err != nil {
			return fmt.Errorf("begin progress read: %w", err)
		}
		scope = progressScope{all: true}
		if stored {
			if scope, err = loadProgressScope(ctx, tx, projectID, branch); err != nil {
				return err
			}
		}
		// The answer needs only the changes in its locales. recountProgress stores the others too.
		wanted := scope.forLocales(locales)
		// Storing a word count is a write, so startProgressSave does it after the answer.
		pending = nil
		if scope.countsSource() {
			if pending, err = countMissingNativeSourceWords(ctx, tx, organizationID, projectID, scope); err != nil {
				return err
			}
		}
		args := &progressArgs{values: []any{organizationID, projectID}}
		var parts []string
		if !wanted.all {
			parts = append(parts, storedProgressSQL(args, wanted, branch, locales))
		}
		if !wanted.empty() {
			parts = append(parts, countedProgressSQL(args, wanted, branch, locales, pending))
		}
		rows, err := tx.Query(ctx, query(strings.Join(parts, `
		union all`), args), args.values...)
		if err != nil {
			return fmt.Errorf("count native progress: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			if err := scan(rows); err != nil {
				return fmt.Errorf("scan native progress: %w", err)
			}
		}
		if err := rows.Err(); err != nil {
			return fmt.Errorf("count native progress: %w", err)
		}
		return nil
	}
	err := read()
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok && pgErr.Code == "42P01" {
		stored = false
		err = read()
	}
	if err != nil {
		return err
	}
	switch {
	case !stored:
		api.startProgressSave(ctx, projectID, pending, nil)
	case !scope.empty():
		api.startProgressSave(ctx, projectID, pending, func(ctx context.Context) error {
			return api.recountProgress(ctx, organizationID, projectID)
		})
	}
	return nil
}

// startProgressSave stores word counts in the background and then runs recount, when there is one,
// so the request does not wait. One save runs at a time, so saves never hold more than one of the pool's
// few connections. A save that is skipped or cut short loses nothing: the next progress read counts
// whatever is still missing.
func (api *projectAPI) startProgressSave(ctx context.Context, projectID string, pending []nativeWordCount, recount func(context.Context) error) {
	if (len(pending) == 0 && recount == nil) || !api.savingProgress.CompareAndSwap(false, true) {
		return
	}
	backgroundWork.Go(ctx, background.Task{
		Name: "native_progress_save", Timeout: nativeProgressSaveTimeout, LogAttrs: []any{"project_id", projectID},
	}, func(ctx context.Context) {
		defer api.savingProgress.Store(false)
		if _, err := api.saveNativeWordCounts(ctx, pending); err != nil {
			slog.WarnContext(ctx, "native_word_count_save_failed", "project_id", projectID, "keys", len(pending), "error", err)
			return
		}
		if recount == nil {
			return
		}
		err := recount(ctx)
		// Another task counted the same project at the same time. Its counts are as good.
		if err != nil && !isSerializationFailure(err) && !isUniqueViolation(err) {
			slog.WarnContext(ctx, "native_progress_save_failed", "project_id", projectID, "error", err)
		}
	})
}

// recountProgress stores the counts of what is marked, in every branch, and deletes the marks. A
// change that commits meanwhile is not in the snapshot, and neither is its mark, which stays.
func (api *projectAPI) recountProgress(ctx context.Context, organizationID, projectID string) error {
	return pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `set transaction isolation level repeatable read`); err != nil {
			return fmt.Errorf("begin progress count: %w", err)
		}
		var locked bool
		if err := tx.QueryRow(ctx, `select pg_try_advisory_xact_lock(hashtext('translation_progress'), hashtext($1))`, projectID).Scan(&locked); err != nil {
			return fmt.Errorf("lock progress counts: %w", err)
		}
		if !locked {
			return nil
		}
		scope, err := loadProgressScope(ctx, tx, projectID, "")
		if err != nil || scope.empty() {
			return err
		}
		uncounted, err := filesWithoutWordCounts(ctx, tx, organizationID, projectID, scope)
		if err != nil {
			return err
		}
		if len(uncounted) > 0 {
			// An import holds these strings. Their files keep their marks until the next read.
			if scope.all {
				return nil
			}
			scope = scope.without(uncounted)
			if scope.empty() {
				return nil
			}
		}

		if _, err := tx.Exec(ctx, `
			delete from translation_progress_counts c
			where c.project_id = $1 and ($2::bool or c.file_id = any($3::uuid[]) or ($4::bool and c.file_id is null)
				or (c.file_id, c.target_locale) in (select * from unnest($5::uuid[], $6::text[])))`,
			projectID, scope.all, scope.fileIDs, scope.withoutFile, scope.localeFileIDs, scope.locales); err != nil {
			return fmt.Errorf("delete old progress counts: %w", err)
		}
		insert := &progressArgs{values: []any{organizationID, projectID}}
		if _, err := tx.Exec(ctx, `
			insert into translation_progress_counts (project_id, `+progressCountColumns+`)
			select $2, `+progressCountColumns+` from (`+countedProgressSQL(insert, scope, "", nil, nil)+`
			) counted`, insert.values...); err != nil {
			return fmt.Errorf("store progress counts: %w", err)
		}
		if _, err := tx.Exec(ctx, `
			delete from translation_progress_marks m
			where m.project_id = $1 and ($2::bool or m.file_id = any($3::uuid[]) or ($4::bool and m.file_id is null)
				or m.file_id = any($5::uuid[]))`,
			projectID, scope.all, scope.fileIDs, scope.withoutFile, scope.localeFileIDs); err != nil {
			return fmt.Errorf("delete counted progress marks: %w", err)
		}
		if _, err := tx.Exec(ctx, `
			insert into translation_progress_projects (project_id, rules_version) values ($1, $2)
			on conflict (project_id) do update set rules_version = excluded.rules_version, counted_at = now()`,
			projectID, progressRulesVersion); err != nil {
			return fmt.Errorf("store progress state: %w", err)
		}
		return nil
	})
}

// filesWithoutWordCounts lists the files of a scope that have a string whose words are not counted.
// An invalid ID stands for the strings without a file.
func filesWithoutWordCounts(ctx context.Context, q dictionaryDB, organizationID, projectID string, scope progressScope) ([]pgtype.UUID, error) {
	if !scope.countsSource() {
		return nil, nil
	}
	args := &progressArgs{values: []any{organizationID, projectID}}
	rows, err := q.Query(ctx, `
		select distinct k.repository_source_file_id
		from project_translation_keys k
		where `+nativeProgressKeysSQL+` and k.source_word_count is null`+scope.sourceSQL(args), args.values...)
	if err != nil {
		return nil, fmt.Errorf("list files without word counts: %w", err)
	}
	files, err := pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
	if err != nil {
		return nil, fmt.Errorf("list files without word counts: %w", err)
	}
	return files, nil
}
