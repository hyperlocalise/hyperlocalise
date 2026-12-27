package main

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/contenteditor"
	"github.com/jackc/pgx/v5"
)

const (
	// editorCatNearbyStringsMax matches the other per-page lookups of the editor grid, so one page
	// of rows costs one request.
	editorCatNearbyStringsMax = 50
	// editorCatNearbyPerSide is how many strings are read before a string, and how many after it.
	editorCatNearbyPerSide = 2
)

type editorCatNearbyStringsBody struct {
	SourcePath        string   `json:"sourcePath"`
	TargetLocale      string   `json:"targetLocale"`
	ExternalStringIDs []string `json:"externalStringIds"`
}

// editorCatNearbyString is a string shown for context beside one the reader asked for. It is only
// to be read, so it leaves out what an editable row needs.
type editorCatNearbyString struct {
	ExternalStringID string `json:"externalStringId"`
	Key              string `json:"key"`
	SourceText       string `json:"sourceText"`
	TargetText       string `json:"targetText"`
	// TargetStatus is untranslated, translated or approved, as in the queue.
	TargetStatus string `json:"targetStatus"`
	IsHidden     bool   `json:"isHidden,omitempty"`
}

// editorCatStringNeighbours names the strings around one string, in the order of its file.
type editorCatStringNeighbours struct {
	ExternalStringID string   `json:"externalStringId"`
	Before           []string `json:"before"`
	After            []string `json:"after"`
}

// editorCatNearbyStringsSQL reads the neighbours of the requested strings ($3) in file order, as
// (string_id, is_after, neighbour). $4 is the language, $5 the file, or empty for all files, and $6
// the branch a person here through a task is held to, or empty.
//
// The strings are the ones an unfiltered queue lists. Strings whose format reports no position come
// last in a file, by key. Each part of the order is its own range of the (file, position, key, id)
// index, so a read stops after a few rows however large the file is.
var editorCatNearbyStringsSQL = func() string {
	listed := `k.repository_source_file_id = q.file_id and k.hidden_by_sync_at is null and ` +
		editorCatExcludeCalloutFenceSQL("k") + ` and ` + pluralFormAppliesSQL("k", "$4::text")
	perSide := strconv.Itoa(editorCatNearbyPerSide)
	part := func(where, order string) string {
		return `(select k.id, k.key, k.source_text, k.is_hidden, k.position
                from project_translation_keys k
                where ` + listed + ` and ` + where + `
                order by ` + order + ` limit ` + perSide + `)`
	}
	side := func(isAfter, order string, parts ...string) string {
		var sql strings.Builder
		sql.WriteString(`
            select q.id as string_id, ` + isAfter + ` as is_after, n.*,
                row_number() over (partition by q.id order by ` + order + `) as distance
            from requested q
            cross join lateral (
                select * from (` + parts[0])
		for _, next := range parts[1:] {
			sql.WriteString(` union all ` + next)
		}
		return sql.String() + `) k order by ` + order + ` limit ` + perSide + `
            ) k
            cross join lateral (select k.id as neighbour_id, k.key, k.source_text, k.is_hidden, k.position) n`
	}
	const (
		forward  = `k.position, k.key, k.id`
		backward = `k.position desc nulls first, k.key desc, k.id desc`
	)
	return `
        with requested as materialized (
            select t.id, t.repository_source_file_id as file_id, t.position, t.key
            from project_translation_keys t
            join repository_source_files f on f.id = t.repository_source_file_id
                and f.organization_id = t.organization_id and f.project_id = t.project_id
            where t.id = any($3::uuid[]) and t.organization_id = $1 and t.project_id = $2
              and ($5 = '' or f.source_path = $5)
              and ($6 = '' or f.branch_name = $6)
        ), nearby as (` +
		side("false", backward,
			part(`(k.position, k.key, k.id) < (q.position, q.key, q.id)`, backward),
			part(`q.position is null and k.position is null and (k.key, k.id) < (q.key, q.id)`, `k.key desc, k.id desc`),
			part(`q.position is null and k.position is not null`, `k.position desc, k.key desc, k.id desc`)) +
		`
            union all` +
		side("true", forward,
			part(`(k.position, k.key, k.id) > (q.position, q.key, q.id)`, forward),
			part(`k.position is null and q.position is not null`, `k.key, k.id`),
			part(`q.position is null and k.position is null and (k.key, k.id) > (q.key, q.id)`, `k.key, k.id`)) + `
        )
        select n.string_id::text, n.is_after, n.neighbour_id::text, n.key, n.source_text, n.is_hidden,
               coalesce(t.text, ''), trim(coalesce(t.text, '')) <> '', coalesce(t.status = 'approved', false)
        from nearby n
        left join project_translations t on t.translation_key_id = n.neighbour_id
            and t.organization_id = $1 and t.project_id = $2 and t.target_locale = $4
        order by n.string_id, n.is_after, case when n.is_after then n.distance else -n.distance end`
}()

// editorCatNearbyStringsPlanSQL holds the statement, for its transaction, to the index in file order.
// Before the table's statistics catch up with a large import, PostgreSQL takes the file for a small
// one, and would read and sort all of it for each string.
const editorCatNearbyStringsPlanSQL = `select set_config('enable_seqscan', 'off', true),
    set_config('enable_bitmapscan', 'off', true), set_config('enable_sort', 'off', true),
    set_config('enable_incremental_sort', 'off', true)`

// loadNearbyStrings serves `POST .../queue/nearby`: the strings just before and after each string on
// a page of the editor grid, so a filtered list can show them for context. They are apart from the
// queue, whose rows, counts and pages stay as they are. A string near two others is sent once. Ids
// that are no string of the file are left out.
func (api *editorCatAPI) loadNearbyStrings(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatNearbyStringsBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath, targetLocale := trimEditorCat(body.SourcePath), trimEditorCat(body.TargetLocale)
	if sourcePath == "" || len(sourcePath) > 2048 || targetLocale == "" || len(targetLocale) > 32 ||
		len(body.ExternalStringIDs) == 0 || len(body.ExternalStringIDs) > editorCatNearbyStringsMax {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	ids := make([]string, 0, len(body.ExternalStringIDs))
	for _, id := range body.ExternalStringIDs {
		// Whole files, such as images, have rows too, and other ids name no string.
		if parsed, err := uuid.Parse(id); err == nil {
			ids = append(ids, parsed.String())
		}
	}
	if contenteditor.IsAllFiles(sourcePath) {
		sourcePath = ""
	}
	branch := ""
	if actor.TaskScope != nil {
		branch = actor.Branch
	}
	tx, err := api.beginQueueRead(r.Context())
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, err := tx.Exec(r.Context(), editorCatNearbyStringsPlanSQL); err != nil {
		return nil, 0, err
	}
	rows, err := tx.Query(r.Context(), editorCatNearbyStringsSQL, actor.OrganizationID, project.ID, ids, targetLocale, sourcePath, branch)
	if err != nil {
		return nil, 0, err
	}
	nearby := []editorCatNearbyString{}
	neighbours := []editorCatStringNeighbours{}
	sent := map[string]bool{}
	var stringID string
	var isAfter, translated, approved bool
	var row editorCatNearbyString
	_, err = pgx.ForEachRow(rows, []any{
		&stringID, &isAfter, &row.ExternalStringID, &row.Key, &row.SourceText,
		&row.IsHidden, &row.TargetText, &translated, &approved,
	}, func() error {
		if last := len(neighbours) - 1; last < 0 || neighbours[last].ExternalStringID != stringID {
			neighbours = append(neighbours, editorCatStringNeighbours{ExternalStringID: stringID, Before: []string{}, After: []string{}})
		}
		around := &neighbours[len(neighbours)-1]
		if isAfter {
			around.After = append(around.After, row.ExternalStringID)
		} else {
			around.Before = append(around.Before, row.ExternalStringID)
		}
		if !sent[row.ExternalStringID] {
			sent[row.ExternalStringID] = true
			row.TargetStatus = editorCatTargetStatus(translated, approved)
			nearby = append(nearby, row)
		}
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	noteRequest(r, "strings", len(ids), "nearby", len(nearby))
	return map[string]any{"nearby": nearby, "strings": neighbours}, http.StatusOK, nil
}
