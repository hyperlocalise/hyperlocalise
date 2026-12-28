package main

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"
)

// Pinned projects: each person keeps their own at the top of the project list. The lists say which
// are pinned (`isPinned`) and keep their order, so a client that doesn't know pins sees no change.

type projectPinBody struct {
	IsPinned *bool `json:"isPinned"`
}

// setProjectPinHandler serves `PUT /v1/orgs/{slug}/projects/{projectId}/pin`: it pins a project for
// the person who asks, or unpins it. Anyone who can read the project may.
func (api *projectAPI) setProjectPinHandler(r *http.Request, actor projectActor) (any, int, error) {
	projectID, err := api.pinnableProjectID(r, actor)
	if err != nil {
		return nil, 0, err
	}
	var body projectPinBody
	if err := decodeProjectBody(r, &body); err != nil {
		return nil, 0, err
	}
	if body.IsPinned == nil {
		return nil, 0, invalidProjectPayload()
	}
	statement := `
		insert into project_pins (user_id, organization_id, project_id) values ($1, $2, $3)
		on conflict do nothing`
	if !*body.IsPinned {
		statement = `delete from project_pins where user_id = $1 and organization_id = $2 and project_id = $3`
	}
	if _, err := api.pool.Exec(r.Context(), statement, actor.userID, actor.organizationID, projectID); err != nil {
		return nil, 0, fmt.Errorf("set project pin: %w", err)
	}
	return map[string]any{"pin": map[string]any{"projectId": projectID, "isPinned": *body.IsPinned}}, http.StatusOK, nil
}

// pinnableProjectID is the ID a pin is saved under. A live TMS project is not looked up: the pin
// only marks a project that the TMS lists for the person.
func (api *projectAPI) pinnableProjectID(r *http.Request, actor projectActor) (string, error) {
	raw := r.PathValue("projectId")
	if id, live := parseLiveProjectID(raw); live {
		projectID := encodeLiveProjectID(id.providerKind, id.externalProjectID)
		if len(projectID) > 256 {
			return "", projectNotFound()
		}
		return projectID, nil
	}
	projectID, err := normalizedNativeProjectID(raw)
	if err != nil {
		return "", err
	}
	var exists bool
	if err := api.pool.QueryRow(r.Context(), `
		select exists(
			select 1 from projects p
			where p.id = $1 and p.organization_id = $2 and p.source = 'native'
				and `+formatProjectReadAccessSQL(3, 4, 2)+`
		)`, projectID, actor.organizationID, actor.canReadAllTeams(), actor.userID).Scan(&exists); err != nil {
		return "", fmt.Errorf("find project to pin: %w", err)
	}
	if !exists {
		return "", projectNotFound()
	}
	return projectID, nil
}

// pinnedLiveProjectIDs lists the TMS projects the person pinned.
func pinnedLiveProjectIDs(ctx context.Context, db dictionaryDB, actor projectActor) (map[string]bool, error) {
	rows, err := db.Query(ctx, `
		select project_id from project_pins
		where user_id = $1 and organization_id = $2 and starts_with(project_id, $3)`,
		actor.userID, actor.organizationID, liveProjectIDPrefix)
	if err != nil {
		return nil, fmt.Errorf("list pinned TMS projects: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("list pinned TMS projects: %w", err)
	}
	pinned := make(map[string]bool, len(ids))
	for _, id := range ids {
		pinned[id] = true
	}
	return pinned, nil
}
