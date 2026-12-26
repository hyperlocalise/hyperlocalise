package main

import (
	"context"
	"fmt"
	"slices"
)

// largeListRows is the size from which a list is read in an index's order, so that a page needs
// only the rows up to it. Sorting a smaller list is quick, and the planner may expect a filter that
// matches few rows to match many.
const largeListRows = 10_000

// listStringsWhere returns the page at offset of the strings that match, by file, key and id.
// Strings outside any file come first.
func (s *postgresStore) listStringsWhere(ctx context.Context, where *sqlFilter, limit, offset int) ([]translationString, int, error) {
	total, err := s.countRows(ctx, `SELECT count(*) `+stringFrom+` WHERE `+where.sql(), where.args)
	if err != nil {
		return nil, 0, fmt.Errorf("count strings: %w", err)
	}
	if offset >= total {
		return []translationString{}, total, nil
	}
	if total < s.largeList() {
		pageSQL := where.page(limit, offset)
		items, err := s.queryStrings(ctx, `SELECT `+stringColumns+stringFrom+` WHERE `+where.sql()+`
			ORDER BY f.source_path ASC NULLS FIRST, k.key ASC, k.id ASC`+pageSQL, where.args)
		return items, total, err
	}
	outsideFiles, err := s.countRows(ctx, `SELECT count(*) `+stringFrom+` WHERE `+where.sql()+`
		AND k.repository_source_file_id IS NULL`, where.args)
	if err != nil {
		return nil, 0, fmt.Errorf("count strings outside files: %w", err)
	}
	items := []translationString{}
	if offset < outsideFiles {
		page := pageFromNearerEnd(outsideFiles, limit, offset)
		pageWhere := where.clone()
		pageSQL := pageWhere.page(page.limit, page.offset)
		rows, err := s.queryStrings(ctx, `SELECT `+stringColumns+stringFrom+` WHERE `+pageWhere.sql()+`
			AND k.repository_source_file_id IS NULL
			ORDER BY k.key`+page.direction+`, k.id`+page.direction+pageSQL, pageWhere.args)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, inListOrder(page, rows)...)
	}
	if inFiles := total - outsideFiles; offset+limit > outsideFiles && inFiles > 0 {
		skipped := max(offset-outsideFiles, 0)
		page := pageFromNearerEnd(inFiles, offset+limit-outsideFiles-skipped, skipped)
		pageWhere := where.clone()
		pageSQL := pageWhere.page(page.limit, page.offset)
		rows, err := s.queryStringsInFiles(ctx, pageWhere, page.direction, pageSQL, "")
		if err != nil {
			return nil, 0, err
		}
		items = append(items, inListOrder(page, rows)...)
	}
	return items, total, nil
}

// queryStringsInFiles reads a page of the strings in files, in direction. files is another condition
// on them.
func (s *postgresStore) queryStringsInFiles(ctx context.Context, where *sqlFilter, direction, pageSQL, files string) ([]translationString, error) {
	order := `ORDER BY f.source_path` + direction + `, k.key` + direction + `, k.id` + direction
	// Every string is in a file of its own project, and the files are far fewer to sort.
	// Only the page's own rows are read whole.
	return s.queryStrings(ctx, `SELECT `+stringColumns+`
		FROM (
			SELECT k.id
			FROM (
				SELECT id, source_path FROM repository_source_files
				WHERE organization_id = $1 AND project_id = $2`+files+`
				ORDER BY source_path`+direction+`
			) f
			CROSS JOIN LATERAL (
				SELECT k.id, k.key FROM project_translation_keys k
				WHERE k.repository_source_file_id = f.id AND `+where.sql()+`
				ORDER BY k.key`+direction+`, k.id`+direction+`
			) k
			`+order+pageSQL+`
		) page
		JOIN project_translation_keys k ON k.id = page.id
		JOIN repository_source_files f ON f.id = k.repository_source_file_id
		`+order, where.args)
}

// listStringsAfter returns the strings that follow the cursor's in listStringsWhere's order.
func (s *postgresStore) listStringsAfter(ctx context.Context, where *sqlFilter, limit int, cursor listCursor) ([]translationString, error) {
	where = where.clone()
	inFile := len(cursor.After) == 3
	key, id := where.arg(cursor.After[0]), where.arg(cursor.After[1])
	afterKey := fmt.Sprintf("(k.key, k.id) > (%s, %s::uuid)", key, id)
	if cursor.Total < s.largeList() {
		after := "(f.source_path IS NOT NULL OR " + afterKey + ")"
		if inFile {
			after = fmt.Sprintf("(f.source_path, k.key, k.id) > (%s, %s, %s::uuid)", where.arg(cursor.After[2]), key, id)
		}
		where.conditions = append(where.conditions, after)
		pageSQL := where.page(limit, 0)
		return s.queryStrings(ctx, `SELECT `+stringColumns+stringFrom+` WHERE `+where.sql()+`
			ORDER BY f.source_path ASC NULLS FIRST, k.key ASC, k.id ASC`+pageSQL, where.args)
	}
	if inFile {
		path := where.arg(cursor.After[2])
		where.conditions = append(where.conditions, "(f.source_path > "+path+" OR "+afterKey+")")
		return s.queryStringsInFiles(ctx, where, " ASC", where.page(limit, 0), " AND source_path >= "+path)
	}
	outside := where.clone()
	outside.conditions = append(outside.conditions, "k.repository_source_file_id IS NULL", afterKey)
	pageSQL := outside.page(limit, 0)
	items, err := s.queryStrings(ctx, `SELECT `+stringColumns+stringFrom+` WHERE `+outside.sql()+`
		ORDER BY k.key ASC, k.id ASC`+pageSQL, outside.args)
	if err != nil || len(items) == limit {
		return items, err
	}
	// The rest of the page is the first strings in files, which need no key.
	where.args = where.args[:len(where.args)-2]
	rows, err := s.queryStringsInFiles(ctx, where, " ASC", where.page(limit-len(items), 0), "")
	return append(items, rows...), err
}

func (s *postgresStore) queryStrings(ctx context.Context, query string, args []any) ([]translationString, error) {
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list strings: %w", err)
	}
	return collectRows(rows, scanString)
}

func (s *postgresStore) largeList() int {
	if s.largeListRows > 0 {
		return s.largeListRows
	}
	return largeListRows
}

// listPage is how to read a page of a list: direction is the ORDER BY direction of every column.
type listPage struct {
	limit, offset int
	direction     string
}

// pageFromNearerEnd counts the rows to skip from the end of the list when that is nearer, so that
// the last pages are as quick as the first.
func pageFromNearerEnd(total, limit, offset int) listPage {
	limit = max(min(limit, total-offset), 0)
	if fromEnd := total - offset - limit; fromEnd < offset {
		return listPage{limit: limit, offset: fromEnd, direction: " DESC"}
	}
	return listPage{limit: limit, offset: offset, direction: " ASC"}
}

// inListOrder puts the rows of a page that was read from the end in the list's order.
func inListOrder[T any](page listPage, rows []T) []T {
	if page.direction == " DESC" {
		slices.Reverse(rows)
	}
	return rows
}
