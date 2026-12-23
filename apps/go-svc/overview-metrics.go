package main

import (
	"net/http"
	"time"

	"golang.org/x/sync/errgroup"
)

func (api *overviewAPI) metricsHandler(r *http.Request, actor overviewActor) (any, int, error) {
	now := api.currentTime()
	since := overviewSince(now)
	includeAutomations := api.includeAutomations(r.Context(), actor)

	var (
		jobRows          []overviewDayCount
		translationRows  []overviewDayCount
		openIssues       int
		p1Issues         int
		automationTotal  int
		automationPaused int
	)

	g, ctx := errgroup.WithContext(r.Context())
	g.Go(func() error {
		rows, err := api.queryDayCounts(ctx, `
            select to_char(date_trunc('day', j.created_at at time zone 'utc'), 'YYYY-MM-DD'), count(*)::int
            from jobs j
            left join external_job_details e on e.job_id = j.id
            left join projects p on p.id = j.project_id and p.organization_id = j.organization_id
            where `+overviewJobsVisibleSQL()+`
              and j.created_at >= $4
              and `+overviewSyncedJobVisibleSQL()+`
            group by 1`,
			actor.organizationID, actor.canReadAllTeams(), actor.userID, since)
		if err != nil {
			return err
		}
		jobRows = rows
		return nil
	})
	g.Go(func() error {
		// Count each visible project by day first, then add the projects up. Formatting the day
		// for every translation costs more than reading them.
		rows, err := api.queryDayCounts(ctx, `
            select to_char(daily.day, 'YYYY-MM-DD'), sum(daily.translations)::int
            from projects p
            cross join lateral (
                select date_trunc('day', pt.updated_at at time zone 'utc') as day, count(*) as translations
                from project_translations pt
                where pt.organization_id = $1
                  and pt.project_id = p.id
                  and pt.updated_at >= $4
                group by 1
            ) daily
            where p.organization_id = $1
              and `+formatProjectReadAccessSQL(2, 3, 1)+`
            group by daily.day`,
			actor.organizationID, actor.canReadAllTeams(), actor.userID, since)
		if err != nil {
			return err
		}
		translationRows = rows
		return nil
	})
	g.Go(func() error {
		count, err := api.countOpenIssues(ctx, actor, "")
		if err != nil {
			return err
		}
		openIssues = count
		return nil
	})
	g.Go(func() error {
		count, err := api.countOpenIssues(ctx, actor, "P1")
		if err != nil {
			return err
		}
		p1Issues = count
		return nil
	})
	if includeAutomations {
		g.Go(func() error {
			total, paused, err := api.countAutomationStatuses(ctx, actor.organizationID)
			if err != nil {
				return err
			}
			automationTotal, automationPaused = total, paused
			return nil
		})
	}
	if err := g.Wait(); err != nil {
		return nil, 0, err
	}

	jobSeries := fillOverviewDailySeries(jobRows, now)
	translationSeries := fillOverviewDailySeries(translationRows, now)

	var automations any
	if includeAutomations {
		automations = map[string]int{"total": automationTotal, "paused": automationPaused}
	}

	return map[string]any{
		"metrics": map[string]any{
			"jobs":         overviewMetricSeries{Count: sumOverviewSeries(jobSeries), Series: jobSeries},
			"translations": overviewMetricSeries{Count: sumOverviewSeries(translationSeries), Series: translationSeries},
			"automations":  automations,
			"issues":       map[string]int{"open": openIssues, "p1": p1Issues},
		},
	}, http.StatusOK, nil
}
