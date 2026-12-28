package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"
)

// A project uses its memories in priority order, lowest number first: when two of them hold an
// equally good match for a string, the first one wins. The order belongs to the project, so one
// memory can be first in a project and last in another.

const (
	memoryMaxProjectBatch = 200
	// memoryMaxProjectOrder is the most memories one project's order can hold.
	memoryMaxProjectOrder       = 500
	memoryAssignableProjects    = 20
	memoryProjectSearchMaxRunes = 200
)

// memoryProjectOrderSQL is the order a project (alias a, of project_memories) searches its memories in.
const memoryProjectOrderSQL = `a.priority, a.created_at, a.memory_id`

// memoryProjectMemory is one of the memories a project uses.
type memoryProjectMemory struct {
	MemoryID string `json:"memoryId"`
	Name     string `json:"name"`
	Priority int    `json:"priority"`
}

// projectMemoryOrders lists the memories each project uses, in order. Memories the actor cannot
// open are left out.
func (api *memoryAPI) projectMemoryOrders(ctx context.Context, actor memoryActor, projectIDs []string) (map[string][]memoryProjectMemory, error) {
	orders := make(map[string][]memoryProjectMemory, len(projectIDs))
	if len(projectIDs) == 0 {
		return orders, nil
	}
	rows, err := api.pool.Query(ctx, `select a.project_id, m.id::text, m.name, a.priority
from project_memories a join memories m on m.id=a.memory_id
where a.project_id=any($4::text[]) and a.organization_id=$1 and `+memoryAccessPredicate("m", 1, 2, 3)+`
order by a.project_id, `+memoryProjectOrderSQL, actor.organizationID, actor.userID, actor.orgWideAccess(), projectIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var projectID string
		var item memoryProjectMemory
		if err := rows.Scan(&projectID, &item.MemoryID, &item.Name, &item.Priority); err != nil {
			return nil, err
		}
		orders[projectID] = append(orders[projectID], item)
	}
	return orders, rows.Err()
}

type assignableMemoryProject struct {
	ProjectID     string                `json:"projectId"`
	ProjectName   string                `json:"projectName"`
	SourceLocale  *string               `json:"sourceLocale"`
	TargetLocales []string              `json:"targetLocales"`
	Memories      []memoryProjectMemory `json:"memories"`
}

// listAssignableMemoryProjects searches the projects that do not use the memory yet, with their
// languages and the memories they use now. total counts every project that matches.
func (api *memoryAPI) listAssignableMemoryProjects(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if !actor.canWriteMemories() {
		return nil, 0, memoryFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeMemory(m); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	search := trimMemoryInput(r.URL.Query().Get("search"))
	if len([]rune(search)) > memoryProjectSearchMaxRunes {
		return nil, 0, memoryFailure(400, "invalid_memory_query", "Invalid memory query")
	}
	rows, err := api.pool.Query(ctx, `select p.id, p.name, p.source_locale, p.target_locales, count(*) over()
from projects p
where p.organization_id=$1 and p.source='native' and p.is_active
	and not exists(select 1 from project_memories a where a.project_id=p.id and a.memory_id=$2)
	and ($3='' or p.name ilike $4 escape '\')
order by lower(p.name), p.id
limit $5`, actor.organizationID, m.ID, search, "%"+escapeEditorCatIlike(search)+"%", memoryAssignableProjects)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	projects := []assignableMemoryProject{}
	ids := []string{}
	total := 0
	for rows.Next() {
		project := assignableMemoryProject{TargetLocales: []string{}, Memories: []memoryProjectMemory{}}
		var targets []byte
		if err := rows.Scan(&project.ProjectID, &project.ProjectName, &project.SourceLocale, &targets, &total); err != nil {
			return nil, 0, err
		}
		if len(targets) > 0 {
			_ = json.Unmarshal(targets, &project.TargetLocales)
		}
		projects = append(projects, project)
		ids = append(ids, project.ProjectID)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	orders, err := api.projectMemoryOrders(ctx, actor, ids)
	if err != nil {
		return nil, 0, err
	}
	for i := range projects {
		if order := orders[projects[i].ProjectID]; order != nil {
			projects[i].Memories = order
		}
	}
	return map[string]any{"projects": projects, "total": total}, 200, nil
}

type memoryProjectOrder struct {
	ProjectID string   `json:"projectId"`
	MemoryIDs []string `json:"memoryIds"`
}

type memoryProjectsPayload struct {
	// Attach adds the memory to projects, after the memories each one already uses.
	Attach []memoryAttachmentPayload `json:"attach"`
	// Update changes the role, promotion or penalty in projects that use the memory. Fields left
	// out keep their value.
	Update []memoryAttachmentPayload `json:"update"`
	Detach []string                  `json:"detach"`
	// Orders sets the whole memory order of projects that use the memory.
	Orders []memoryProjectOrder `json:"orders"`
}

// normalize checks the payload and returns every project it names, sorted. A project is attached,
// updated or detached at most once, and ordered at most once.
func (p *memoryProjectsPayload) normalize() ([]string, error) {
	changed, ordered := map[string]bool{}, map[string]bool{}
	claim := func(raw string) (string, error) {
		id := normalizeMemoryProjectID(raw)
		if id == "" || changed[id] {
			return "", invalidMemory()
		}
		changed[id] = true
		return id, nil
	}
	for _, list := range [][]memoryAttachmentPayload{p.Attach, p.Update} {
		for i := range list {
			// An order is the only way to set a priority here.
			if list[i].Priority != nil {
				return nil, invalidMemory()
			}
			if err := list[i].validate(); err != nil {
				return nil, err
			}
			id, err := claim(list[i].ProjectID)
			if err != nil {
				return nil, err
			}
			list[i].ProjectID = id
		}
	}
	for i := range p.Detach {
		id, err := claim(p.Detach[i])
		if err != nil {
			return nil, err
		}
		p.Detach[i] = id
	}
	if len(changed) > memoryMaxProjectBatch || len(p.Orders) > memoryMaxProjectBatch {
		return nil, invalidMemory()
	}
	ids := make([]string, 0, memoryMaxProjectBatch)
	for id := range changed {
		ids = append(ids, id)
	}
	for i := range p.Orders {
		order := &p.Orders[i]
		id := normalizeMemoryProjectID(order.ProjectID)
		if id == "" || ordered[id] || slices.Contains(p.Detach, id) || len(order.MemoryIDs) == 0 || len(order.MemoryIDs) > memoryMaxProjectOrder {
			return nil, invalidMemory()
		}
		for _, memoryID := range order.MemoryIDs {
			if !validMemoryID(memoryID) {
				return nil, invalidMemory()
			}
		}
		ordered[id], order.ProjectID = true, id
		if !changed[id] {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 || len(ids) > memoryMaxProjectBatch {
		return nil, invalidMemory()
	}
	slices.Sort(ids)
	return ids, nil
}

// staleMemoryProjects refuses a save made from a list that changed since.
func staleMemoryProjects() error {
	return memoryFailure(409, "memory_projects_stale", "The projects or their memories changed. Reload and try again")
}

// saveMemoryProjects applies every change of the memory's projects dialog at once: projects to
// add and remove, how each uses the memory, and the order each searches its memories in. Either
// all of it is saved or none.
func (api *memoryAPI) saveMemoryProjects(r *http.Request, actor memoryActor, m memoryRecord) (any, int, error) {
	if denied, err := api.denyMemoryAction(r.Context(), actor, m, "edit", true, true); denied {
		return nil, 0, err
	}
	var payload memoryProjectsPayload
	if err := readMemoryBody(r, []string{"attach", "update", "detach", "orders"}, &payload); err != nil {
		return nil, 0, err
	}
	projectIDs, err := payload.normalize()
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	var attached, detached []string
	err = pgx.BeginFunc(ctx, api.pool, func(tx pgx.Tx) error {
		// The memory's row, then the projects' in ID order: two saves lock in the same order.
		if err := tx.QueryRow(ctx, `select status from memories where id=$1 and organization_id=$2 for share`, m.ID, actor.organizationID).Scan(&m.Status); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return missingMemory()
			}
			return err
		}
		if m.Status == "archived" {
			return memoryFailure(403, "memory_action_archived", "This translation memory is archived")
		}
		rows, err := tx.Query(ctx, `select p.id from projects p where p.id=any($4::text[]) and p.organization_id=$1 and ($3 or `+linkedProjectAccessSQL(1, 2)+`) order by p.id for update`, actor.organizationID, actor.userID, actor.orgWideAccess(), projectIDs)
		if err != nil {
			return err
		}
		found, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		if len(found) != len(projectIDs) {
			return missingMemoryProject()
		}
		if len(payload.Detach) > 0 {
			rows, err := tx.Query(ctx, `delete from project_memories where memory_id=$1 and organization_id=$2 and project_id=any($3::text[]) returning project_id`, m.ID, actor.organizationID, payload.Detach)
			if err != nil {
				return err
			}
			if detached, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
				return err
			}
		}
		if err := saveMemoryAttachments(ctx, tx, actor, m, payload); err != nil {
			return err
		}
		return reorderProjectMemories(ctx, tx, actor, payload.Orders)
	})
	if err != nil {
		return nil, 0, err
	}
	for _, list := range [][]memoryAttachmentPayload{payload.Attach, payload.Update} {
		for _, change := range list {
			attached = append(attached, change.ProjectID)
		}
	}
	for _, projectID := range attached {
		api.publishMemoryProjectActivity(ctx, actor, m.ID, projectID, "translation_memory_project_attached")
	}
	for _, projectID := range detached {
		api.publishMemoryProjectActivity(ctx, actor, m.ID, projectID, "translation_memory_project_detached")
	}
	return api.listMemoryProjects(r, actor, m)
}

// saveMemoryAttachments adds and updates the memory's attachments. A project to attach that
// already uses the memory is updated; one to update that no longer does is refused as stale.
func saveMemoryAttachments(ctx context.Context, tx pgx.Tx, actor memoryActor, m memoryRecord, payload memoryProjectsPayload) error {
	changes := slices.Concat(payload.Attach, payload.Update)
	if len(changes) == 0 {
		return nil
	}
	ids := make([]string, len(changes))
	for i, change := range changes {
		ids[i] = change.ProjectID
	}
	rows, err := tx.Query(ctx, `select project_id, writable, master_promotion, match_penalty from project_memories where memory_id=$1 and organization_id=$2 and project_id=any($3::text[]) order by project_id for update`, m.ID, actor.organizationID, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	type stored struct {
		attachmentState
		penalty int
	}
	current := map[string]stored{}
	for rows.Next() {
		var id string
		var state stored
		if err := rows.Scan(&id, &state.writable, &state.masterPromotion, &state.penalty); err != nil {
			return err
		}
		current[id] = state
	}
	if err := rows.Err(); err != nil {
		return err
	}
	writable := make([]bool, len(changes))
	promotions := make([]string, len(changes))
	penalties := make([]int32, len(changes))
	for i, change := range changes {
		state, exists := current[change.ProjectID]
		if !exists && i >= len(payload.Attach) {
			return staleMemoryProjects()
		}
		next := change.resolve(nil)
		if exists {
			next = change.resolve(&state.attachmentState)
		}
		if err := checkMasterMemory(change, next, m); err != nil {
			return err
		}
		penalty := state.penalty
		if change.MatchPenalty != nil {
			penalty = *change.MatchPenalty
		}
		writable[i], promotions[i], penalties[i] = next.writable, next.masterPromotion, int32(penalty)
	}
	_, err = tx.Exec(ctx, `insert into project_memories (organization_id, project_id, memory_id, priority, writable, master_promotion, match_penalty)
select $1, c.project_id, $2, coalesce((select max(a.priority)+1 from project_memories a where a.project_id=c.project_id), 0), c.writable, c.master_promotion, c.match_penalty
from unnest($3::text[], $4::boolean[], $5::text[], $6::int[]) as c(project_id, writable, master_promotion, match_penalty)
on conflict (project_id, memory_id) do update set writable=excluded.writable, master_promotion=excluded.master_promotion, match_penalty=excluded.match_penalty, updated_at=now()`,
		actor.organizationID, m.ID, ids, writable, promotions, penalties)
	return err
}

// reorderProjectMemories sets the order projects search their memories in. Each list must hold
// exactly the memories the project uses now, so an order chosen before someone else's change is
// refused.
func reorderProjectMemories(ctx context.Context, tx pgx.Tx, actor memoryActor, orders []memoryProjectOrder) error {
	if len(orders) == 0 {
		return nil
	}
	projectIDs := make([]string, len(orders))
	for i, order := range orders {
		projectIDs[i] = order.ProjectID
	}
	rows, err := tx.Query(ctx, `select a.project_id, array_agg(a.memory_id::text) from project_memories a where a.project_id=any($1::text[]) and a.organization_id=$2 group by a.project_id`, projectIDs, actor.organizationID)
	if err != nil {
		return err
	}
	defer rows.Close()
	current := map[string][]string{}
	for rows.Next() {
		var projectID string
		var memoryIDs []string
		if err := rows.Scan(&projectID, &memoryIDs); err != nil {
			return err
		}
		slices.Sort(memoryIDs)
		current[projectID] = memoryIDs
	}
	if err := rows.Err(); err != nil {
		return err
	}
	var projects, memories []string
	var positions []int32
	for _, order := range orders {
		if !slices.Equal(slices.Sorted(slices.Values(order.MemoryIDs)), current[order.ProjectID]) {
			return staleMemoryProjects()
		}
		for position, memoryID := range order.MemoryIDs {
			projects = append(projects, order.ProjectID)
			memories = append(memories, memoryID)
			positions = append(positions, int32(position))
		}
	}
	_, err = tx.Exec(ctx, `update project_memories a set priority=o.position, updated_at=now()
from unnest($2::text[], $3::uuid[], $4::int[]) as o(project_id, memory_id, position)
where a.organization_id=$1 and a.project_id=o.project_id and a.memory_id=o.memory_id and a.priority<>o.position`,
		actor.organizationID, projects, memories, positions)
	return err
}

func (api *memoryAPI) publishMemoryProjectActivity(ctx context.Context, actor memoryActor, memoryID, projectID, eventType string) {
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      eventType,
		OrganizationID: actor.organizationID,
		Payload:        map[string]any{"projectId": projectID, "resourceId": memoryID},
		TargetID:       projectID,
		TargetKind:     "project",
	})
}
