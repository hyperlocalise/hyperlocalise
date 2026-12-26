package main

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"
)

// editorCatNextUntranslated is the first untranslated string at or after an offset of a queue.
type editorCatNextUntranslated struct {
	ExternalStringID string `json:"externalStringId"`
	// Position is the string's zero-based place in the queue, counted as the queue's offset is.
	Position int `json:"position"`
}

// getNextUntranslated finds the next untranslated string of a queue without reading its pages.
// It takes the queue's own parameters: offset is where to start looking, and limit has no use.
// The answer is null when no string from there on is untranslated.
func (api *editorCatAPI) getNextUntranslated(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query, err := parseEditorCatQueueQuery(r.URL.Query())
	if err != nil {
		return nil, 0, err
	}
	noteRequest(r,
		"queue_kind", editorCatQueueKind(query.sourcePath),
		"target_locale", query.targetLocale,
		"queue_filter", query.queueFilter,
		"queue_sort", query.queueSort,
		"offset", query.offset,
		"has_search", query.search != "",
		"grouped", query.grouped,
	)
	next, err := api.findNextUntranslated(r, actor, project, query)
	if err != nil {
		return nil, 0, err
	}
	noteRequest(r, "found", next != nil)
	return map[string]any{"nextUntranslated": next}, 200, nil
}

func (api *editorCatAPI) findNextUntranslated(r *http.Request, actor editorCatActor, project editorCatProject, query editorCatQueueQuery) (*editorCatNextUntranslated, error) {
	allFiles := isEditorCatAllFiles(query.sourcePath)
	var sourceFileID *string
	if !allFiles {
		if isEditorCatBinaryWholeFile(query.sourcePath) && !isEditorCatOffice(query.sourcePath) {
			// An image or a video is a queue of one row: nothing comes after it.
			return nil, nil
		}
		id, err := api.sourceFileID(r, actor, project, query.sourcePath)
		if err != nil {
			return nil, err
		}
		sourceFileID = &id
	}
	tx, err := api.beginQueueRead(r.Context())
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	scope, err := api.queueScope(r.Context(), tx, actor, project, query, sourceFileID, allFiles)
	if err != nil {
		return nil, err
	}
	if query.textCollation, err = editorCatQueueTextCollation(r.Context(), tx, project, query); err != nil {
		return nil, err
	}
	sql, args := editorCatNextUntranslatedSQL(scope, query, allFiles)
	var next editorCatNextUntranslated
	err = tx.QueryRow(r.Context(), sql, args...).Scan(&next.ExternalStringID, &next.Position)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &next, nil
}

// editorCatNextUntranslatedSQL numbers the queue's rows in the order listKeys pages through
// them, then takes the first untranslated one from the offset on. Hidden strings are not work
// for a translator, so they count as rows but are never the answer. A grouped row is
// untranslated while any of its occurrences is, as its groupStatus says.
func editorCatNextUntranslatedSQL(scope editorCatQueueScope, query editorCatQueueQuery, includeSourcePath bool) (string, []any) {
	args := append([]any(nil), scope.args...)
	order := editorCatQueueOrderSQL(query, includeSourcePath, &args)
	args = append(args, query.targetLocale)
	localeN := len(args)
	args = append(args, query.offset)
	offsetN := strconv.Itoa(len(args))
	untranslated := `not exists (select 1 from project_translations t where ` +
		editorCatTranslationMatchSQL(1, 2, localeN) + ` and trim(t.text) != '')`

	if query.grouped {
		return `
        with matched as (` + editorCatGroupedMatchSQL(scope, order, localeN, false) + `
        ), untranslated_groups as (
            select distinct ` + editorCatGroupIdentitySQL("k") + ` as group_identity
            from project_translation_keys k` + scope.join + `
            where ` + scope.scopeWhere + ` and ` + untranslated + `
        )
        select k.id, k.position
        from (
            select id, is_hidden, group_identity, row_number() over (order by ` + order.byColumns() + `) - 1 as position
            from matched
            where group_rank = 1
        ) k
        where k.position >= $` + offsetN + ` and not k.is_hidden
            and k.group_identity in (select group_identity from untranslated_groups)
        order by k.position
        limit 1`, args
	}
	return `
        select k.id, k.position
        from (
            select k.id, k.is_hidden, row_number() over (order by ` + order.by() + `) - 1 as position
            from project_translation_keys k` + scope.join + scope.filterJoin + order.join + `
            where ` + scope.where + `
        ) k
        where k.position >= $` + offsetN + ` and not k.is_hidden and ` + untranslated + `
        order by k.position
        limit 1`, args
}
