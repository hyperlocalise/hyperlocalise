package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"
)

// A project uses its glossaries in priority order, lowest number first: when two of them hold
// the same term, the first one wins.

const glossaryMaxProjectBatch = 200

// glossaryProjectGlossary is one of the glossaries a project uses.
type glossaryProjectGlossary struct {
	GlossaryID     string   `json:"glossaryId"`
	Name           string   `json:"name"`
	Priority       int      `json:"priority"`
	LocaleCoverage []string `json:"localeCoverage"`
	// Icon is nil for a glossary that keeps its automatic icon.
	Icon *projectIcon `json:"icon"`
}

const glossaryProjectOrderSQL = `a.priority, a.created_at, a.glossary_id`

// attachProjectGlossaryOrders fills in every glossary each project uses, in order. Glossaries the
// actor cannot see are left out.
func (api *glossaryAPI) attachProjectGlossaryOrders(ctx context.Context, actor glossaryActor, projects []glossaryProjectRecord) error {
	if len(projects) == 0 {
		return nil
	}
	ids := make([]string, len(projects))
	index := map[string]int{}
	for i := range projects {
		ids[i] = projects[i].ProjectID
		index[ids[i]] = i
		projects[i].Glossaries = []glossaryProjectGlossary{}
	}
	rows, err := api.pool.Query(ctx, `select a.project_id, g.id, g.name, a.priority, g.locale_coverage, g.icon from project_glossaries a join glossaries g on g.id=a.glossary_id
where a.project_id=any($4::text[]) and a.organization_id=$1 and `+glossaryAccessPredicate("g", 1, 2, 3)+` order by a.project_id, `+glossaryProjectOrderSQL, actor.organizationID, actor.userID, actor.orgWideAccess(), ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var projectID string
		var item glossaryProjectGlossary
		var coverage, icon []byte
		if err := rows.Scan(&projectID, &item.GlossaryID, &item.Name, &item.Priority, &coverage, &icon); err != nil {
			return err
		}
		item.Icon = storedProjectIcon(icon)
		item.LocaleCoverage = []string{}
		_ = json.Unmarshal(coverage, &item.LocaleCoverage)
		projects[index[projectID]].Glossaries = append(projects[index[projectID]].Glossaries, item)
	}
	return rows.Err()
}

type glossaryProjectOrder struct {
	ProjectID   string   `json:"projectId"`
	GlossaryIDs []string `json:"glossaryIds"`
}

type glossaryProjectsPayload struct {
	Attach []string               `json:"attach"`
	Detach []string               `json:"detach"`
	Orders []glossaryProjectOrder `json:"orders"`
}

// projectIDs returns every project the payload names, sorted so concurrent saves lock rows in
// one order. A project can be attached or detached, not both, and reordered once.
func (p *glossaryProjectsPayload) projectIDs() ([]string, error) {
	moves, ordered := map[string]bool{}, map[string]bool{}
	for _, list := range [][]string{p.Attach, p.Detach} {
		for i, id := range list {
			id = normalizeGlossaryProjectID(id)
			if id == "" || moves[id] {
				return nil, invalidGlossary()
			}
			moves[id], list[i] = true, id
		}
	}
	ids := make([]string, 0, len(moves))
	for id := range moves {
		ids = append(ids, id)
	}
	for i := range p.Orders {
		id := normalizeGlossaryProjectID(p.Orders[i].ProjectID)
		if id == "" || ordered[id] || slices.Contains(p.Detach, id) || len(p.Orders[i].GlossaryIDs) == 0 {
			return nil, invalidGlossary()
		}
		for _, glossaryID := range p.Orders[i].GlossaryIDs {
			if !validGlossaryID(glossaryID) {
				return nil, invalidGlossary()
			}
		}
		ordered[id], p.Orders[i].ProjectID = true, id
		if !moves[id] {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 || len(ids) > glossaryMaxProjectBatch {
		return nil, invalidGlossary()
	}
	slices.Sort(ids)
	return ids, nil
}

// saveGlossaryProjects applies every change of the Manage projects dialog at once: projects to
// add and remove, and the glossary order of the projects that use this glossary.
func (api *glossaryAPI) saveGlossaryProjects(r *http.Request, actor glossaryActor, g glossaryRecord) (any, int, error) {
	if !actor.canManageGlossaries() {
		return nil, 0, glossaryFailure(403, "forbidden", "Insufficient permissions")
	}
	if err := requireNativeGlossary(g); err != nil {
		return nil, 0, err
	}
	var payload glossaryProjectsPayload
	if err := readGlossaryBody(r, []string{"attach", "detach", "orders"}, &payload); err != nil {
		return nil, 0, err
	}
	projectIDs, err := payload.projectIDs()
	if err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	tx, err := api.pool.Begin(ctx)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := lockGlossary(ctx, tx, actor, g.ID); err != nil {
		return nil, 0, err
	}
	names := map[string]string{}
	for _, projectID := range projectIDs {
		if _, err := ownedGlossaryProject(ctx, tx, actor, projectID); err != nil {
			return nil, 0, err
		}
		var name, source string
		var sourceLocale *string
		err := tx.QueryRow(ctx, `select name, source, source_locale from projects where id=$1 and organization_id=$2 for update`, projectID, actor.organizationID).Scan(&name, &source, &sourceLocale)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, missingGlossaryProject()
		}
		if err != nil {
			return nil, 0, err
		}
		names[projectID] = name
		if slices.Contains(payload.Attach, projectID) {
			if err := checkGlossaryProjectFits(g, source, sourceLocale); err != nil {
				return nil, 0, err
			}
		}
	}

	attached, detached, reordered := []string{}, []string{}, []string{}
	for _, projectID := range payload.Detach {
		tag, err := tx.Exec(ctx, `delete from project_glossaries where glossary_id=$1 and project_id=$2 and organization_id=$3`, g.ID, projectID, actor.organizationID)
		if err != nil {
			return nil, 0, err
		}
		if tag.RowsAffected() > 0 {
			detached = append(detached, projectID)
		}
	}
	for _, projectID := range payload.Attach {
		added, err := appendProjectGlossary(ctx, tx, actor, g.ID, projectID)
		if err != nil {
			return nil, 0, err
		}
		if added {
			attached = append(attached, projectID)
		}
	}
	if g.ControlLevel == "team" && len(detached) > 0 {
		var native int
		if err := tx.QueryRow(ctx, `select count(*) from project_glossaries a join projects p on p.id=a.project_id where a.glossary_id=$1 and p.source='native'`, g.ID).Scan(&native); err != nil {
			return nil, 0, err
		}
		if native == 0 {
			return nil, 0, glossaryFailure(403, "glossary_team_project_required", "Team glossaries must attach at least one accessible project")
		}
	}
	for _, order := range payload.Orders {
		changed, err := reorderProjectGlossaries(ctx, tx, actor, order)
		if err != nil {
			return nil, 0, err
		}
		if changed && !slices.Contains(attached, order.ProjectID) {
			reordered = append(reordered, order.ProjectID)
		}
	}
	if len(attached)+len(detached)+len(reordered) > 0 {
		if err := recordGlossaryProjectsChanged(ctx, tx, actor, g.ID, names, attached, detached, reordered); err != nil {
			return nil, 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, err
	}
	api.bumpGlossaryCache(ctx, actor, g.ID)
	for _, projectID := range attached {
		api.publishGlossaryProjectActivity(ctx, actor, g.ID, projectID, "glossary_project_attached")
	}
	for _, projectID := range detached {
		api.publishGlossaryProjectActivity(ctx, actor, g.ID, projectID, "glossary_project_detached")
	}
	return api.listGlossaryProjects(r, actor, g)
}

func checkGlossaryProjectFits(g glossaryRecord, projectSource string, projectLocale *string) error {
	if projectLocale == nil || *projectLocale != g.SourceLocale {
		return glossaryFailure(400, "glossary_source_locale_mismatch", "The selected project uses a different source locale")
	}
	if g.ControlLevel == "team" && projectSource != "native" {
		return glossaryFailure(400, "glossary_team_native_project_required", "Team glossaries must attach to Hyperlocalise-owned projects")
	}
	return nil
}

// appendProjectGlossary adds a glossary after the ones the project already uses. It reports
// false when the project uses it already.
func appendProjectGlossary(ctx context.Context, db dictionaryDB, actor glossaryActor, glossaryID, projectID string) (bool, error) {
	tag, err := db.Exec(ctx, `insert into project_glossaries (organization_id, project_id, glossary_id, priority)
select $1,$2,$3,coalesce((select max(priority)+1 from project_glossaries where project_id=$2),0)
on conflict (project_id, glossary_id) do nothing`, actor.organizationID, projectID, glossaryID)
	return err == nil && tag.RowsAffected() > 0, err
}

// reorderProjectGlossaries sets the project's glossary order. The list must hold exactly the
// glossaries the project uses now, so an order chosen before someone else's change is refused.
func reorderProjectGlossaries(ctx context.Context, db dictionaryDB, actor glossaryActor, order glossaryProjectOrder) (bool, error) {
	rows, err := db.Query(ctx, `select a.glossary_id::text from project_glossaries a where a.project_id=$1 and a.organization_id=$2 order by `+glossaryProjectOrderSQL, order.ProjectID, actor.organizationID)
	if err != nil {
		return false, err
	}
	current, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return false, err
	}
	wanted, sorted := slices.Sorted(slices.Values(order.GlossaryIDs)), slices.Sorted(slices.Values(current))
	if !slices.Equal(wanted, sorted) {
		return false, glossaryFailure(409, "glossary_order_stale", "The project's glossaries changed. Reload and set the order again")
	}
	if _, err := db.Exec(ctx, `update project_glossaries a set priority=o.position-1, updated_at=now()
from unnest($3::uuid[]) with ordinality o(glossary_id, position)
where a.project_id=$1 and a.organization_id=$2 and a.glossary_id=o.glossary_id and a.priority<>o.position-1`, order.ProjectID, actor.organizationID, order.GlossaryIDs); err != nil {
		return false, err
	}
	return !slices.Equal(order.GlossaryIDs, current), nil
}

// recordGlossaryProjectsChanged adds a change of the glossary's projects to its history, and logs
// the projects for their open editors. Call it in the transaction that writes the change.
func recordGlossaryProjectsChanged(ctx context.Context, db dictionaryDB, actor glossaryActor, glossaryID string, names map[string]string, attached, detached, reordered []string) error {
	named := func(ids []string) []map[string]string {
		out := []map[string]string{}
		for _, id := range ids {
			out = append(out, map[string]string{"projectId": id, "projectName": names[id]})
		}
		return out
	}
	if err := actor.languageLog().Projects(ctx, db, slices.Concat(attached, detached, reordered)...); err != nil {
		return err
	}
	return appendGlossaryHistory(ctx, db, glossaryHistoryInput{
		organizationID: actor.organizationID, glossaryID: glossaryID, resourceKind: "glossary",
		eventType: "projects_changed", actorUserID: actor.userID,
		attributes: map[string]any{"attached": named(attached), "detached": named(detached), "reordered": named(reordered)},
	})
}

func (api *glossaryAPI) publishGlossaryProjectActivity(ctx context.Context, actor glossaryActor, glossaryID, projectID, eventType string) {
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      eventType,
		OrganizationID: actor.organizationID,
		Payload:        map[string]any{"projectId": projectID, "resourceId": glossaryID},
		TargetID:       projectID,
		TargetKind:     "project",
	})
}
