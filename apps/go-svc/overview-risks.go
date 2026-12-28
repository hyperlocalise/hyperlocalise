package main

import (
	"context"
	"net/http"
	"strings"
	"time"

	"golang.org/x/sync/errgroup"
)

const (
	overviewRiskDeliveryFailed = "delivery_failed"
	overviewRiskJobFailed      = "job_failed"
	overviewRiskOverdue        = "overdue"
	overviewRiskDueSoon        = "due_soon"
)

// overviewRiskItem is one piece of unresolved work: a delivery or job that failed, or an open job
// that is late or due within a day.
type overviewRiskItem struct {
	ID string `json:"id"`
	// job, content_sync or release.
	Source string `json:"source"`
	Kind   string `json:"kind"`
	// Null for a content sync, which is named by its project.
	Title         *overviewResolvedTitle `json:"title"`
	ProjectID     *string                `json:"projectId"`
	ProjectName   *string                `json:"projectName"`
	JobKind       *string                `json:"jobKind"`
	Status        string                 `json:"status"`
	TargetLocales []string               `json:"targetLocales"`
	// Who has the work: people or a team by name. Empty with assignedToAgent false means nobody.
	Owners          []string `json:"owners"`
	AssignedToAgent bool     `json:"assignedToAgent"`
	DueAt           *string  `json:"dueAt"`
	Href            *string  `json:"href"`
	// Whether the reader may dismiss this failure (job-failure.go).
	CanDismiss bool `json:"canDismiss"`
}

type overviewRiskGroup struct {
	Total int                `json:"total"`
	Items []overviewRiskItem `json:"items"`
}

// risksHandler returns unresolved work whatever its age. Work of connected projects is a group of
// its own, as in overviewSummary.
func (api *overviewAPI) risksHandler(r *http.Request, actor overviewActor) (any, int, error) {
	now := time.Now()
	var native, connected, deliveries overviewRiskGroup
	g, ctx := errgroup.WithContext(r.Context())
	g.Go(func() error {
		var err error
		native, connected, err = api.listJobRisks(ctx, actor, now)
		return err
	})
	g.Go(func() error {
		var err error
		deliveries, err = api.listDeliveryRisks(ctx, actor)
		return err
	})
	if err := g.Wait(); err != nil {
		return nil, 0, err
	}
	// Failed deliveries come first: nothing else on the page keeps them in view.
	native.Total += deliveries.Total
	native.Items = append(deliveries.Items, native.Items...)
	if len(native.Items) > overviewRiskLimit {
		native.Items = native.Items[:overviewRiskLimit]
	}
	return map[string]any{"risks": map[string]any{"native": native, "connected": connected}}, http.StatusOK, nil
}

func (api *overviewAPI) listJobRisks(ctx context.Context, actor overviewActor, now time.Time) (native, connected overviewRiskGroup, err error) {
	native.Items, connected.Items = []overviewRiskItem{}, []overviewRiskItem{}
	rows, err := api.pool.Query(ctx, `
        with risk as (
            select j.id, j.kind, j.status, j.input_payload, j.project_id, j.owner_user_id, j.owner_team_id,
                   j.assignee_type, p.name as project_name, e.title, e.target_locales, e.assigned_users,
                   r.criteria, r.target_locale, s.connector_kind, s.direction,
                   coalesce(e.due_date, j.due_at) as due_at,
                   e.job_id is not null as connected,
                   case
                       when j.status = 'failed' and j.kind = 'sync' then '`+overviewRiskDeliveryFailed+`'
                       when j.status = 'failed' then '`+overviewRiskJobFailed+`'
                       when coalesce(e.due_date, j.due_at) < $4 then '`+overviewRiskOverdue+`'
                       else '`+overviewRiskDueSoon+`'
                   end as risk_kind,
                   j.updated_at, j.created_by_user_id::text as created_by
            from jobs j
            left join review_job_details r on r.job_id = j.id
            left join sync_job_details s on s.job_id = j.id
            left join external_job_details e on e.job_id = j.id
            left join projects p on p.id = j.project_id and p.organization_id = j.organization_id
            where `+overviewJobsVisibleSQL()+`
              and `+overviewSyncedJobVisibleSQL()+`
              and (
                  `+jobFailureUnsettledSQL("f.organization_id = $1")+`
                  or (j.status in (`+overviewOpenJobStatusesSQL+`) and coalesce(e.due_date, j.due_at) <= $5)
              )
        ), ranked as (
            select risk.*,
                   count(*) over (partition by connected)::int as total,
                   row_number() over (
                       partition by connected
                       order by case risk_kind when '`+overviewRiskDeliveryFailed+`' then 0 when '`+overviewRiskOverdue+`' then 1
                                when '`+overviewRiskJobFailed+`' then 2 else 3 end,
                                due_at nulls last, updated_at desc, id
                   ) as position
            from risk
        )
        select k.id, k.kind, k.status, k.input_payload, k.project_id, k.project_name, k.title, k.target_locales,
               k.assigned_users, k.criteria, k.target_locale, k.connector_kind, k.direction, k.due_at,
               k.connected, k.risk_kind, k.total, coalesce(k.assignee_type = 'agent', false), k.created_by,
               `+overviewPersonNameSQL("u")+`, t.name
        from ranked k
        left join users u on u.id = k.owner_user_id
        left join teams t on t.id = k.owner_team_id
        where k.position <= $6
        order by k.connected, k.position`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, now, now.Add(overviewDueSoonWindow), overviewRiskLimit)
	if err != nil {
		return native, connected, err
	}
	defer rows.Close()

	type riskRow struct {
		item      overviewRiskItem
		connected bool
		total     int
	}
	var found []riskRow
	var titles []overviewJobTitleInput
	for rows.Next() {
		var (
			row                              riskRow
			title                            overviewJobTitleInput
			externalLocales, assignedUsers   []byte
			reviewLocale, ownerName, ownTeam *string
			createdBy                        *string
			dueAt                            *time.Time
		)
		if err := rows.Scan(
			&title.ID, &title.Kind, &row.item.Status, &title.InputPayload, &row.item.ProjectID, &row.item.ProjectName,
			&title.ExternalTitle, &externalLocales, &assignedUsers, &title.ReviewCriteria, &reviewLocale,
			&title.SyncConnectorKind, &title.SyncDirection, &dueAt,
			&row.connected, &row.item.Kind, &row.total, &row.item.AssignedToAgent, &createdBy, &ownerName, &ownTeam,
		); err != nil {
			return native, connected, err
		}
		row.item.ID = title.ID
		row.item.Source = "job"
		row.item.CanDismiss = row.item.Status == "failed" && !row.connected && actor.mayDismissJobFailure(createdBy)
		row.item.JobKind, _ = overviewJobKindValue(title.Kind, "")
		row.item.TargetLocales = overviewRiskLocales(decodeOverviewStringSlice(externalLocales), reviewLocale, title.InputPayload)
		row.item.Owners = []string{}
		for _, name := range append([]string{overviewOptionalString(ownerName)}, decodeOverviewStringSlice(assignedUsers)...) {
			if name != "" {
				row.item.Owners = append(row.item.Owners, name)
			}
		}
		// A vendor team holds the task until one of its people does.
		if team := overviewOptionalString(ownTeam); team != "" && len(row.item.Owners) == 0 {
			row.item.Owners = append(row.item.Owners, team)
		}
		row.item.DueAt = overviewOptionalISO(dueAt)
		row.item.Href = overviewJobHref(actor.organizationSlug, row.item.ProjectID, title.ID)
		found = append(found, row)
		titles = append(titles, title)
	}
	if err := rows.Err(); err != nil {
		return native, connected, err
	}
	if err := api.enrichOverviewJobTitleInputs(ctx, actor.organizationID, titles); err != nil {
		return native, connected, err
	}
	access := projectManageAccess{
		db: api.pool, organizationID: actor.organizationID, userID: actor.userID, role: actor.role, orgWide: actor.canReadAllTeams(),
	}
	for i, row := range found {
		if row.item.CanDismiss {
			if row.item.CanDismiss, err = access.allows(ctx, row.item.ProjectID); err != nil {
				return native, connected, err
			}
		}
		title := resolveOverviewJobTitle(titles[i])
		row.item.Title = &title
		group := &native
		if row.connected {
			group = &connected
		}
		group.Total = row.total
		group.Items = append(group.Items, row.item)
	}
	return native, connected, nil
}

// listDeliveryRisks returns the content syncs and releases whose latest run failed.
func (api *overviewAPI) listDeliveryRisks(ctx context.Context, actor overviewActor) (overviewRiskGroup, error) {
	group := overviewRiskGroup{Items: []overviewRiskItem{}}
	rows, err := api.pool.Query(ctx, `
        with failed as (
            select 'content_sync' as source, latest.id::text as id, null::text as title, p.id as project_id,
                   p.name as project_name, '[]'::jsonb as locales, latest.happened_at
            from project_content_syncs cs
            join projects p on p.id = cs.project_id and p.organization_id = cs.organization_id
            cross join lateral (
                select r.id, r.status, r.created_at as happened_at from project_content_sync_runs r
                where r.sync_id = cs.id
                order by r.created_at desc
                limit 1
            ) latest
            where cs.organization_id = $1 and latest.status = 'failed'
              and `+overviewActiveProjectSQL+` and `+formatProjectReadAccessSQL(2, 3, 1)+`
            union all
            select 'release', latest.id::text, d.name, p.id, p.name, d.locales, latest.happened_at
            from ota_distributions d
            join projects p on p.id = d.project_id and p.organization_id = d.organization_id
            cross join lateral (
                select r.id, r.status, r.released_at as happened_at from ota_releases r
                where r.distribution_id = d.id
                order by r.sequence desc
                limit 1
            ) latest
            where d.organization_id = $1 and d.revoked_at is null and latest.status = 'failed'
              and `+overviewActiveProjectSQL+` and `+formatProjectReadAccessSQL(2, 3, 1)+`
        )
        select source, id, title, project_id, project_name, locales, count(*) over ()::int
        from failed
        order by happened_at desc, id
        limit $4`,
		actor.organizationID, actor.canReadAllTeams(), actor.userID, overviewRiskLimit)
	if err != nil {
		return group, err
	}
	defer rows.Close()
	for rows.Next() {
		var projectID, projectName string
		var title *string
		var locales []byte
		item := overviewRiskItem{Kind: overviewRiskDeliveryFailed, Status: "failed", Owners: []string{}}
		if err := rows.Scan(&item.Source, &item.ID, &title, &projectID, &projectName, &locales, &group.Total); err != nil {
			return group, err
		}
		item.ProjectID, item.ProjectName = &projectID, &projectName
		page := "/sync"
		if title != nil {
			item.Title = &overviewResolvedTitle{Kind: "text", Text: *title}
			page = "/releases"
		}
		if item.TargetLocales = decodeOverviewStringSlice(locales); item.TargetLocales == nil {
			item.TargetLocales = []string{}
		}
		href := overviewProjectHref(actor.organizationSlug, projectID) + page
		item.Href = &href
		group.Items = append(group.Items, item)
	}
	return group, rows.Err()
}

func overviewRiskLocales(external []string, review *string, payload []byte) []string {
	if len(external) > 0 {
		return external
	}
	if locale := overviewOptionalString(review); locale != "" {
		return []string{locale}
	}
	locales := []string{}
	values, _ := decodeOverviewPayload(payload)["targetLocales"].([]any)
	for _, value := range values {
		if locale, ok := value.(string); ok && strings.TrimSpace(locale) != "" {
			locales = append(locales, strings.TrimSpace(locale))
		}
	}
	return locales
}

// overviewPersonNameSQL is a user's name, or their email when they have not set one.
func overviewPersonNameSQL(alias string) string {
	return `coalesce(nullif(btrim(concat_ws(' ', ` + alias + `.first_name, ` + alias + `.last_name)), ''), ` + alias + `.email)`
}
