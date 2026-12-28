package main

import (
	"context"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/authz"
)

// What the lists of people to give work to say about each person, next to when they are away
// (session-account-availability.go): the languages they have worked in, and how much they have to
// do. Nobody fills in their languages. They come from the words each person finished
// (reporting_daily_by_person), so a workspace that doesn't record reports yet has none.

const (
	// Older work says little about what someone does now.
	peopleLanguagesMonths = 12
	// The most languages listed for one person or team.
	peopleLanguagesLimit = 20
)

// personWorkload counts a person's open jobs in the workspace. A job is due soon within 24 hours,
// as due dates are marked in the app; an overdue one is not counted as due soon.
type personWorkload struct {
	OpenJobs    int `json:"openJobs"`
	DueSoonJobs int `json:"dueSoonJobs"`
	OverdueJobs int `json:"overdueJobs"`
}

// workloadVisibleTo reports whether a role sees how much others have to do: the roles that can
// give out jobs.
func workloadVisibleTo(role string) bool {
	return authz.HasCapability(role, "jobs:write")
}

// loadPeopleWorkload counts the open jobs of each person. People without any are left out.
func loadPeopleWorkload(ctx context.Context, db dictionaryDB, organizationID string, userIDs []string) (map[string]personWorkload, error) {
	byUser := map[string]personWorkload{}
	if len(userIDs) == 0 {
		return byUser, nil
	}
	rows, err := db.Query(ctx, `
        select owned.owner_user_id::text, count(*)::int,
               (count(*) filter (where owned.due >= now() and owned.due <= now() + interval '24 hours'))::int,
               (count(*) filter (where owned.due < now()))::int
        from (
            select j.owner_user_id, coalesce(e.due_date, j.due_at) as due
            from jobs j
            left join external_job_details e on e.job_id = j.id
            where j.organization_id = $1 and j.owner_user_id = any($2::uuid[])
              and j.status in (`+overviewOpenJobStatusesSQL+`)
        ) owned
        group by 1`, organizationID, userIDs)
	if err != nil {
		return nil, fmt.Errorf("count people's open jobs: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var userID string
		var workload personWorkload
		if err := rows.Scan(&userID, &workload.OpenJobs, &workload.DueSoonJobs, &workload.OverdueJobs); err != nil {
			return nil, fmt.Errorf("scan person's open jobs: %w", err)
		}
		byUser[userID] = workload
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate people's open jobs: %w", err)
	}
	return byUser, nil
}

// loadPeopleLanguages gives the languages each person translated or reviewed into, the most words
// first. People without any are left out.
func loadPeopleLanguages(ctx context.Context, db dictionaryDB, organizationID string, userIDs []string) (map[string][]string, error) {
	return loadWorkedLanguages(ctx, db, `
        select s.actor_user_id::text, s.target_locale
        from reporting_daily_by_person s
        where s.organization_id = $1 and s.actor_user_id = any($2::uuid[])
          and s.day >= current_date - make_interval(months => $3) and s.finished_words > 0
        group by 1, 2
        order by 1, sum(s.finished_words) desc, 2`, organizationID, userIDs)
}

// loadTeamLanguages is loadPeopleLanguages for teams: what their people worked in together.
func loadTeamLanguages(ctx context.Context, db dictionaryDB, organizationID string, teamIDs []string) (map[string][]string, error) {
	return loadWorkedLanguages(ctx, db, `
        select tm.team_id::text, s.target_locale
        from team_memberships tm
        join reporting_daily_by_person s on s.organization_id = $1 and s.actor_user_id = tm.user_id
        where tm.team_id = any($2::uuid[])
          and s.day >= current_date - make_interval(months => $3) and s.finished_words > 0
        group by 1, 2
        order by 1, sum(s.finished_words) desc, 2`, organizationID, teamIDs)
}

func loadWorkedLanguages(ctx context.Context, db dictionaryDB, query, organizationID string, ids []string) (map[string][]string, error) {
	byID := map[string][]string{}
	if len(ids) == 0 {
		return byID, nil
	}
	rows, err := db.Query(ctx, query, organizationID, ids, peopleLanguagesMonths)
	if err != nil {
		return nil, fmt.Errorf("list worked languages: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, locale string
		if err := rows.Scan(&id, &locale); err != nil {
			return nil, fmt.Errorf("scan worked language: %w", err)
		}
		if len(byID[id]) < peopleLanguagesLimit {
			byID[id] = append(byID[id], locale)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate worked languages: %w", err)
	}
	return byID, nil
}

// languagesOf is the languages as a list that is never null in JSON.
func languagesOf(byID map[string][]string, id string) []string {
	if languages := byID[id]; languages != nil {
		return languages
	}
	return []string{}
}

// addPeopleDetails puts what a list says about its people on members, which are in the order of
// userIDs: when they are away or have time, their languages and, for a role that sees it, their
// workload.
func addPeopleDetails(ctx context.Context, db dictionaryDB, organizationID, actorRole string, userIDs []string, members []map[string]any) error {
	availability, err := loadShownAvailability(ctx, db, userIDs)
	if err != nil {
		return err
	}
	languages, err := loadPeopleLanguages(ctx, db, organizationID, userIDs)
	if err != nil {
		return err
	}
	workload := map[string]personWorkload{}
	showWorkload := workloadVisibleTo(actorRole)
	if showWorkload {
		if workload, err = loadPeopleWorkload(ctx, db, organizationID, userIDs); err != nil {
			return err
		}
	}
	for i, userID := range userIDs {
		members[i]["availability"] = availabilityOf(availability, userID)
		members[i]["languages"] = languagesOf(languages, userID)
		if showWorkload {
			members[i]["workload"] = workload[userID]
		}
	}
	return nil
}
