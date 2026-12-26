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
	HasProject bool `json:"hasProject"`
	HasContent bool `json:"hasContent"`
	// Up to overviewSetupFilesLimit source files.
	FileCount int `json:"fileCount"`
	// A glossary, or a translation memory that was imported or comes from a connected provider. The
	// empty memory that a new project gets does not count.
	HasLanguageAssets bool `json:"hasLanguageAssets"`
	// A job that translates or reviews was created, and did not fail.
	HasJob       bool `json:"hasJob"`
	HasTeammates bool `json:"hasTeammates"`
	// Translations have left the workspace: see overviewDeliveredSQL.
	HasDelivery bool `json:"hasDelivery"`
	// The workspace is younger than overviewNewWorkspaceDays.
	IsNew bool `json:"isNew"`
}

const (
	overviewSetupFilesLimit  = 100
	overviewNewWorkspaceDays = 60
)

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
                   (select count(*)::int from (
                       select 1 from repository_source_files f where f.organization_id = $1 limit $2
                   ) files),
                   exists(select 1 from glossaries gl where gl.organization_id = $1)
                   or exists(select 1 from memories m where m.organization_id = $1 and m.source = 'external_tms')
                   or exists(select 1 from memory_import_attempts a where a.organization_id = $1
                       and a.operation = 'import' and a.mode = 'apply' and a.status in ('completed', 'partially_successful')),
                   exists(select 1 from jobs j where j.organization_id = $1
                       and j.kind in (`+overviewTranslationJobKindsSQL+`) and j.status not in ('failed', 'cancelled')),
                   (select count(*) from (
                       select 1 from organization_memberships m where m.organization_id = $1 limit 2
                   ) members) > 1,
                   `+overviewDeliveredSQL+`,
                   coalesce((select o.created_at > now() - make_interval(days => $3)
                       from organizations o where o.id = $1), false)`,
			actor.organizationID, overviewSetupFilesLimit, overviewNewWorkspaceDays).
			Scan(&summary.Setup.HasProject, &summary.Setup.HasContent, &summary.Setup.FileCount,
				&summary.Setup.HasLanguageAssets, &summary.Setup.HasJob, &summary.Setup.HasTeammates,
				&summary.Setup.HasDelivery, &summary.Setup.IsNew)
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

const overviewTranslationJobKindsSQL = `'translation', 'review', 'proofread'`

// overviewDeliveredSQL is whether translations have left the workspace once: a release, a download
// of several files, work sent to a connected provider, or a sync that worked after the first
// finished job. An earlier sync only brought source content in. A connected provider's projects
// need no first delivery from here. A download of a single file is not recorded; the web app keeps
// that on the account.
const overviewDeliveredSQL = `(
            exists(select 1 from projects p where p.organization_id = $1 and ` + overviewActiveProjectSQL + `
                and p.source = 'external_tms')
            or exists(select 1 from ota_releases r where r.organization_id = $1 and r.status = 'success')
            or exists(select 1 from projects p join project_translation_builds b on b.project_id = p.id
                where p.organization_id = $1 and b.status = 'finished' and b.file_count > 0 and not b.pseudo)
            or exists(select 1 from jobs j join sync_job_details d on d.job_id = j.id
                where j.organization_id = $1 and j.kind = 'sync' and j.status = 'succeeded' and d.direction = 'push')
            or exists(select 1 from projects p
                join project_content_syncs cs on cs.project_id = p.id
                join project_content_sync_runs r on r.sync_id = cs.id
                where p.organization_id = $1 and r.status = 'succeeded'
                  and r.started_at > (
                      select min(coalesce(j.completed_at, j.updated_at)) from jobs j
                      where j.organization_id = $1 and j.kind in (` + overviewTranslationJobKindsSQL + `)
                        and j.status = 'succeeded'
                  )))`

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
