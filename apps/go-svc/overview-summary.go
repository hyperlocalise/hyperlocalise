package main

import (
	"context"
	"net/http"
	"time"

	"golang.org/x/sync/errgroup"
)

// overviewOpenWork is the open jobs of one kind of project. Native and connected work stay apart:
// a client that also reads a provider's live jobs replaces the connected half with those.
type overviewOpenWork struct {
	OpenJobCount int      `json:"openJobCount"`
	ProjectIDs   []string `json:"projectIds"`
	NextDueAt    *string  `json:"nextDueAt"`
}

// overviewSetup says which first steps the workspace has done, whoever did them.
type overviewSetup struct {
	HasProject   bool `json:"hasProject"`
	HasContent   bool `json:"hasContent"`
	HasTeammates bool `json:"hasTeammates"`
}

type overviewSummary struct {
	Native    overviewOpenWork `json:"native"`
	Connected overviewOpenWork `json:"connected"`
	// Up to overviewProjectIDsLimit projects; ProjectCount is every project.
	ProjectIDs   []string      `json:"projectIds"`
	ProjectCount int           `json:"projectCount"`
	Setup        overviewSetup `json:"setup"`
	// Automations whose latest run failed; null when the reader may not see automations.
	FailedAutomations *int `json:"failedAutomations"`
	ResolvedIssues    int  `json:"resolvedIssues"`
}

func (api *overviewAPI) summaryHandler(r *http.Request, actor overviewActor) (any, int, error) {
	now := time.Now()
	includeAutomations := api.includeAutomations(r.Context(), actor)
	summary := overviewSummary{
		Native:     overviewOpenWork{ProjectIDs: []string{}},
		Connected:  overviewOpenWork{ProjectIDs: []string{}},
		ProjectIDs: []string{},
	}

	g, ctx := errgroup.WithContext(r.Context())
	g.Go(func() error { return api.scanOpenWork(ctx, actor, now, &summary) })
	g.Go(func() error {
		return api.pool.QueryRow(ctx, `
            with visible as (
                select p.id, p.updated_at
                from projects p
                where p.organization_id = $1
                  and `+overviewActiveProjectSQL+`
                  and `+formatProjectReadAccessSQL(2, 3, 1)+`
            )
            select (select count(*)::int from visible),
                   array(select id from visible order by updated_at desc, id limit $4)`,
			actor.organizationID, actor.canReadAllTeams(), actor.userID, overviewProjectIDsLimit).
			Scan(&summary.ProjectCount, &summary.ProjectIDs)
	})
	g.Go(func() error {
		return api.pool.QueryRow(ctx, `
            select exists(select 1 from projects p where p.organization_id = $1 and `+overviewActiveProjectSQL+`),
                   exists(select 1 from projects p where p.organization_id = $1 and `+overviewActiveProjectSQL+`
                       and p.source = 'external_tms')
                   or exists(select 1 from repository_source_files f where f.organization_id = $1)
                   or exists(select 1 from jobs j where j.organization_id = $1),
                   (select count(*) from (
                       select 1 from organization_memberships m where m.organization_id = $1 limit 2
                   ) members) > 1`,
			actor.organizationID).
			Scan(&summary.Setup.HasProject, &summary.Setup.HasContent, &summary.Setup.HasTeammates)
	})
	g.Go(func() error {
		return api.pool.QueryRow(ctx, `
            select count(*)::int
            from issue_sheet_issues i
            join projects p on p.id = i.project_id
            where i.organization_id = $1
              and `+formatProjectReadAccessSQL(2, 3, 1)+`
              and i.resolved_at >= $4
              and i.status not in ('open', 'in_progress')`,
			actor.organizationID, actor.canReadAllTeams(), actor.userID, overviewSince(now)).
			Scan(&summary.ResolvedIssues)
	})
	if includeAutomations {
		g.Go(func() error {
			var failed int
			if err := api.pool.QueryRow(ctx, `
                select count(*)::int
                from workspace_automations a
                cross join lateral (
                    select r.status from workspace_automation_runs r
                    where r.automation_id = a.id
                    order by r.created_at desc
                    limit 1
                ) latest
                where a.organization_id = $1 and a.status = 'active' and latest.status = 'failed'`,
				actor.organizationID).Scan(&failed); err != nil {
				return err
			}
			summary.FailedAutomations = &failed
			return nil
		})
	}
	if err := g.Wait(); err != nil {
		return nil, 0, err
	}
	return map[string]any{"summary": summary}, http.StatusOK, nil
}

// overviewActiveProjectSQL keeps the projects the overview lists: see listPreviewProjects.
const overviewActiveProjectSQL = `p.source in ('native', 'external_tms')
              and p.is_active is distinct from false
              and (p.source <> 'external_tms' or p.external_provider_credential_id is not null)`

// scanOpenWork totals the open jobs the reader can see. The next delivery is the soonest due date
// still ahead; one already past is a risk, not a next delivery.
func (api *overviewAPI) scanOpenWork(ctx context.Context, actor overviewActor, now time.Time, summary *overviewSummary) error {
	rows, err := api.pool.Query(ctx, `
        select e.job_id is not null as connected,
               count(*)::int,
               coalesce(array_agg(distinct j.project_id) filter (where j.project_id is not null), '{}'),
               min(coalesce(e.due_date, j.due_at)) filter (where coalesce(e.due_date, j.due_at) >= $4)
        from jobs j
        left join external_job_details e on e.job_id = j.id
        left join projects p on p.id = j.project_id and p.organization_id = j.organization_id
        where `+overviewJobsVisibleSQL()+`
          and `+overviewSyncedJobVisibleSQL()+`
          and j.status in (`+overviewOpenJobStatusesSQL+`)
        group by 1`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, now)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var connected bool
		var work overviewOpenWork
		var nextDueAt *time.Time
		if err := rows.Scan(&connected, &work.OpenJobCount, &work.ProjectIDs, &nextDueAt); err != nil {
			return err
		}
		work.NextDueAt = overviewOptionalISO(nextDueAt)
		if connected {
			summary.Connected = work
		} else {
			summary.Native = work
		}
	}
	return rows.Err()
}
