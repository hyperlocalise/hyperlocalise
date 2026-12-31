package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

func (api *overviewAPI) projectsHandler(r *http.Request, actor overviewActor) (any, int, error) {
	projects, err := api.listPreviewProjects(r.Context(), actor, parseOverviewProjectIDs(r.URL.Query()["id"]))
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"projects": projects}, http.StatusOK, nil
}

func parseOverviewProjectIDs(values []string) []string {
	ids := make([]string, 0, len(values))
	seen := make(map[string]struct{}, len(values))
	for _, value := range values {
		id := strings.TrimSpace(value)
		if id == "" {
			continue
		}
		if _, exists := seen[id]; exists {
			continue
		}
		seen[id] = struct{}{}
		ids = append(ids, id)
		if len(ids) >= overviewProjectLimit {
			break
		}
	}
	return ids
}

type overviewProjectSource struct {
	id, name, source     string
	description          *string
	icon                 json.RawMessage
	externalProviderKind *string
	sourceLocale         *string
	targetLocales        []byte
	dueAt                *time.Time
}

func (api *overviewAPI) listPreviewProjects(ctx context.Context, actor overviewActor, requestedIDs []string) ([]overviewProjectItem, error) {
	if requestedIDs == nil {
		requestedIDs = []string{}
	}
	rows, err := api.pool.Query(ctx, `
        with candidates as (
            select p.id, p.name, p.source, p.description, p.icon, p.external_provider_kind, p.source_locale, p.target_locales, p.due_at,
                   row_number() over (
                       partition by case when p.source = 'external_tms' then 0 else 1 end
                       order by p.updated_at desc
                   ) as source_rank
            from projects p
            where p.organization_id = $1
              and p.source in ('native', 'external_tms')
              and p.is_active is distinct from false
              -- A synced project whose connection was removed before disconnect deactivated
              -- its projects has no credential left and can never sync again.
              and (p.source <> 'external_tms' or p.external_provider_credential_id is not null)
              and `+formatProjectReadAccessSQL(2, 3, 1)+`
        )
        select id, name, source, description, icon, external_provider_kind, source_locale, target_locales, due_at
        from candidates
        where id = any($5)
           or (cardinality($5::text[]) = 0 and source = 'external_tms' and source_rank <= $4)
           or (source <> 'external_tms' and source_rank <= $4)
        order by case source when 'external_tms' then 0 else 1 end, source_rank`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, overviewProjectLimit, requestedIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	sources := make([]overviewProjectSource, 0, overviewProjectLimit)
	ids := make([]string, 0, overviewProjectLimit)
	for rows.Next() {
		var source overviewProjectSource
		if err := rows.Scan(
			&source.id, &source.name, &source.source, &source.description, &source.icon, &source.externalProviderKind,
			&source.sourceLocale, &source.targetLocales, &source.dueAt,
		); err != nil {
			return nil, err
		}
		sources = append(sources, source)
		ids = append(ids, source.id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	extras, err := api.loadProjectExtras(ctx, actor, ids)
	if err != nil {
		return nil, err
	}
	if err := api.enrichOverviewLatestJobTitles(ctx, actor.organizationID, extras.latestByProject); err != nil {
		return nil, err
	}

	items := make([]overviewProjectItem, 0, len(sources))
	for _, source := range sources {
		targetLocales := decodeOverviewStringSlice(source.targetLocales)
		if targetLocales == nil {
			// The web app reads a list, never null.
			targetLocales = []string{}
		}
		item := overviewProjectItem{
			ID:            source.id,
			Name:          source.name,
			Description:   source.description,
			Icon:          source.icon,
			DueAt:         overviewOptionalISO(source.dueAt),
			Source:        source.source,
			ProviderKind:  source.externalProviderKind,
			SourceLocale:  source.sourceLocale,
			TargetLocales: targetLocales,
			LocaleRoute:   formatOverviewLocaleRoute(source.sourceLocale, targetLocales),
			OpenCount:     extras.openCounts[source.id],
			FailedCount:   extras.failedCounts[source.id],
			Href:          overviewProjectHref(actor.organizationSlug, source.id),
		}
		if dueAt, ok := extras.nextDueAt[source.id]; ok {
			item.NextDueAt = overviewOptionalISO(&dueAt)
		}
		item.DeliveryFailed = extras.deliveryFailed[source.id]
		if domain, ok := extras.domains[source.id]; ok {
			item.Domain = &domain
		}
		if latest, ok := extras.latestByProject[source.id]; ok {
			title := resolveOverviewJobTitle(latest.title)
			item.LatestJobTitle = &title
			item.LatestJobAt = overviewOptionalISO(&latest.updatedAt)
		}
		items = append(items, item)
	}
	return items, nil
}

type overviewProjectExtras struct {
	latestByProject map[string]overviewLatestProjectJob
	failedCounts    map[string]int
	openCounts      map[string]int
	domains         map[string]string
	nextDueAt       map[string]time.Time
	deliveryFailed  map[string]bool
}

type overviewLatestProjectJob struct {
	title     overviewJobTitleInput
	updatedAt time.Time
}

func (api *overviewAPI) loadProjectExtras(ctx context.Context, actor overviewActor, projectIDs []string) (overviewProjectExtras, error) {
	empty := overviewProjectExtras{
		latestByProject: map[string]overviewLatestProjectJob{},
		failedCounts:    map[string]int{},
		openCounts:      map[string]int{},
		domains:         map[string]string{},
		nextDueAt:       map[string]time.Time{},
		deliveryFailed:  map[string]bool{},
	}
	if len(projectIDs) == 0 {
		return empty, nil
	}

	// One index probe per project for its newest job, then the detail rows for that job only,
	// instead of sorting every job of these projects.
	latestRows, err := api.pool.Query(ctx, `
        select l.project_id, l.id, l.kind, l.input_payload, l.updated_at, e.title, r.criteria, s.connector_kind, s.direction
        from (select distinct project_id from unnest($4::text[]) as requested(project_id)) requested
        cross join lateral (
            select j.project_id, j.id, j.kind, j.input_payload, j.updated_at
            from jobs j
            where `+overviewJobsVisibleSQL()+`
              and j.project_id = requested.project_id
            order by j.updated_at desc
            limit 1
        ) l
        left join review_job_details r on r.job_id = l.id
        left join sync_job_details s on s.job_id = l.id
        left join external_job_details e on e.job_id = l.id`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, projectIDs)
	if err != nil {
		return empty, err
	}
	defer latestRows.Close()
	for latestRows.Next() {
		var (
			projectID, jobID, kind string
			inputPayload           []byte
			updatedAt              time.Time
			externalTitle          *string
			reviewCriteria         *string
			syncConnector          *string
			syncDirection          *string
		)
		if err := latestRows.Scan(
			&projectID, &jobID, &kind, &inputPayload, &updatedAt,
			&externalTitle, &reviewCriteria, &syncConnector, &syncDirection,
		); err != nil {
			return empty, err
		}
		empty.latestByProject[projectID] = overviewLatestProjectJob{
			title: overviewJobTitleInput{
				ID:                jobID,
				Kind:              kind,
				InputPayload:      inputPayload,
				ExternalTitle:     externalTitle,
				ReviewCriteria:    reviewCriteria,
				SyncConnectorKind: syncConnector,
				SyncDirection:     syncDirection,
			},
			updatedAt: updatedAt,
		}
	}
	if err := latestRows.Err(); err != nil {
		return empty, err
	}

	if err := api.scanProjectJobCounts(ctx, actor, projectIDs, empty.failedCounts, empty.openCounts); err != nil {
		return empty, err
	}
	if err := api.scanProjectDelivery(ctx, actor, projectIDs, empty); err != nil {
		return empty, err
	}

	domainRows, err := api.pool.Query(ctx, `
        select project_id, domain_key
        from linked_domains
        where organization_id = $1
          and status = 'verified'
          and project_id = any($2)`,
		actor.organizationID, projectIDs)
	if err != nil {
		return empty, err
	}
	defer domainRows.Close()
	for domainRows.Next() {
		var projectID, domainKey string
		if err := domainRows.Scan(&projectID, &domainKey); err != nil {
			return empty, err
		}
		if projectID != "" {
			empty.domains[projectID] = domainKey
		}
	}
	return empty, domainRows.Err()
}

// scanProjectJobCounts counts failed and open jobs per project in one pass over the jobs
// in those statuses. A failure that is settled (job-failure.go) is left out.
func (api *overviewAPI) scanProjectJobCounts(ctx context.Context, actor overviewActor, projectIDs []string, failed, open map[string]int) error {
	rows, err := api.pool.Query(ctx, `
        select j.project_id,
            count(*) filter (where `+jobFailureUnsettledSQL("f.organization_id = $1 and f.project_id = any($4)")+`)::int,
            count(*) filter (where j.status in (`+overviewOpenJobStatusesSQL+`))::int
        from jobs j
        where `+overviewJobsVisibleSQL()+`
          and j.project_id = any($4)
          and j.status in ('failed', `+overviewOpenJobStatusesSQL+`)
        group by j.project_id`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, projectIDs)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var projectID *string
		var failedCount, openCount int
		if err := rows.Scan(&projectID, &failedCount, &openCount); err != nil {
			return err
		}
		if projectID != nil {
			failed[*projectID] = failedCount
			open[*projectID] = openCount
		}
	}
	return rows.Err()
}

// scanProjectDelivery reads each project's next due date and whether its latest content sync or
// release failed.
func (api *overviewAPI) scanProjectDelivery(ctx context.Context, actor overviewActor, projectIDs []string, extras overviewProjectExtras) error {
	rows, err := api.pool.Query(ctx, `
        select requested.id,
            (select min(coalesce(e.due_date, j.due_at))
             from jobs j
             left join external_job_details e on e.job_id = j.id
             where `+overviewJobsVisibleSQL()+`
               and j.project_id = requested.id
               and j.status in (`+overviewOpenJobStatusesSQL+`)
               and (e.sync_state is null or e.sync_state <> 'removed')
               and coalesce(e.due_date, j.due_at) >= now()),
            exists (
                select 1 from project_content_syncs cs
                cross join lateral (
                    select r.status from project_content_sync_runs r where r.sync_id = cs.id
                    order by r.created_at desc limit 1
                ) latest
                where cs.organization_id = $1 and cs.project_id = requested.id
                  and latest.status = 'failed')
            or exists (
                select 1 from ota_distributions d
                cross join lateral (
                    select r.status from ota_releases r where r.distribution_id = d.id
                    order by r.sequence desc limit 1
                ) latest
                where d.organization_id = $1 and d.project_id = requested.id
                  and d.revoked_at is null and latest.status = 'failed')
        from unnest($4::text[]) as requested(id)`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, projectIDs)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var projectID string
		var nextDueAt *time.Time
		var failed bool
		if err := rows.Scan(&projectID, &nextDueAt, &failed); err != nil {
			return err
		}
		if nextDueAt != nil {
			extras.nextDueAt[projectID] = *nextDueAt
		}
		extras.deliveryFailed[projectID] = failed
	}
	return rows.Err()
}

func (api *overviewAPI) queryDayCounts(ctx context.Context, statement string, args ...any) ([]overviewDayCount, error) {
	rows, err := api.pool.Query(ctx, statement, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]overviewDayCount, 0)
	for rows.Next() {
		var row overviewDayCount
		if err := rows.Scan(&row.Day, &row.Count); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (api *overviewAPI) countOpenIssues(ctx context.Context, actor overviewActor, priority string) (int, error) {
	args := []any{actor.organizationID, actor.canReadAllTeams(), actor.userID}
	statement := `
        select count(*)::int
        from issue_sheet_issues i
        join projects p on p.id = i.project_id
        ` + orgIssuePriorityJoinSQL + `
        where i.organization_id = $1
          and ` + formatProjectReadAccessSQL(2, 3, 1) + `
          and i.status in ('open', 'in_progress')`
	if priority != "" {
		args = append(args, priority)
		statement += ` and priority_values.value #>> '{}' = $4`
	}
	var count int
	if err := api.pool.QueryRow(ctx, statement, args...).Scan(&count); err != nil {
		return 0, err
	}
	return count, nil
}

func (api *overviewAPI) countAutomationStatuses(ctx context.Context, organizationID string) (int, int, error) {
	rows, err := api.pool.Query(ctx, `
        select status, count(*)::int
        from workspace_automations
        where organization_id = $1
          and status in ('active', 'paused')
        group by status`, organizationID)
	if err != nil {
		return 0, 0, err
	}
	defer rows.Close()
	var counted []struct {
		Status string
		Count  int
	}
	for rows.Next() {
		var row struct {
			Status string
			Count  int
		}
		if err := rows.Scan(&row.Status, &row.Count); err != nil {
			return 0, 0, err
		}
		counted = append(counted, row)
	}
	if err := rows.Err(); err != nil {
		return 0, 0, err
	}
	total, paused := countOverviewAutomationStatuses(counted)
	return total, paused, nil
}

type overviewAutomationRun struct {
	id, automationID, automationName, triggerSource, status string
	createdAt                                               time.Time
	completedAt                                             *time.Time
}

func (api *overviewAPI) listRecentAutomationRuns(ctx context.Context, organizationID string, limit int) ([]overviewAutomationRun, error) {
	rows, err := api.pool.Query(ctx, `
        select r.id, r.automation_id, a.name, r.trigger_source, r.status, r.created_at, r.completed_at
        from workspace_automation_runs r
        join workspace_automations a on a.id = r.automation_id
        where r.organization_id = $1
          and a.organization_id = $1
          and a.status in ('active', 'paused')
        order by r.created_at desc
        limit $2`, organizationID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	runs := make([]overviewAutomationRun, 0, limit)
	for rows.Next() {
		var run overviewAutomationRun
		if err := rows.Scan(
			&run.id, &run.automationID, &run.automationName, &run.triggerSource,
			&run.status, &run.createdAt, &run.completedAt,
		); err != nil {
			return nil, err
		}
		runs = append(runs, run)
	}
	return runs, rows.Err()
}
