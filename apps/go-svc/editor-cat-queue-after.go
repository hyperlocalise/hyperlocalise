package main

import (
	"context"
	"errors"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// editorCatRowsReadAhead is how many strings after a page a search or filter is checked against to
// find the next one: a few, and more when those hold less than a page of matches. A list with fewer
// matches still is read by offset.
var editorCatRowsReadAhead = []int{1_000, 10_000}

// parseEditorCatAfterID reads the string a page follows. Rows without a string of their own, such as
// a whole file's, have other IDs: those pages are read by offset.
func parseEditorCatAfterID(value string) pgtype.UUID {
	var id pgtype.UUID
	if err := id.Scan(trimEditorCat(value)); err != nil {
		return pgtype.UUID{}
	}
	return id
}

// editorCatQueueReadsAfter reports whether a page can start at a string's place in the files. The
// first page never does, because it counts the list.
func editorCatQueueReadsAfter(query editorCatQueueQuery) bool {
	return query.afterID.Valid && query.offset > 0 && query.queueSort == "file_order" && !query.grouped
}

// editorCatPlace is where a string is in the files.
type editorCatPlace struct {
	id         pgtype.UUID
	fileID     string
	sourcePath string
	// position is nil for a string whose format reports none. Those come last in their file.
	position *int
	key      string
}

// pageAfter finds the strings of the page that follows query.afterID, and one more when the list goes
// on. Reading by offset instead goes over the whole list for each page: a search or a filter is
// checked against every string of the project.
//
// The string is not required to match the search or filter still: a translated string leaves the
// untranslated list, and the page after it is the same.
//
// It returns false when the page has to be read by offset: the string is gone, or matches are too
// few to find a page of them nearby.
func (api *editorCatAPI) pageAfter(ctx context.Context, tx pgx.Tx, actor editorCatActor, project editorCatProject, query editorCatQueueQuery, sourceFileID *string, includeSourcePath bool) ([]pgtype.UUID, editorCatQueueScope, bool, error) {
	var none editorCatQueueScope
	place, found, err := findEditorCatPlace(ctx, tx, actor, project, query, sourceFileID)
	if err != nil || !found {
		return nil, none, false, err
	}
	pageRows := query.limit + 1
	files := editorCatQueueFilesSQL(actor, project, query, sourceFileID, includeSourcePath)
	files.where, files.args = files.ownStringsSQL(query.targetLocale)
	if !editorCatQueueIsFiltered(query) {
		page, err := editorCatStringsAfter(ctx, tx, place, files, includeSourcePath, pageRows)
		if err != nil {
			return nil, none, false, err
		}
		return page, editorCatQueueScopeSQL(actor, project, query, sourceFileID, includeSourcePath, nil), true, nil
	}
	for _, readRows := range editorCatRowsReadAhead {
		if query.nearby, err = editorCatStringsAfter(ctx, tx, place, files, includeSourcePath, readRows); err != nil {
			return nil, none, false, err
		}
		scope, err := api.queueScope(ctx, tx, actor, project, query, sourceFileID, includeSourcePath)
		if err != nil {
			return nil, none, false, err
		}
		args := append([]any(nil), scope.args...)
		order := editorCatQueueOrderSQL(query, includeSourcePath, &args)
		args = append(args, query.nearby, pageRows)
		rows, err := tx.Query(ctx, `
            select k.id
            from project_translation_keys k`+scope.join+scope.filterJoin+`
            where k.id = any($`+strconv.Itoa(len(args)-1)+`::uuid[]) and `+scope.where+`
            order by `+order.by()+`
            limit $`+strconv.Itoa(len(args)), args...)
		if err != nil {
			return nil, none, false, err
		}
		page, err := pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
		if err != nil {
			return nil, none, false, err
		}
		reachedEnd := len(query.nearby) < readRows
		if reachedEnd || len(page) == pageRows {
			return page, scope, true, nil
		}
	}
	return nil, none, false, nil
}

// findEditorCatPlace returns false when query.afterID is not a string of the queue's file or branch.
func findEditorCatPlace(ctx context.Context, tx pgx.Tx, actor editorCatActor, project editorCatProject, query editorCatQueueQuery, sourceFileID *string) (editorCatPlace, bool, error) {
	place := editorCatPlace{id: query.afterID}
	var branch string
	err := tx.QueryRow(ctx, `
        select f.id::text, f.source_path, k.branch_name, k.position, k.key
        from project_translation_keys k
        inner join repository_source_files f on f.id = k.repository_source_file_id
        where k.organization_id=$1 and k.project_id=$2 and k.id=$3`,
		actor.OrganizationID, project.ID, query.afterID).Scan(&place.fileID, &place.sourcePath, &branch, &place.position, &place.key)
	if errors.Is(err, pgx.ErrNoRows) {
		return place, false, nil
	}
	if err != nil {
		return place, false, err
	}
	if sourceFileID != nil {
		return place, place.fileID == *sourceFileID, nil
	}
	return place, branch == query.branch, nil
}

// editorCatStringsAfter returns up to limit strings of the files that follow a place, in file order.
func editorCatStringsAfter(ctx context.Context, tx pgx.Tx, place editorCatPlace, files editorCatQueueFiles, includeSourcePath bool, limit int) ([]pgtype.UUID, error) {
	args := append([]any(nil), files.args...)
	bind := func(value any) string {
		args = append(args, value)
		return `$` + strconv.Itoa(len(args))
	}
	fileN, keyN, idN, limitN := bind(place.fileID), bind(place.key), bind(place.id), bind(limit)
	// The strings without a position are another range of the file's index.
	restOfFile := func(part int, condition string) string {
		return `(
                select k.id, ` + strconv.Itoa(part) + ` as part, null::text as source_path, k.position, k.key
                from project_translation_keys k` + files.join + `
                where k.repository_source_file_id = ` + fileN + ` and ` + condition + ` and ` + files.where + `
                order by k.position, k.key, k.id
                limit ` + limitN + `
            )`
	}
	afterKey := `(k.key, k.id) > (` + keyN + `, ` + idN + `)`
	var ranges string
	if place.position == nil {
		ranges = restOfFile(1, `k.position is null and `+afterKey)
	} else {
		positionN := bind(*place.position)
		ranges = restOfFile(1, `k.position >= `+positionN+` and (k.position > `+positionN+` or `+afterKey+`)`) +
			` union all ` + restOfFile(2, `k.position is null`)
	}
	if includeSourcePath {
		// As in listKeys: files in path order, each read through its index, up to the last row needed.
		ranges += ` union all (
                select k.id, 3 as part, f.source_path, k.position, k.key
                from (
                    select f.id, f.source_path, f.is_hidden
                    from repository_source_files f
                    where f.organization_id=$1 and f.project_id=$2 and f.source_path > ` + bind(place.sourcePath) + `
                    order by f.source_path
                    offset 0
                ) f
                cross join lateral (
                    select k.id, k.position, k.key
                    from project_translation_keys k
                    where k.repository_source_file_id = f.id and ` + files.where + `
                    order by k.position, k.key, k.id
                ) k
                order by f.source_path, k.position, k.key, k.id
                limit ` + limitN + `
            )`
	}
	rows, err := tx.Query(ctx, `
        select id
        from (`+ranges+`) ranges
        order by part, source_path, position, key, id
        limit `+limitN, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
}
