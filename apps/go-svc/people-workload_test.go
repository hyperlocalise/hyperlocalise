package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
)

type listedPerson struct {
	UserID       string          `json:"userId"`
	Languages    []string        `json:"languages"`
	Workload     *personWorkload `json:"workload"`
	Availability json.RawMessage `json:"availability"`
}

func mustFinishedWords(t *testing.T, scope *testenv.Scope, userID, locale, step string, daysAgo, words int) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
        insert into reporting_daily_by_person (organization_id, project_id, actor_user_id, source_locale, target_locale, step, bucket, source, day, finished_words)
        values ($1, $2, $3, 'en', $4, $5, 'new', 'person', current_date - $6::int, $7)`,
		scope.OrganizationID, scope.ProjectID, userID, locale, step, daysAgo, words)
	require.NoError(t, err)
}

func listedPeople(t *testing.T, body []byte) map[string]listedPerson {
	t.Helper()
	var decoded struct {
		Members []listedPerson `json:"members"`
	}
	require.NoError(t, json.Unmarshal(body, &decoded))
	byUser := map[string]listedPerson{}
	for _, member := range decoded.Members {
		byUser[member.UserID] = member
	}
	return byUser
}

func TestJobOwnerListSaysLanguagesAndWorkload(t *testing.T) {
	f := newTaskFixture(t, "admin")
	busy, free := f.mustOtherMember(t), f.mustOtherMember(t)
	asked := f.mustTask(t, taskSeed{})
	give := func(due string) string {
		t.Helper()
		id := f.mustTask(t, taskSeed{owner: &busy})
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set due_at = `+due+` where id = $1`, id)
		require.NoError(t, err)
		return id
	}
	give("null")
	give("now() + interval '3 days'")
	give("now() + interval '20 hours'")
	give("now() - interval '1 hour'")
	// Another TMS's due date counts before ours.
	external := give("now() + interval '20 hours'")
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into external_job_details (job_id, organization_id, provider_kind, external_job_id, external_status, due_date)
        values ($1, $2, 'crowdin', $1, 'todo', now() - interval '1 day')`, external, f.scope.OrganizationID)
	require.NoError(t, err)
	f.mustTask(t, taskSeed{owner: &busy, status: "succeeded"})

	mustFinishedWords(t, f.scope, busy, "de-DE", "translation", 3, 40)
	mustFinishedWords(t, f.scope, busy, "fr-FR", "translation", 10, 60)
	mustFinishedWords(t, f.scope, busy, "de-DE", "review", 1, 50)
	mustFinishedWords(t, f.scope, busy, "is-IS", "review", 500, 900)
	mustFinishedWords(t, f.scope, busy, "ja-JP", "review", 1, 0)

	// Another workspace's jobs and words stay out.
	elsewhere := newTaskFixture(t, "admin")
	elsewhere.mustTask(t, taskSeed{owner: &free})
	mustFinishedWords(t, elsewhere.scope, free, "ko-KR", "translation", 1, 100)

	vendor := f.mustOtherMember(t)
	team := mustVendorTeam(t, f.scope, vendor)
	// Only a team with a manager can be given a task.
	teamTaskFixture{taskFixture: f}.join(t, team, f.mustOtherMember(t), "manager")
	mustFinishedWords(t, f.scope, vendor, "sv-SE", "translation", 1, 5)

	rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+asked+"/assignable-owners"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	people := listedPeople(t, rec.Body.Bytes())
	require.Equal(t, []string{"de-DE", "fr-FR"}, people[busy].Languages, "the most words first, of the last year")
	require.Equal(t, &personWorkload{OpenJobs: 5, DueSoonJobs: 1, OverdueJobs: 2}, people[busy].Workload)
	require.Equal(t, []string{}, people[free].Languages)
	require.Equal(t, &personWorkload{}, people[free].Workload)

	var teams struct {
		Teams []struct {
			ID          string   `json:"id"`
			Name        string   `json:"name"`
			MemberCount int      `json:"memberCount"`
			Languages   []string `json:"languages"`
		} `json:"teams"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &teams))
	require.Len(t, teams.Teams, 1)
	require.Equal(t, team, teams.Teams[0].ID)
	require.Equal(t, 2, teams.Teams[0].MemberCount)
	require.Equal(t, []string{"sv-SE"}, teams.Teams[0].Languages)
}

func TestQueryAssigneeListSaysLanguagesAndWorkload(t *testing.T) {
	f := newTaskFixture(t, "admin")
	// A member opens only the projects of their teams.
	f.scope.MustTeam(t, "default", "Default", "member")
	f.mustTask(t, taskSeed{})
	mustFinishedWords(t, f.scope, f.scope.UserID, "de-DE", "translation", 3, 40)
	for role, sees := range map[string]bool{"admin": true, "member": false} {
		api := &issueSheetAPI{pool: f.scope.Pool, membership: f.scope.Membership(role), autumn: stubAutumnChecker{allowed: true}}
		rec := issueSheetGet(t, api, f.scope, "assignable-members")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		me := listedPeople(t, rec.Body.Bytes())[f.scope.UserID]
		require.Equal(t, []string{"de-DE"}, me.Languages, role)
		require.JSONEq(t, `[]`, string(me.Availability))
		if sees {
			require.Equal(t, &personWorkload{OpenJobs: 1}, me.Workload)
		} else {
			require.Nil(t, me.Workload, "someone who gives out no work doesn't see how much others have")
		}
	}
}

func TestMemberListSaysLanguagesAndWorkload(t *testing.T) {
	f := newTaskFixture(t, "admin")
	f.mustTask(t, taskSeed{})
	mustFinishedWords(t, f.scope, f.scope.UserID, "de-DE", "translation", 3, 40)
	for role, sees := range map[string]bool{"admin": true, "member": false} {
		api := &memberAPI{pool: f.scope.Pool, membership: f.scope.Membership(role)}
		rec := memberRequest(api, f.scope, http.MethodGet, f.scope.OrgPath("/members"), "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		me := listedPeople(t, rec.Body.Bytes())[f.scope.UserID]
		require.Equal(t, []string{"de-DE"}, me.Languages, role)
		if sees {
			require.Equal(t, &personWorkload{OpenJobs: 1}, me.Workload)
		} else {
			require.Nil(t, me.Workload)
		}
	}
}

func TestTeamListSaysLanguages(t *testing.T) {
	api, scope := teamTestAPI(t, "admin")
	scope.MustProject(t, "project_"+scope.OrganizationID, "Site")
	person := mustSecondUser(t, scope)
	team := mustVendorTeam(t, scope, person)
	mustFinishedWords(t, scope, person, "sv-SE", "review", 1, 5)

	rec := teamRequest(api, scope, http.MethodGet, scope.OrgPath("/teams"), "")
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		Teams []teamSummary `json:"teams"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	languages := map[string][]string{}
	for _, listed := range body.Teams {
		languages[listed.ID] = listed.Languages
	}
	require.Equal(t, []string{"sv-SE"}, languages[team])
}
