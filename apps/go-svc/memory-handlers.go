package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/projectmemory"
	"github.com/jackc/pgx/v5"
)

type memoryPayload struct {
	Name        *string `json:"name"`
	Description *string `json:"description"`
	Status      *string `json:"status"`
	// SourceLocale is fixed once the memory has entries. TargetLocales may change at any time.
	SourceLocale  *string   `json:"sourceLocale"`
	TargetLocales *[]string `json:"targetLocales"`
	// ProjectIDs are the projects that use a new memory from the start.
	ProjectIDs []string `json:"projectIds"`
}

func (p *memoryPayload) validateCreate() error {
	if p.Name == nil {
		return invalidMemory()
	}
	name := trimMemoryInput(*p.Name)
	p.Name = &name
	if name == "" || utf16Length(name) > 200 {
		return invalidMemory()
	}
	if p.Description != nil && utf16Length(*p.Description) > 10000 {
		return invalidMemory()
	}
	return nil
}

func (p *memoryPayload) validateUpdate() error {
	if p.Name == nil && p.Description == nil && p.Status == nil && p.SourceLocale == nil && p.TargetLocales == nil {
		return invalidMemory()
	}
	if p.Name != nil {
		name := trimMemoryInput(*p.Name)
		p.Name = &name
		if name == "" || utf16Length(name) > 200 {
			return invalidMemory()
		}
	}
	if p.Description != nil && utf16Length(*p.Description) > 10000 {
		return invalidMemory()
	}
	if p.Status != nil && *p.Status != "active" && *p.Status != "draft" && *p.Status != "archived" {
		return invalidMemory()
	}
	return nil
}

func memoryPage(r *http.Request, defaultLimit, maxLimit int) (int, int, error) {
	limit, offset := defaultLimit, 0
	for key, target := range map[string]*int{"limit": &limit, "offset": &offset} {
		if raw, ok := r.URL.Query()[key]; ok {
			n, err := strconv.ParseFloat(strings.TrimSpace(raw[0]), 64)
			if strings.TrimSpace(raw[0]) == "" {
				n, err = 0, nil
			}
			if err != nil || n < 0 || n > 9007199254740991 || n != float64(int(n)) {
				return 0, 0, invalidMemory()
			}
			*target = int(n)
		}
	}
	if limit < 1 || limit > maxLimit {
		return 0, 0, invalidMemory()
	}
	return limit, offset, nil
}

func (api *memoryAPI) getMemoryHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	records := []memoryRecord{m}
	if err := api.attachNativeMemoryEntryStats(r.Context(), records); err != nil {
		return nil, 0, err
	}
	if err := api.attachMemoryProjectCounts(r.Context(), actor, records); err != nil {
		return nil, 0, err
	}
	return map[string]any{"memory": records[0]}, 200, nil
}

func (api *memoryAPI) patchMemoryHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.patchMemory(r, actor, m)
}

func (api *memoryAPI) deleteMemoryHandler(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	return api.deleteMemory(r.Context(), actor, m)
}

func (api *memoryAPI) listMemories(r *http.Request, actor memoryActor) (any, int, error) {
	limit, offset, err := memoryPage(r, 50, 100)
	if err != nil {
		limit, offset = 50, 0
	}
	projectID := normalizeMemoryProjectID(r.URL.Query().Get("projectId"))
	if r.URL.Query().Has("projectId") {
		if projectID == "" || utf16Length(projectID) > 128 {
			return map[string]any{"memories": []memoryRecord{}, "total": 0}, 200, nil
		}
		if _, err := api.ownedMemoryProject(r.Context(), actor, projectID); err != nil {
			// Only a project the actor cannot see lists nothing; a failed lookup is an error.
			if _, refused := errors.AsType[*memoryError](err); refused {
				return map[string]any{"memories": []memoryRecord{}, "total": 0}, 200, nil
			}
			return nil, 0, err
		}
	}
	where := memoryAccessPredicate("m", 1, 2, 3)
	args := []any{actor.organizationID, actor.userID, actor.orgWideAccess()}
	if projectID != "" {
		args = append(args, projectID)
		where += ` and exists(select 1 from project_memories pm where pm.memory_id=m.id and pm.organization_id=$1 and pm.project_id=$` + strconv.Itoa(len(args)) + `)`
	}
	source := trimMemoryInput(r.URL.Query().Get("source"))
	if source == "native" || source == "external_tms" {
		args = append(args, source)
		where += ` and m.source=$` + strconv.Itoa(len(args))
	}
	if patterns := nameSearchPatterns(r.URL.Query().Get("search")); len(patterns) > 0 {
		args = append(args, patterns)
		where += ` and m.name ilike all($` + strconv.Itoa(len(args)) + `::text[])`
	}
	limitPos := len(args) + 1
	offsetPos := len(args) + 2
	args = append(args, limit, offset)
	rows, err := api.pool.Query(r.Context(), `select `+memoryColumns+` from memories m where `+where+` order by m.created_at desc limit $`+strconv.Itoa(limitPos)+` offset $`+strconv.Itoa(offsetPos), args...)
	if err != nil {
		return nil, 0, err
	}
	records := []memoryRecord{}
	for rows.Next() {
		m, scanErr := scanMemory(rows, actor)
		if scanErr != nil {
			rows.Close()
			return nil, 0, scanErr
		}
		records = append(records, m)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	ids := make([]string, len(records))
	for i := range records {
		ids[i] = records[i].ID
	}
	limits, err := memoryReadLocales(r.Context(), api.pool, actor, ids)
	if err != nil {
		return nil, 0, err
	}
	for i := range records {
		records[i].readLocales = limits[records[i].ID]
	}
	if err := api.attachNativeMemoryEntryStats(r.Context(), records); err != nil {
		return nil, 0, err
	}
	if err := api.attachMemoryProjectCounts(r.Context(), actor, records); err != nil {
		return nil, 0, err
	}
	countArgs := args[:len(args)-2]
	var total int
	err = api.pool.QueryRow(r.Context(), `select count(*) from memories m where `+where, countArgs...).Scan(&total)
	return map[string]any{"memories": records, "total": total}, 200, err
}

func (api *memoryAPI) createMemory(r *http.Request, actor memoryActor) (any, int, error) {
	if !actor.canWriteMemories() {
		return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
	}
	ctx := r.Context()
	var payload memoryPayload
	if err := readMemoryBody(r, []string{"name", "description", "sourceLocale", "targetLocales", "projectIds"}, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validateCreate(); err != nil {
		return nil, 0, err
	}
	description := ""
	if payload.Description != nil {
		description = *payload.Description
	}
	locales, err := normalizeMemoryLocales(payload.SourceLocale, payload.TargetLocales)
	if err != nil {
		return nil, 0, err
	}
	targets, err := locales.targetsJSON()
	if err != nil {
		return nil, 0, err
	}
	projectIDs, err := normalizeNewMemoryProjects(payload.ProjectIDs)
	if err != nil {
		return nil, 0, err
	}
	var m memoryRecord
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		var err error
		m, err = scanMemory(tx.QueryRow(ctx, `insert into memories as m (organization_id, created_by_user_id, name, description, source_locale, target_locales) values ($1,$2,$3,$4,$5,$6::jsonb) returning `+memoryColumns, actor.organizationID, actor.userID, *payload.Name, description, locales.source, targets), actor)
		if err != nil {
			return err
		}
		return attachNewMemory(ctx, tx, actor, m.ID, projectIDs)
	})
	if err != nil {
		return nil, 0, err
	}
	m.addChosenLocales()
	m.ProjectCount = len(projectIDs)
	createdPayload := map[string]any{
		"name":       m.Name,
		"resourceId": m.ID,
		"source":     m.Source,
	}
	if m.ExternalProviderKind != nil {
		createdPayload["providerKind"] = *m.ExternalProviderKind
	}
	api.trackMemoryCreated(r.Context())
	api.publishActivity(r.Context(), activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "translation_memory_created",
		OrganizationID: actor.organizationID,
		Payload:        createdPayload,
		TargetID:       m.ID,
		TargetKind:     "translation_memory",
	})
	for _, projectID := range projectIDs {
		api.publishProjectAttached(ctx, actor, m.ID, projectID)
	}
	return map[string]any{"memory": m}, 201, nil
}

func (api *memoryAPI) trackMemoryCreated(ctx context.Context) {
	if api == nil || api.analytics == nil {
		return
	}
	api.analytics.Track(ctx, productUsageMemoryCreatedEvent, map[string]string{
		"status": productUsageMemoryCreatedStatus,
		"source": productUsageMemoryCreatedSource,
	})
}

func (api *memoryAPI) patchMemory(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "edit", true, false); denied {
		return nil, 0, err
	}
	var payload memoryPayload
	if err := readMemoryBody(r, []string{"name", "description", "status", "sourceLocale", "targetLocales"}, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validateUpdate(); err != nil {
		return nil, 0, err
	}
	locales, err := normalizeMemoryLocales(payload.SourceLocale, payload.TargetLocales)
	if err != nil {
		return nil, 0, err
	}
	targets, err := locales.targetsJSON()
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	var updated memoryRecord
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		if locales.source != nil || locales.targets != nil {
			if err := checkMemoryLocaleChange(ctx, tx, m, locales); err != nil {
				return err
			}
		}
		var err error
		updated, err = scanMemory(tx.QueryRow(ctx, `update memories as m set name=coalesce($3,name), description=coalesce($4,description), status=coalesce($5::asset_status,status), source_locale=coalesce($6,source_locale), target_locales=coalesce($7::jsonb,target_locales), updated_at=now() where id=$1 and organization_id=$2 and source='native' returning `+memoryColumns, m.ID, actor.organizationID, payload.Name, payload.Description, payload.Status, locales.source, targets), actor)
		if errors.Is(err, pgx.ErrNoRows) {
			return missingMemory()
		}
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"memory": updated}, 200, nil
}

func (api *memoryAPI) deleteMemory(ctx context.Context, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(ctx, actor, m, "delete", true, true); denied {
		return nil, 0, err
	}
	// The projects' links have no foreign key. One left behind blocks saving the project as a template.
	_, err := api.pool.Exec(ctx, `with deleted as (delete from memories where id=$1 and organization_id=$2 and source='native' returning id)
delete from project_memories where memory_id in (select id from deleted)`, m.ID, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "translation_memory_deleted",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"name":       m.Name,
			"resourceId": m.ID,
		},
		TargetID:   m.ID,
		TargetKind: "translation_memory",
	})
	return nil, 204, nil
}

func normalizeMemoryProjectID(raw string) string {
	value := trimMemoryInput(raw)
	for i := 0; i < 2 && strings.Contains(value, "%"); i++ {
		decoded, err := url.PathUnescape(value)
		if err != nil || decoded == value {
			break
		}
		value = decoded
	}
	return trimMemoryInput(value)
}

// memoryProjectAccessSQL limits projects p to those of the workspace that the person can open. The
// arguments are the positions of the workspace, of whether they can open every project, and of the
// person.
func memoryProjectAccessSQL(organization, orgWide, user int) string {
	return fmt.Sprintf(`p.organization_id=$%[1]d and ($%[2]d or exists(select 1 from team_memberships m join teams t on t.id=m.team_id where m.user_id=$%[3]d and t.organization_id=$%[1]d and (t.id=p.team_id or (p.team_id is null and t.slug='default'))) or `, organization, orgWide, user) + projectGrantAccessSQLParams("p.id", user, organization) + `)`
}

func (api *memoryAPI) ownedMemoryProject(ctx context.Context, actor memoryActor, raw string) (string, error) {
	id := normalizeMemoryProjectID(raw)
	if id == "" || utf16Length(id) > 128 {
		return "", missingMemoryProject()
	}
	var found string
	err := api.pool.QueryRow(ctx, `select p.id from projects p where p.id=$1 and `+memoryProjectAccessSQL(2, 3, 4), id, actor.organizationID, actor.orgWideAccess(), actor.userID).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", missingMemoryProject()
	}
	return found, err
}

// maxMemoryPriority is the last place in the order a project searches its memories.
const maxMemoryPriority = 10000

type memoryAttachmentPayload struct {
	ProjectID string `json:"projectId"`
	Priority  *int   `json:"priority"`
	// Writable makes the project write its approved translations and job drafts into the
	// memory. A new attachment is read-only unless the caller asks; omitted on an existing
	// attachment, it keeps its setting. true on a Master TM makes it a Working TM again.
	Writable *bool `json:"writable"`
	// Role is "working" (writable), "master" (written only by promotion) or "reference"
	// (searched only). Omitted, the attachment keeps its role, or follows writable.
	Role *string `json:"role"`
	// AutoPromote, for a Master TM, promotes approved translations when a task chain finishes;
	// false leaves promotion to a manual request. A new Master TM promotes automatically.
	AutoPromote *bool `json:"autoPromote"`
	// MatchPenalty is how many points the memory's match scores lose in this project, 0 to
	// maxMatchPenalty. Omitted, an existing attachment keeps its penalty and a new one has none.
	MatchPenalty *int `json:"matchPenalty"`
}

// maxMatchPenalty takes an exact match down to the lowest band; more would hide every match, which
// detaching the memory does.
const maxMatchPenalty = memoryinterchange.ExactMatchScore - memoryinterchange.LowestBandScore

func (p memoryAttachmentPayload) validate() error {
	if trimMemoryInput(p.ProjectID) == "" {
		return invalidMemory()
	}
	if p.Priority != nil && (*p.Priority < 0 || *p.Priority > maxMemoryPriority) {
		return invalidMemory()
	}
	if p.MatchPenalty != nil && (*p.MatchPenalty < 0 || *p.MatchPenalty > maxMatchPenalty) {
		return memoryFailure(400, "invalid_match_penalty", "The match penalty must be from 0 to 50")
	}
	if p.Role != nil {
		switch *p.Role {
		case projectmemory.RoleWorking, projectmemory.RoleMaster, projectmemory.RoleReference:
		default:
			return memoryFailure(400, "invalid_memory_role", "Role must be working, master or reference")
		}
		if p.Writable != nil && *p.Writable != (*p.Role == projectmemory.RoleWorking) {
			return memoryFailure(400, "invalid_memory_role", "Only a working memory is writable")
		}
	}
	return nil
}

// attachmentState is what an attachment stores for its role.
type attachmentState struct {
	writable        bool
	masterPromotion string
}

// resolve applies the payload to an attachment's current state (nil for a new attachment).
func (p memoryAttachmentPayload) resolve(current *attachmentState) attachmentState {
	next := attachmentState{masterPromotion: projectmemory.MasterPromotionNone}
	if current != nil {
		next = *current
	}
	if p.Writable != nil && p.Role == nil {
		if *p.Writable {
			next = attachmentState{writable: true, masterPromotion: projectmemory.MasterPromotionNone}
		} else {
			next.writable = false
		}
	}
	if p.Role != nil {
		switch *p.Role {
		case projectmemory.RoleWorking:
			next = attachmentState{writable: true, masterPromotion: projectmemory.MasterPromotionNone}
		case projectmemory.RoleReference:
			next = attachmentState{masterPromotion: projectmemory.MasterPromotionNone}
		case projectmemory.RoleMaster:
			if next.masterPromotion == projectmemory.MasterPromotionNone {
				next.masterPromotion = projectmemory.MasterPromotionAuto
			}
			next.writable = false
		}
	}
	if p.AutoPromote != nil && next.masterPromotion != projectmemory.MasterPromotionNone {
		next.masterPromotion = projectmemory.MasterPromotionManual
		if *p.AutoPromote {
			next.masterPromotion = projectmemory.MasterPromotionAuto
		}
	}
	return next
}

// checkMasterMemory refuses a role change that makes an external or inactive memory a Master.
func checkMasterMemory(payload memoryAttachmentPayload, next attachmentState, m memoryRecord) error {
	roleChanged := payload.Role != nil || payload.AutoPromote != nil
	if roleChanged && next.masterPromotion != projectmemory.MasterPromotionNone && (m.Source != "native" || m.Status != "active") {
		return memoryFailure(400, "invalid_memory_role", "Only an active native memory can be a master memory")
	}
	return nil
}

type memoryProjectRecord struct {
	ProjectID     string   `json:"projectId"`
	ProjectName   string   `json:"projectName"`
	Priority      int      `json:"priority"`
	Writable      bool     `json:"writable"`
	Role          string   `json:"role"`
	AutoPromote   bool     `json:"autoPromote"`
	MatchPenalty  int      `json:"matchPenalty"`
	SourceLocale  *string  `json:"sourceLocale"`
	TargetLocales []string `json:"targetLocales"`
}

func (api *memoryAPI) memoryProjects(ctx context.Context, actor memoryActor, memoryID string) ([]memoryProjectRecord, error) {
	rows, err := api.pool.Query(ctx, `select a.project_id, p.name, a.priority, a.writable, a.master_promotion, a.match_penalty, p.source_locale, p.target_locales from project_memories a join projects p on p.id=a.project_id where a.memory_id=$1 and a.organization_id=$2 and `+memoryProjectAccessSQL(2, 3, 4)+` order by a.priority, a.created_at, a.project_id`, memoryID, actor.organizationID, actor.orgWideAccess(), actor.userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []memoryProjectRecord{}
	for rows.Next() {
		var record memoryProjectRecord
		var targets []byte
		var masterPromotion string
		if err := rows.Scan(&record.ProjectID, &record.ProjectName, &record.Priority, &record.Writable, &masterPromotion, &record.MatchPenalty, &record.SourceLocale, &targets); err != nil {
			return nil, err
		}
		record.Role = projectmemory.Role(record.Writable, masterPromotion)
		record.AutoPromote = masterPromotion == projectmemory.MasterPromotionAuto
		record.TargetLocales = []string{}
		if len(targets) > 0 {
			_ = json.Unmarshal(targets, &record.TargetLocales)
		}
		result = append(result, record)
	}
	return result, rows.Err()
}

func (api *memoryAPI) listMemoryProjects(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	projects, err := api.memoryProjects(r.Context(), actor, m.ID)
	return map[string]any{"projects": projects}, 200, err
}

func (api *memoryAPI) attachMemoryProject(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "edit", true, true); denied {
		return nil, 0, err
	}
	var payload memoryAttachmentPayload
	if err := readMemoryBody(r, []string{"projectId", "priority", "writable", "role", "autoPromote", "matchPenalty"}, &payload); err != nil {
		return nil, 0, err
	}
	if err := payload.validate(); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	projectID, err := api.ownedMemoryProject(ctx, actor, payload.ProjectID)
	if err != nil {
		return nil, 0, err
	}
	priority := 0
	if payload.Priority != nil {
		priority = *payload.Priority
	}
	matchPenalty := 0
	if payload.MatchPenalty != nil {
		matchPenalty = *payload.MatchPenalty
	}
	// Fields the request leaves out keep their stored value, so the attachment is read and
	// written under a row lock: a concurrent role change is never overwritten with a stale one.
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		next := payload.resolve(nil)
		if err := checkMasterMemory(payload, next, m); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `insert into project_memories (organization_id, project_id, memory_id, priority, writable, master_promotion, match_penalty) values ($1,$2,$3,$4,$5,$6,$7) on conflict (project_id, memory_id) do nothing`, actor.organizationID, projectID, m.ID, priority, next.writable, next.masterPromotion, matchPenalty)
		if err != nil || tag.RowsAffected() > 0 {
			return err
		}
		var current attachmentState
		if err := tx.QueryRow(ctx, `select writable, master_promotion from project_memories where project_id=$1 and memory_id=$2 and organization_id=$3 for update`, projectID, m.ID, actor.organizationID).Scan(&current.writable, &current.masterPromotion); err != nil {
			return err
		}
		next = payload.resolve(&current)
		if err := checkMasterMemory(payload, next, m); err != nil {
			return err
		}
		// Re-attaching updates only the fields sent, so the role picker keeps the priority.
		_, err = tx.Exec(ctx, `update project_memories set priority=case when $4::boolean then $5 else priority end, writable=$6, master_promotion=$7, match_penalty=case when $8::boolean then $9 else match_penalty end, updated_at=now() where project_id=$1 and memory_id=$2 and organization_id=$3`, projectID, m.ID, actor.organizationID, payload.Priority != nil, priority, next.writable, next.masterPromotion, payload.MatchPenalty != nil, matchPenalty)
		return err
	})
	if err != nil {
		return nil, 0, err
	}
	api.publishProjectAttached(ctx, actor, m.ID, projectID)
	return api.listMemoryProjects(r, actor, m)
}

func (api *memoryAPI) publishProjectAttached(ctx context.Context, actor memoryActor, memoryID, projectID string) {
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "translation_memory_project_attached",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"projectId":  projectID,
			"resourceId": memoryID,
		},
		TargetID:   projectID,
		TargetKind: "project",
	})
}

func (api *memoryAPI) detachMemoryProject(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "edit", true, true); denied {
		return nil, 0, err
	}
	projectID, err := api.ownedMemoryProject(r.Context(), actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	tag, err := api.pool.Exec(r.Context(), `delete from project_memories where memory_id=$1 and project_id=$2 and organization_id=$3`, m.ID, projectID, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() > 0 {
		api.publishActivity(r.Context(), activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "translation_memory_project_detached",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"projectId":  projectID,
				"resourceId": m.ID,
			},
			TargetID:   projectID,
			TargetKind: "project",
		})
	}
	return nil, 204, nil
}

func (api *memoryAPI) denyMemoryAction(ctx context.Context, actor memoryActor, m memoryRecord, action string, requireNative, rejectArchived bool) (bool, error) {
	if !actor.canWriteMemories() {
		return true, api.rejectMemoryAction(ctx, actor, m, action, "unauthorized", memoryFailure(403, "forbidden", "Insufficient permissions"))
	}
	if requireNative {
		if err := requireNativeMemory(m); err != nil {
			return true, api.rejectMemoryAction(ctx, actor, m, action, "read_only", err)
		}
	}
	if rejectArchived && m.Status == "archived" {
		return true, api.rejectMemoryAction(ctx, actor, m, action, "archived", memoryFailure(403, "memory_action_archived", "This translation memory is archived"))
	}
	return false, nil
}

func (api *memoryAPI) rejectMemoryAction(ctx context.Context, actor memoryActor, m memoryRecord, action, reason string, err error) error {
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      "translation_memory_action_rejected",
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"action":     action,
			"reason":     reason,
			"resourceId": m.ID,
		},
		TargetID:   m.ID,
		TargetKind: "translation_memory",
	})
	return err
}

// attachNativeMemoryEntryStats sets the entry count, languages, source languages and main source
// language of each native memory. A memory can have millions of entries but few language pairs, so
// it reads the entries once, grouped by pair, and takes them all from the pairs.
func (api *memoryAPI) attachNativeMemoryEntryStats(ctx context.Context, records []memoryRecord) error {
	nativeIDs := make([]string, 0, len(records))
	limits := map[string][]string{}
	for _, record := range records {
		if record.Source == "native" {
			nativeIDs = append(nativeIDs, record.ID)
			if record.readLocales != nil {
				limits[record.ID] = record.readLocales
			}
		}
	}
	if len(nativeIDs) == 0 {
		return nil
	}

	countByMemory := make(map[string]int, len(nativeIDs))
	localeCoverageByMemory := make(map[string][]string, len(nativeIDs))
	sourceLocalesByMemory := make(map[string][]string, len(nativeIDs))
	sourceLocaleByMemory := make(map[string]string, len(nativeIDs))
	for _, id := range nativeIDs {
		countByMemory[id] = 0
		sourceLocalesByMemory[id] = []string{}
		localeCoverageByMemory[id] = []string{}
	}

	rows, err := api.pool.Query(ctx, `
		with locale_pairs as (
			select memory_id, source_locale, target_locale, count(*) as entries
			from memory_entries
			where memory_id = any($1::uuid[])
			group by memory_id, source_locale, target_locale
		)
		select p.memory_id,
			(sum(p.entries) filter (where l.is_source))::int,
			coalesce(array_agg(distinct l.locale order by l.locale) filter (where l.locale <> ''), '{}'::text[]),
			coalesce(array_agg(distinct l.locale order by l.locale) filter (where l.is_source and l.locale <> ''), '{}'::text[]),
			(array_agg(p.source_locale order by p.entries desc, p.source_locale) filter (where l.is_source))[1]
		from locale_pairs p
		cross join lateral (values (p.source_locale, true), (p.target_locale, false)) l(locale, is_source)
		where not $2::jsonb ? p.memory_id::text or $2::jsonb->(p.memory_id::text) ? p.target_locale
		group by p.memory_id`, nativeIDs, limits)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var memoryID string
		var count int
		var localeCoverage, sourceLocales []string
		var sourceLocale string
		if scanErr := rows.Scan(&memoryID, &count, &localeCoverage, &sourceLocales, &sourceLocale); scanErr != nil {
			return scanErr
		}
		countByMemory[memoryID] = count
		sourceLocaleByMemory[memoryID] = sourceLocale
		if localeCoverage == nil {
			localeCoverage = []string{}
		}
		localeCoverageByMemory[memoryID] = localeCoverage
		sourceLocalesByMemory[memoryID] = sourceLocales
	}
	if err := rows.Err(); err != nil {
		return err
	}

	for i := range records {
		if records[i].Source != "native" {
			continue
		}
		count := countByMemory[records[i].ID]
		records[i].SegmentCount = &count
		records[i].LocaleCoverage = localeCoverageByMemory[records[i].ID]
		records[i].SourceLocales = sourceLocalesByMemory[records[i].ID]
		// The language chosen for the memory comes before the one most of its entries have.
		if records[i].SourceLocale == nil {
			records[i].SourceLocale = optionalNonEmpty(sourceLocaleByMemory[records[i].ID])
		}
		records[i].addChosenLocales()
	}
	return nil
}

func (api *memoryAPI) attachMemoryProjectCounts(ctx context.Context, actor memoryActor, records []memoryRecord) error {
	if len(records) == 0 {
		return nil
	}
	ids := make([]string, len(records))
	index := make(map[string]int, len(records))
	for i, record := range records {
		ids[i] = record.ID
		index[record.ID] = i
	}
	rows, err := api.pool.Query(ctx, `select a.memory_id, count(*) from project_memories a join projects p on p.id=a.project_id where a.memory_id=any($1::uuid[]) and a.organization_id=$2 and `+memoryProjectAccessSQL(2, 3, 4)+` group by a.memory_id`, ids, actor.organizationID, actor.orgWideAccess(), actor.userID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var memoryID string
		var count int
		if scanErr := rows.Scan(&memoryID, &count); scanErr != nil {
			return scanErr
		}
		if i, ok := index[memoryID]; ok {
			records[i].ProjectCount = count
		}
	}
	return rows.Err()
}

type projectMemoryAttachment struct {
	MemoryID    string `json:"memoryId"`
	MemoryName  string `json:"memoryName"`
	Source      string `json:"source"`
	Status      string `json:"status"`
	Priority    int    `json:"priority"`
	Writable    bool   `json:"writable"`
	Role        string `json:"role"`
	AutoPromote bool   `json:"autoPromote"`
	// MatchPenalty is how many points the memory's match scores lose in this project.
	MatchPenalty int `json:"matchPenalty"`
	// PendingPromotionCount, on a Master TM, counts approved translations it does not hold yet.
	PendingPromotionCount *int `json:"pendingPromotionCount"`
}

// listProjectMemoryAttachments lists the memories attached to one project with their roles, in
// search order. Each Master TM carries how many approved translations wait for promotion.
func (api *memoryAPI) listProjectMemoryAttachments(r *http.Request, actor memoryActor) (any, int, error) {
	ctx := r.Context()
	projectID, err := api.ownedMemoryProject(ctx, actor, r.PathValue("projectId"))
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(ctx, `select m.id::text, m.name, m.source, m.status, a.priority, a.writable, a.master_promotion, a.match_penalty from project_memories a join memories m on m.id=a.memory_id and m.organization_id=a.organization_id where a.project_id=$1 and a.organization_id=$2 order by a.priority, a.created_at, m.id`, projectID, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	attachments, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (projectMemoryAttachment, error) {
		var a projectMemoryAttachment
		var masterPromotion string
		err := row.Scan(&a.MemoryID, &a.MemoryName, &a.Source, &a.Status, &a.Priority, &a.Writable, &masterPromotion, &a.MatchPenalty)
		a.Role = projectmemory.Role(a.Writable, masterPromotion)
		a.AutoPromote = masterPromotion == projectmemory.MasterPromotionAuto
		return a, err
	})
	if err != nil {
		return nil, 0, err
	}
	for i := range attachments {
		if attachments[i].Role != projectmemory.RoleMaster {
			continue
		}
		count, err := projectmemory.PendingPromotionCount(ctx, api.pool, actor.organizationID, projectID, attachments[i].MemoryID)
		if err != nil {
			return nil, 0, err
		}
		attachments[i].PendingPromotionCount = &count
	}
	return map[string]any{"attachments": attachments}, 200, nil
}
