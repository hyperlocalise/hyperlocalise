package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
)

// A workspace repeats one audit every week, at the time of day and week it was started. The web app's
// ux-audit-schedule cron calls runDue, so that a weekly audit passes the same checks as one that a
// member starts.

const (
	uxAuditScheduleLimit = 25
	// uxAuditScheduleLease is how long a schedule is left to the run that took it.
	uxAuditScheduleLease = 15 * time.Minute
	// uxAuditScheduleRetry is when an audit that couldn't start is tried again, such as for a workspace
	// that used up its AI credit or is running another audit.
	uxAuditScheduleRetry = 6 * time.Hour
)

// saveUXAuditSchedule keeps the workspace's weekly audit in step with the one just started. A repeat
// takes the place of another site's. An audit of another site that isn't repeated leaves it alone.
func saveUXAuditSchedule(ctx context.Context, pool dictionaryPool, plan uxAuditPlan, repeats bool) error {
	if !repeats {
		_, err := pool.Exec(ctx, `delete from ux_audit_schedules where organization_id=$1 and site_key=$2`, plan.organizationID, plan.siteKey)
		return err
	}
	markets, err := json.Marshal(plan.markets)
	if err != nil {
		return err
	}
	_, err = pool.Exec(ctx, `
		insert into ux_audit_schedules(organization_id, created_by_user_id, site_url, site_key, markets, includes_checkout, next_run_at)
		values($1, $2, $3, $4, $5, $6, now() + interval '7 days')
		on conflict (organization_id) do update set created_by_user_id=excluded.created_by_user_id, site_url=excluded.site_url,
			site_key=excluded.site_key, markets=excluded.markets, includes_checkout=excluded.includes_checkout,
			next_run_at=excluded.next_run_at, updated_at=now()`,
		plan.organizationID, plan.userID, plan.siteURL, plan.siteKey, markets, plan.includesCheckout)
	return err
}

// repeatLatest repeats the newest audit every week from now on.
func (api *uxAuditAPI) repeatLatest(r *http.Request, a workspaceActor) (any, int, error) {
	plan := uxAuditPlan{organizationID: a.organizationID, userID: &a.userID}
	var markets []byte
	err := api.workspace.pool.QueryRow(r.Context(), `
		select a.site_url, a.site_key, a.includes_checkout,
			(select jsonb_agg(jsonb_build_object('country', m.country, 'locale', m.locale) order by m.position)
				from ux_audit_markets m where m.audit_id=a.id)
		from ux_audits a where a.organization_id=$1
		order by a.created_at desc limit 1`, a.organizationID).Scan(&plan.siteURL, &plan.siteKey, &plan.includesCheckout, &markets)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, workspaceFailure(404, "ux_audit_not_found", "There is no UX audit to repeat.")
	}
	if err != nil {
		return nil, 0, err
	}
	if err := json.Unmarshal(markets, &plan.markets); err != nil {
		return nil, 0, err
	}
	if err := saveUXAuditSchedule(r.Context(), api.workspace.pool, plan, true); err != nil {
		return nil, 0, err
	}
	return api.latest(r, a)
}

// stopRepeating ends the weekly audit. One that is running goes on.
func (api *uxAuditAPI) stopRepeating(r *http.Request, a workspaceActor) (any, int, error) {
	if _, err := api.workspace.pool.Exec(r.Context(), `delete from ux_audit_schedules where organization_id=$1`, a.organizationID); err != nil {
		return nil, 0, err
	}
	return api.latest(r, a)
}

// registerInternal adds the route behind the cron. It runs without a session, so it takes the service
// token.
func (api *uxAuditAPI) registerInternal(mux *http.ServeMux) {
	mux.HandleFunc("POST /internal/ux-audits/run-due", func(w http.ResponseWriter, r *http.Request) {
		if os.Getenv("WORKOS_COOKIE_PASSWORD") == "" {
			writeUnauthorized(w, "service authentication unavailable")
			return
		}
		if !requireServerCallToken(w, r) {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		if api.workspace == nil || api.workspace.pool == nil {
			writeWorkspaceError(w, r, workspaceFailure(503, "service_unavailable", "Workspace service unavailable"))
			return
		}
		started, postponed, err := api.runDue(r.Context())
		if err != nil {
			writeWorkspaceError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"started": started, "postponed": postponed})
	})
}

type uxAuditSchedule struct {
	id                   string
	workosOrganizationID string
	workosUserID         string
	dueAt                time.Time
	plan                 uxAuditPlan
}

// runDue starts the weekly audits that are due. A run that stops halfway leaves the rest to the next.
func (api *uxAuditAPI) runDue(ctx context.Context) (started, postponed int, err error) {
	due, err := api.claimDue(ctx)
	if err != nil {
		return 0, 0, err
	}
	for _, schedule := range due {
		next := time.Now().Add(uxAuditScheduleRetry)
		if err := api.startScheduled(ctx, schedule); err != nil {
			var refused *workspaceError
			if !errors.As(err, &refused) {
				slog.ErrorContext(ctx, "ux_audit_schedule_failed", "organization_id", schedule.plan.organizationID, "error", err)
			}
			postponed++
		} else {
			started++
			// The same time every week. After a long pause, the weeks in between are left out.
			for next = schedule.dueAt; !next.After(time.Now()); {
				next = next.AddDate(0, 0, 7)
			}
		}
		// Saved also when the cron hung up, or the lease ends and the same audit starts twice.
		if _, err := api.workspace.pool.Exec(context.WithoutCancel(ctx), `
			update ux_audit_schedules set next_run_at=$2, updated_at=now() where id=$1`, schedule.id, next); err != nil {
			return started, postponed, err
		}
	}
	return started, postponed, nil
}

// claimDue takes the schedules that are due, so that two runs at once don't start the same audit.
func (api *uxAuditAPI) claimDue(ctx context.Context) ([]uxAuditSchedule, error) {
	rows, err := api.workspace.pool.Query(ctx, `
		with due as (
			select id, next_run_at from ux_audit_schedules where next_run_at<=now()
			order by next_run_at limit $1 for update skip locked
		)
		update ux_audit_schedules s set next_run_at=now() + make_interval(secs => $2)
		from due, organizations o
		where s.id=due.id and o.id=s.organization_id
		returning s.id, o.workos_organization_id, coalesce((select u.workos_user_id from users u where u.id=s.created_by_user_id), ''),
			due.next_run_at, s.organization_id, s.site_url, s.site_key, s.markets, s.includes_checkout`,
		uxAuditScheduleLimit, uxAuditScheduleLease.Seconds())
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (uxAuditSchedule, error) {
		schedule := uxAuditSchedule{plan: uxAuditPlan{trigger: uxAuditTriggerWeekly}}
		var markets []byte
		if err := row.Scan(&schedule.id, &schedule.workosOrganizationID, &schedule.workosUserID, &schedule.dueAt, &schedule.plan.organizationID,
			&schedule.plan.siteURL, &schedule.plan.siteKey, &markets, &schedule.plan.includesCheckout); err != nil {
			return schedule, err
		}
		return schedule, json.Unmarshal(markets, &schedule.plan.markets)
	})
}

func (api *uxAuditAPI) startScheduled(ctx context.Context, schedule uxAuditSchedule) error {
	plan := schedule.plan
	// The flag can be on for a workspace or for the person who set this up.
	actor := workspaceActor{organizationID: plan.organizationID, workosOrganizationID: schedule.workosOrganizationID, workosUserID: schedule.workosUserID}
	if err := api.workspace.requireFlag(ctx, actor, workspaceUXAuditFlag, "UX audits are not enabled for this workspace"); err != nil {
		return err
	}
	if api.allowAI != nil {
		if status, code, message, ok := api.allowAI(ctx, plan.organizationID, ""); !ok {
			return workspaceFailure(status, code, message)
		}
	}
	if plan.includesCheckout {
		// A site that lost its verification keeps the rest of its audit.
		verified, err := api.siteVerified(ctx, plan.organizationID, plan.siteKey)
		if err != nil {
			return err
		}
		plan.includesCheckout = verified
	}
	_, err := api.create(ctx, plan)
	return err
}
