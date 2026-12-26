package main

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

// utf16Length returns the number of UTF-16 code units in value without heap allocations.
func utf16Length(value string) int {
	// ASCII fast-path: if all bytes are ASCII (< 0x80), UTF-16 code unit count equals string length.
	for i := 0; i < len(value); i++ {
		if value[i] >= 0x80 {
			n := 0
			for _, r := range value {
				if r > 0xffff {
					n += 2
				} else {
					n++
				}
			}
			return n
		}
	}
	return len(value)
}

type dictionaryPayload struct {
	Name        *string `json:"name"`
	Description *string `json:"description"`
	Status      *string `json:"status"`
	// SharedLocales replaces the whole list. Null and missing leave it as it is.
	SharedLocales []string `json:"sharedLocales"`
}

func (p *dictionaryPayload) validate(create bool) error {
	if p.Name != nil {
		value := trimDictionaryInput(*p.Name)
		p.Name = &value
		if value == "" || utf16Length(value) > 200 {
			return invalidDictionary()
		}
	}
	if create && p.Name == nil {
		return invalidDictionary()
	}
	if p.Description != nil && utf16Length(*p.Description) > 10000 {
		return invalidDictionary()
	}
	if !create && p.Name == nil && p.Description == nil && p.Status == nil && p.SharedLocales == nil {
		return invalidDictionary()
	}
	if !create && p.Status != nil && *p.Status != "active" && *p.Status != "draft" && *p.Status != "archived" {
		return invalidDictionary()
	}
	if p.SharedLocales != nil {
		locales, ok := normalizeSharedLocales(p.SharedLocales)
		if !ok {
			return invalidDictionary()
		}
		p.SharedLocales = locales
	}
	return nil
}

func dictionaryPage(r *http.Request, defaultLimit, maxLimit int) (int, int, error) {
	limit, offset := defaultLimit, 0
	for key, target := range map[string]*int{"limit": &limit, "offset": &offset} {
		if raw, ok := r.URL.Query()[key]; ok {
			n, err := strconv.ParseFloat(strings.TrimSpace(raw[0]), 64)
			if strings.TrimSpace(raw[0]) == "" {
				n, err = 0, nil
			}
			if err != nil || n < 0 || n > 9007199254740991 || n != float64(int(n)) {
				return 0, 0, invalidDictionary()
			}
			*target = int(n)
		}
	}
	if limit < 1 || limit > maxLimit {
		return 0, 0, invalidDictionary()
	}
	return limit, offset, nil
}

func (api *dictionaryAPI) createDictionary(r *http.Request, actor dictionaryActor) (any, int, error) {
	var payload dictionaryPayload
	if err := readDictionaryBody(r, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validate(true); err != nil {
		return nil, 0, err
	}
	description := ""
	if payload.Description != nil {
		description = *payload.Description
	}
	d, err := scanDictionary(api.pool.QueryRow(r.Context(), `insert into spellcheck_word_libraries as d (organization_id, created_by_user_id, name, description, shared_locales) values ($1,$2,$3,$4,coalesce($5::text[],'{}')) returning `+dictionaryColumns, actor.organizationID, actor.userID, *payload.Name, description, payload.SharedLocales))
	if err != nil {
		return nil, 0, err
	}
	api.publishActivity(r.Context(), activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "dictionary_created",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"name":       d.Name,
			"resourceId": d.ID,
		},
		TargetID:   d.ID,
		TargetKind: "dictionary",
	})
	return map[string]any{"dictionary": d}, 201, nil
}

func (api *dictionaryAPI) getDictionary(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	counts, err := dictionaryLocaleCounts(r.Context(), api.pool, []string{d.ID})
	if err != nil {
		return nil, 0, err
	}
	localeCounts := counts[d.ID]
	if localeCounts == nil {
		localeCounts = []dictionaryLocaleCount{}
	}
	for _, count := range localeCounts {
		d.WordCount += count.Count
	}
	d.LocaleCounts = &localeCounts
	return map[string]any{"dictionary": d}, 200, nil
}

// dictionaryLocaleCounts returns each dictionary's word count per locale, most
// words first, then by locale.
func dictionaryLocaleCounts(ctx context.Context, db dictionaryDB, ids []string) (map[string][]dictionaryLocaleCount, error) {
	rows, err := db.Query(ctx, `select library_id, locale, count(*) from spellcheck_word_library_words where library_id=any($1::uuid[]) group by library_id, locale order by library_id, count(*) desc, locale`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := map[string][]dictionaryLocaleCount{}
	for rows.Next() {
		var id string
		var count dictionaryLocaleCount
		if err := rows.Scan(&id, &count.Locale, &count.Count); err != nil {
			return nil, err
		}
		result[id] = append(result[id], count)
	}
	return result, rows.Err()
}

// dictionaryListProjects returns, per dictionary, the attached projects the
// actor can see (the team ACL of dictionaryProjects), ordered by name.
func dictionaryListProjects(ctx context.Context, db dictionaryDB, actor dictionaryActor, ids []string) (map[string][]dictionaryListProject, error) {
	rows, err := db.Query(ctx, `select a.library_id,p.id,p.name from project_spellcheck_word_libraries a join projects p on p.id=a.project_id where a.library_id=any($1::uuid[]) and a.organization_id=$2 and p.organization_id=$2 and ($3 or exists(select 1 from team_memberships m join teams t on t.id=m.team_id where m.user_id=$4 and t.organization_id=$2 and (t.id=p.team_id or (p.team_id is null and t.slug='default'))) or `+projectGrantAccessSQLParams("p.id", 4, 2)+`) order by a.library_id, p.name, p.id`, ids, actor.organizationID, actor.canWrite(), actor.userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := map[string][]dictionaryListProject{}
	for rows.Next() {
		var id string
		var project dictionaryListProject
		if err := rows.Scan(&id, &project.ProjectID, &project.ProjectName); err != nil {
			return nil, err
		}
		result[id] = append(result[id], project)
	}
	return result, rows.Err()
}

func (api *dictionaryAPI) duplicateDictionary(r *http.Request, actor dictionaryActor, source dictionaryRecord) (any, int, error) {
	ctx := r.Context()
	var payload dictionaryDuplicatePayload
	if err := readDictionaryBody(r, &payload); err != nil {
		return nil, 0, err
	}
	name := duplicateDictionaryName(source.Name)
	if payload.Name != nil {
		name = trimDictionaryInput(*payload.Name)
		if name == "" || utf16Length(name) > 200 {
			return nil, 0, invalidDictionary()
		}
	}
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Hold the source's word lock so the copy is a consistent snapshot.
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1,0))`, "spellcheck_word_library_words:"+source.ID); err != nil {
		return nil, 0, err
	}
	d, err := scanDictionary(tx.QueryRow(ctx, `insert into spellcheck_word_libraries as d (organization_id, created_by_user_id, name, description, status, shared_locales) values ($1,$2,$3,$4,'draft',$5) returning `+dictionaryColumns, actor.organizationID, actor.userID, name, source.Description, source.SharedLocales))
	if err != nil {
		return nil, 0, err
	}
	tag, err := tx.Exec(ctx, `insert into spellcheck_word_library_words (library_id,locale,word,word_normalized,match_case,source,created_by_user_id) select $1,w.locale,w.word,w.word_normalized,w.match_case,w.source,$3 from spellcheck_word_library_words w where w.library_id=$2 order by w.locale,w.word limit $4`, d.ID, source.ID, actor.userID, dictionaryMaxWords)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	d.WordCount = int(tag.RowsAffected())
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "dictionary_created",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"duplicatedFrom": source.ID,
			"name":           d.Name,
			"resourceId":     d.ID,
		},
		TargetID:   d.ID,
		TargetKind: "dictionary",
	})
	return map[string]any{"dictionary": d}, 201, nil
}

// duplicateDictionaryName is "<name> (copy)", shortening the name so the
// result stays within the 200 UTF-16 unit limit.
func duplicateDictionaryName(name string) string {
	const suffix = " (copy)"
	runes := []rune(name)
	for len(runes) > 0 && utf16Length(string(runes)+suffix) > 200 {
		runes = runes[:len(runes)-1]
	}
	return strings.TrimSpace(string(runes)) + suffix
}

func (api *dictionaryAPI) patchDictionary(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	var payload dictionaryPayload
	if err := readDictionaryBody(r, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validate(false); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	updated, err := scanDictionary(tx.QueryRow(ctx, `update spellcheck_word_libraries as d set name=coalesce($3,name), description=coalesce($4,description), status=coalesce($5::asset_status,status), shared_locales=coalesce($6::text[],shared_locales), words_version=words_version+(case when coalesce($6::text[],shared_locales)<>shared_locales then 1 else 0 end), updated_at=now() where id=$1 and organization_id=$2 returning `+dictionaryColumns, d.ID, actor.organizationID, payload.Name, payload.Description, payload.Status, payload.SharedLocales))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, missingDictionary()
	}
	if err != nil {
		return nil, 0, err
	}
	if updated.Status != d.Status || !slices.Equal(updated.SharedLocales, d.SharedLocales) {
		if err := actor.languageLog().Dictionary(ctx, tx, updated.ID); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	updated.WordCount, err = dictionaryCount(ctx, api.pool, updated.ID)
	if err != nil {
		return nil, 0, err
	}
	fields := []string{}
	if updated.Name != d.Name {
		fields = append(fields, "name")
	}
	if updated.Description != d.Description {
		fields = append(fields, "description")
	}
	if !slices.Equal(updated.SharedLocales, d.SharedLocales) {
		fields = append(fields, "sharedLocales")
	}
	if len(fields) > 0 {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_updated",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"fields":     fields,
				"name":       updated.Name,
				"resourceId": updated.ID,
			},
			TargetID:   updated.ID,
			TargetKind: "dictionary",
		})
	}
	if updated.Status != d.Status {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_status_changed",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"from":       d.Status,
				"resourceId": updated.ID,
				"to":         updated.Status,
			},
			TargetID:   updated.ID,
			TargetKind: "dictionary",
		})
	}
	return map[string]any{"dictionary": updated}, 200, nil
}

func (api *dictionaryAPI) deleteDictionary(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `delete from spellcheck_word_libraries where id=$1 and organization_id=$2`, d.ID, actor.organizationID); err != nil {
		return nil, 0, err
	}
	if err := actor.languageLog().Dictionary(ctx, tx, d.ID); err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.publishActivity(r.Context(), activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "dictionary_deleted",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"name":       d.Name,
			"resourceId": d.ID,
		},
		TargetID:   d.ID,
		TargetKind: "dictionary",
	})
	return nil, 204, nil
}

func (api *dictionaryAPI) listDictionaries(r *http.Request, actor dictionaryActor) (any, int, error) {
	limit, offset, err := dictionaryPage(r, 50, 100)
	projectID := normalizeDictionaryProjectID(r.URL.Query().Get("projectId"))
	// The previous API ignores the whole query if any list parameter is invalid.
	if err != nil || (r.URL.Query().Has("projectId") && (projectID == "" || utf16Length(projectID) > 128)) {
		limit, offset, projectID = 50, 0, ""
	}
	// Require team access before filtering by projectId; otherwise any member could
	// probe dictionaries attached to private team projects.
	if projectID != "" {
		if _, err := api.ownedProject(r.Context(), actor, projectID); err != nil {
			// Only a project the actor cannot see lists nothing; a failed lookup is an error.
			if _, refused := errors.AsType[*dictionaryError](err); refused {
				return map[string]any{"dictionaries": []dictionaryRecord{}}, 200, nil
			}
			return nil, 0, err
		}
	}
	where := `d.organization_id=$1 and ($2='' or exists(select 1 from project_spellcheck_word_libraries a where a.library_id=d.id and a.organization_id=$1 and a.project_id=$2)) and d.name ilike all($3::text[])`
	patterns := nameSearchPatterns(r.URL.Query().Get("search"))
	rows, err := api.pool.Query(r.Context(), `select `+dictionaryColumns+` from spellcheck_word_libraries d where `+where+` order by d.created_at desc limit $4 offset $5`, actor.organizationID, projectID, patterns, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	records := []dictionaryRecord{}
	for rows.Next() {
		d, scanErr := scanDictionary(rows)
		if scanErr != nil {
			rows.Close()
			return nil, 0, scanErr
		}
		records = append(records, d)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	// Aggregate counts in one query rather than one round trip per library.
	ids := make([]string, len(records))
	for i, d := range records {
		ids[i] = d.ID
	}
	localeCounts, err := dictionaryLocaleCounts(r.Context(), api.pool, ids)
	if err != nil {
		return nil, 0, err
	}
	projects, err := dictionaryListProjects(r.Context(), api.pool, actor, ids)
	if err != nil {
		return nil, 0, err
	}
	for i := range records {
		locales := []string{}
		for _, count := range localeCounts[records[i].ID] {
			records[i].WordCount += count.Count
			locales = append(locales, count.Locale)
		}
		attached := projects[records[i].ID]
		if attached == nil {
			attached = []dictionaryListProject{}
		}
		records[i].Locales = &locales
		records[i].Projects = &attached
	}
	var total int
	err = api.pool.QueryRow(r.Context(), `select count(*) from spellcheck_word_libraries d where `+where, actor.organizationID, projectID, patterns).Scan(&total)
	return map[string]any{"dictionaries": records, "total": total}, 200, err
}

// withDictionaryWords runs a change to a dictionary's words. An archived
// dictionary is read-only.
func (api *dictionaryAPI) withDictionaryWords(ctx context.Context, actor dictionaryActor, id string, fn func(pgx.Tx) error) error {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }() // Rollback after commit is harmless.
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1,0))`, "spellcheck_word_library_words:"+id); err != nil {
		return err
	}
	// Lock the owner row as well so deleting a library cannot race a word mutation.
	var status string
	if err := tx.QueryRow(ctx, `select status from spellcheck_word_libraries where id=$1 and organization_id=$2 for update`, id, actor.organizationID).Scan(&status); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return missingDictionary()
		}
		return err
	}
	if status == "archived" {
		return dictionaryFailure(409, "dictionary_archived", "This dictionary is archived. Restore it to change its words.")
	}
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

type dictionaryDuplicatePayload struct {
	Name *string `json:"name"`
}
