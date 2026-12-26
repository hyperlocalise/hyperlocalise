package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/acceptedwords"
	"github.com/jackc/pgx/v5"
)

func (api *dictionaryAPI) ownedProject(ctx context.Context, actor dictionaryActor, raw string) (string, error) {
	id := normalizeDictionaryProjectID(raw)
	if id == "" || utf16Length(id) > 128 {
		return "", missingDictionaryProject()
	}
	var found string
	err := api.pool.QueryRow(ctx, `select p.id from projects p where p.id=$1 and p.organization_id=$2 and ($3 or exists(select 1 from team_memberships m join teams t on t.id=m.team_id where m.user_id=$4 and t.organization_id=$2 and (t.id=p.team_id or (p.team_id is null and t.slug='default'))) or `+projectGrantAccessSQLParams("p.id", 4, 2)+`)`, id, actor.organizationID, actor.canWrite(), actor.userID).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", missingDictionaryProject()
	}
	return found, err
}

type dictionaryAttachmentPayload struct {
	ProjectID    string `json:"projectId"`
	DictionaryID string `json:"dictionaryId"`
	Priority     *int   `json:"priority"`
}

func (p dictionaryAttachmentPayload) validate() error {
	if p.Priority != nil && (*p.Priority < 0 || *p.Priority > 10000) {
		return invalidDictionary()
	}
	return nil
}

type dictionaryProjectRecord struct {
	ProjectID   string `json:"projectId"`
	ProjectName string `json:"projectName"`
	// ProjectIcon is the project's stored icon, or null when it shows the one picked from its ID.
	ProjectIcon json.RawMessage `json:"projectIcon"`
	Priority    int             `json:"priority"`
	// Rank is this dictionary's 1-based place in the project's dictionary order
	// (the order spellcheck uses to pick the dictionary new words go to).
	Rank int `json:"rank"`
	// DictionaryCount is how many dictionaries the project uses.
	DictionaryCount int `json:"dictionaryCount"`
}

func (api *dictionaryAPI) dictionaryProjects(ctx context.Context, actor dictionaryActor, dictionaryID string) ([]dictionaryProjectRecord, error) {
	// Mirror ownedProject team ACL so non-managers cannot enumerate private team
	// projects attached to an org-scoped dictionary (same pattern as glossary listProjects).
	rows, err := api.pool.Query(ctx, `select a.project_id,p.name,p.icon,a.priority,(select count(*)+1 from project_spellcheck_word_libraries b where b.project_id=a.project_id and b.organization_id=$2 and (b.priority,b.created_at,b.library_id)<(a.priority,a.created_at,a.library_id)),(select count(*) from project_spellcheck_word_libraries b where b.project_id=a.project_id and b.organization_id=$2) from project_spellcheck_word_libraries a join projects p on p.id=a.project_id where a.library_id=$1 and a.organization_id=$2 and p.organization_id=$2 and ($3 or exists(select 1 from team_memberships m join teams t on t.id=m.team_id where m.user_id=$4 and t.organization_id=$2 and (t.id=p.team_id or (p.team_id is null and t.slug='default'))) or `+projectGrantAccessSQLParams("p.id", 4, 2)+`) order by a.priority,a.created_at,a.project_id`, dictionaryID, actor.organizationID, actor.canWrite(), actor.userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []dictionaryProjectRecord{}
	for rows.Next() {
		var record dictionaryProjectRecord
		if err := rows.Scan(&record.ProjectID, &record.ProjectName, &record.ProjectIcon, &record.Priority, &record.Rank, &record.DictionaryCount); err != nil {
			return nil, err
		}
		result = append(result, record)
	}
	return result, rows.Err()
}

func (api *dictionaryAPI) attachDictionary(ctx context.Context, actor dictionaryActor, projectID, dictionaryID string, priority *int) (int, bool, error) {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return 0, false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Serialize default priority assignment within a project.
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1,0))`, "project_spellcheck_word_libraries:"+projectID); err != nil {
		return 0, false, err
	}
	value := 0
	if priority != nil {
		value = *priority
	} else if err := tx.QueryRow(ctx, `select coalesce(max(priority),-1)+1 from project_spellcheck_word_libraries where project_id=$1`, projectID).Scan(&value); err != nil {
		return 0, false, err
	}
	tag, err := tx.Exec(ctx, `insert into project_spellcheck_word_libraries (organization_id,project_id,library_id,priority) select $1,p.id,d.id,$4 from projects p,spellcheck_word_libraries d where p.id=$2 and p.organization_id=$1 and d.id=$3 and d.organization_id=$1 on conflict do nothing`, actor.organizationID, projectID, dictionaryID, value)
	if err != nil {
		return 0, false, err
	}
	if err := tx.QueryRow(ctx, `select priority from project_spellcheck_word_libraries where project_id=$1 and library_id=$2 and organization_id=$3`, projectID, dictionaryID, actor.organizationID).Scan(&value); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, false, missingDictionary()
		}
		return 0, false, err
	}
	if tag.RowsAffected() > 0 {
		if err := actor.languageLog().Projects(ctx, tx, projectID); err != nil {
			return 0, false, err
		}
	}
	return value, tag.RowsAffected() > 0, tx.Commit(ctx)
}

// detachDictionary reports whether the project used the dictionary.
func (api *dictionaryAPI) detachDictionary(ctx context.Context, actor dictionaryActor, projectID, dictionaryID string) (bool, error) {
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	tag, err := tx.Exec(ctx, `delete from project_spellcheck_word_libraries where project_id=$1 and library_id=$2 and organization_id=$3`, projectID, dictionaryID, actor.organizationID)
	if err != nil || tag.RowsAffected() == 0 {
		return false, err
	}
	if err := actor.languageLog().Projects(ctx, tx, projectID); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

func (api *dictionaryAPI) listDictionaryProjects(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	projects, err := api.dictionaryProjects(r.Context(), actor, d.ID)
	return map[string]any{"projects": projects}, 200, err
}

func (api *dictionaryAPI) attachDictionaryProject(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	var payload dictionaryAttachmentPayload
	if err := readDictionaryBody(r, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validate(); err != nil {
		return nil, 0, err
	}
	projectID, err := api.ownedProject(r.Context(), actor, payload.ProjectID)
	if err != nil {
		return nil, 0, err
	}
	_, inserted, err := api.attachDictionary(r.Context(), actor, projectID, d.ID, payload.Priority)
	if err != nil {
		return nil, 0, err
	}
	if inserted {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_project_attached",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"projectId":  projectID,
				"resourceId": d.ID,
			},
			TargetID:   projectID,
			TargetKind: "project",
		})
	}
	return api.listDictionaryProjects(r, actor, d)
}

func (api *dictionaryAPI) detachDictionaryProject(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	projectID, err := api.ownedProject(r.Context(), actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	detached, err := api.detachDictionary(r.Context(), actor, projectID, d.ID)
	if err != nil {
		return nil, 0, err
	}
	if detached {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_project_detached",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"projectId":  projectID,
				"resourceId": d.ID,
			},
			TargetID:   projectID,
			TargetKind: "project",
		})
	}
	return nil, 204, nil
}

func (api *dictionaryAPI) projectDictionaries(ctx context.Context, actor dictionaryActor, projectID string, activeOnly bool) ([]dictionaryRecord, error) {
	return loadProjectDictionaries(ctx, api.pool, actor, projectID, activeOnly)
}

func loadProjectDictionaries(ctx context.Context, db dictionaryDB, actor dictionaryActor, projectID string, activeOnly bool) ([]dictionaryRecord, error) {
	rows, err := db.Query(ctx, `select `+dictionaryColumns+`,a.priority from project_spellcheck_word_libraries a join spellcheck_word_libraries d on d.id=a.library_id where a.project_id=$1 and a.organization_id=$2 and d.organization_id=$2 and (not $3 or d.status='active') order by a.priority,a.created_at,a.library_id`, projectID, actor.organizationID, activeOnly)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []dictionaryRecord{}
	for rows.Next() {
		var priority int
		d, err := scanDictionary(rows, &priority)
		if err != nil {
			return nil, err
		}
		d.Priority = &priority
		result = append(result, d)
	}
	return result, rows.Err()
}

func (api *dictionaryAPI) listProjectDictionaries(r *http.Request, actor dictionaryActor) (any, int, error) {
	projectID, err := api.ownedProject(r.Context(), actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	dictionaries, err := api.projectDictionaries(r.Context(), actor, projectID, false)
	return map[string]any{"dictionaries": dictionaries}, 200, err
}

func (api *dictionaryAPI) attachProjectDictionary(r *http.Request, actor dictionaryActor) (any, int, error) {
	ctx := r.Context()
	projectID, err := api.ownedProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	var payload dictionaryAttachmentPayload
	if err := readDictionaryBody(r, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validate(); err != nil {
		return nil, 0, err
	}
	d, err := ownedDictionary(ctx, api.pool, actor, payload.DictionaryID)
	if err != nil {
		return nil, 0, err
	}
	priority, inserted, err := api.attachDictionary(ctx, actor, projectID, d.ID, payload.Priority)
	if err != nil {
		return nil, 0, err
	}
	d.Priority = &priority
	status := 200
	if inserted {
		status = 201
		api.publishActivity(ctx, activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_project_attached",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"projectId":  projectID,
				"resourceId": d.ID,
			},
			TargetID:   projectID,
			TargetKind: "project",
		})
	}
	return map[string]any{"dictionary": d}, status, nil
}

func (api *dictionaryAPI) detachProjectDictionary(r *http.Request, actor dictionaryActor) (any, int, error) {
	ctx := r.Context()
	projectID, err := api.ownedProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	dictionaryID := r.PathValue("dictionaryId")
	if !validDictionaryID(dictionaryID) {
		return nil, 0, missingDictionary()
	}
	detached, err := api.detachDictionary(ctx, actor, projectID, dictionaryID)
	if err != nil {
		return nil, 0, err
	}
	if detached {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_project_detached",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"projectId":  projectID,
				"resourceId": dictionaryID,
			},
			TargetID:   projectID,
			TargetKind: "project",
		})
	}
	return nil, 204, nil
}

func (api *dictionaryAPI) listResolvedProjectWords(r *http.Request, actor dictionaryActor) (any, int, error) {
	projectID, err := api.ownedProject(r.Context(), actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	locale, err := dictionaryLocale(r.URL.Query().Get("locale"))
	if err != nil {
		return nil, 0, err
	}
	return api.resolvedWords(r.Context(), actor, projectID, locale)
}

func (api *dictionaryAPI) resolvedWords(ctx context.Context, actor dictionaryActor, projectID, locale string) (any, int, error) {
	dictionaries, err := api.projectDictionaries(ctx, actor, projectID, true)
	if err != nil {
		return nil, 0, err
	}
	if api.wordsCache != nil {
		return api.cachedResolvedWords(ctx, actor, projectID, locale, dictionaries)
	}
	selected, words, err := loadResolvedDictionarySelection(ctx, api.pool, actor, projectID, locale, dictionaries)
	if err != nil {
		return nil, 0, err
	}
	return resolvedDictionaryResponse(locale, selected, words), 200, nil
}

func resolvedDictionaryResponse(locale string, dictionaries []dictionaryRecord, words acceptedwords.Resolved) map[string]any {
	ids := []string{}
	versions := []string{}
	for _, d := range dictionaries {
		ids = append(ids, d.ID)
		versions = append(versions, d.ID+":"+strconv.Itoa(d.WordsVersion))
	}
	sort.Strings(versions)
	versions = append(versions, locale)
	return map[string]any{"locale": locale, "words": words.Words, "caseSensitiveWords": words.CaseSensitive, "wordsVersion": strings.Join(versions, ","), "dictionaryIds": ids}
}

func loadResolvedDictionarySelection(ctx context.Context, db dictionaryDB, actor dictionaryActor, projectID, locale string, dictionaries []dictionaryRecord) ([]dictionaryRecord, acceptedwords.Resolved, error) {
	rows, err := acceptedwords.Load(ctx, db, actor.organizationID, projectID, locale)
	if err != nil {
		return nil, acceptedwords.Resolved{}, err
	}
	selected, words := selectResolvedDictionaries(dictionaries, rows)
	return selected, words, nil
}

// selectResolvedDictionaries keeps libraries that still contribute a winning
// word. A library whose tokens all lose to a higher-priority library is omitted
// from dictionaryIds and wordsVersion. Libraries with no tokens for this locale
// stay, so an empty attachment still identifies itself.
func selectResolvedDictionaries(dictionaries []dictionaryRecord, rows []acceptedwords.Word) ([]dictionaryRecord, acceptedwords.Resolved) {
	winners := acceptedwords.Winners(rows)
	words := acceptedwords.Resolve(winners)
	appeared := map[string]struct{}{}
	for _, row := range rows {
		appeared[row.DictionaryID] = struct{}{}
	}
	keptWords := map[string]struct{}{}
	for _, word := range words.Words {
		keptWords[word] = struct{}{}
	}
	winnerIDs := map[string]struct{}{}
	for _, row := range winners {
		if _, ok := keptWords[row.Word]; ok {
			winnerIDs[row.DictionaryID] = struct{}{}
		}
	}
	selected := make([]dictionaryRecord, 0, len(dictionaries))
	for _, d := range dictionaries {
		if _, seen := appeared[d.ID]; !seen {
			selected = append(selected, d)
			continue
		}
		if _, won := winnerIDs[d.ID]; won {
			selected = append(selected, d)
		}
	}
	return selected, words
}
