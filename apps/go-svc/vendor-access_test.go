package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
	"github.com/workos/workos-go/v11"
)

// vendorLookup answers the WorkOS membership lookup for a seeded scope with the given role.
func vendorLookup(scope *testenv.Scope, role string) organizationMembershipLookup {
	return func(context.Context, string) (*workos.UserOrganizationMembership, error) {
		return &workos.UserOrganizationMembership{
			ID:             scope.WorkOSMembershipID,
			UserID:         scope.WorkOSUserID,
			OrganizationID: scope.WorkOSOrganizationID,
			Status:         "active",
			Role:           &workos.SlimRole{Slug: role},
		}, nil
	}
}

// vendorRole stands for a person in a vendor team in these tests. They are seeded as a reviewer,
// the role that may approve, so a refusal shows the vendor rule and not the role.
const vendorRole = "vendor"

// mustVendorTeam makes a vendor team in the scope's workspace with the given people in it.
func mustVendorTeam(t *testing.T, scope *testenv.Scope, userIDs ...string) string {
	t.Helper()
	var teamID string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `
        insert into teams (organization_id, slug, name, is_vendor) values ($1, $2, 'Vendor', true)
        returning id`, scope.OrganizationID, "vendor-"+uuid.NewString()).Scan(&teamID))
	for _, userID := range userIDs {
		_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`, teamID, userID)
		require.NoError(t, err)
	}
	return teamID
}

// leaveVendorTeams takes the scope's person out of their vendor teams, so the same person can be
// asked about as someone else.
func leaveVendorTeams(t *testing.T, scope *testenv.Scope) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `
        delete from team_memberships tm using teams t
        where t.id = tm.team_id and t.is_vendor and tm.user_id = $1`, scope.UserID)
	require.NoError(t, err)
}

func TestResolveOrganizationActorVendor(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "reviewer"})
	mustVendorTeam(t, scope, scope.UserID)
	claims := AuthClaims{UserID: scope.WorkOSUserID}
	lookup := vendorLookup(scope, "reviewer")

	t.Run("refused by default", func(t *testing.T) {
		_, err := resolveOrganizationActor(t.Context(), scope.Pool, lookup, claims, scope.Slug)
		require.EqualError(t, err, "organization_access_denied")
	})

	t.Run("refused by id, as tokens and agents are", func(t *testing.T) {
		_, err := resolveOrganizationActorByID(t.Context(), scope.Pool, lookup, scope.UserID, scope.OrganizationID)
		require.EqualError(t, err, "organization_access_denied")
	})

	t.Run("accepted where the handler allows vendors, with their role", func(t *testing.T) {
		actor, vendor, err := resolveOrganizationActorAllowingVendorIf(t.Context(), scope.Pool, lookup, claims, scope.Slug, true)
		require.NoError(t, err)
		require.True(t, vendor)
		require.Equal(t, organizationActor{UserID: scope.UserID, OrganizationID: scope.OrganizationID, Role: "reviewer"}, actor)
	})

	t.Run("allowing vendors still refuses an unknown role", func(t *testing.T) {
		_, _, err := resolveOrganizationActorAllowingVendorIf(t.Context(), scope.Pool, vendorLookup(scope, "owner"), claims, scope.Slug, true)
		require.EqualError(t, err, "organization_access_denied")
	})

	t.Run("someone in no vendor team is no vendor", func(t *testing.T) {
		other := testenv.Seed(t, testenv.Options{Role: "translator"})
		actor, vendor, err := resolveOrganizationActorAllowingVendorIf(t.Context(), other.Pool, vendorLookup(other, "translator"), AuthClaims{UserID: other.WorkOSUserID}, other.Slug, true)
		require.NoError(t, err)
		require.False(t, vendor)
		require.Equal(t, "translator", actor.Role)
	})
}

// taskFixture is a project with two files, and one person who is in no team.
type taskFixture struct {
	scope           *testenv.Scope
	editor          *editorCatAPI
	jobs            *projectAPI
	path, otherPath string
	storedFileID    string
	keyID, otherKey string
	otherStoredFile string
	// The upload (file version) each stored file was seeded with.
	versions map[string]string
}

func newTaskFixture(t *testing.T, role string) taskFixture {
	t.Helper()
	seeded := role
	if role == vendorRole {
		seeded = "reviewer"
	}
	scope := testenv.Seed(t, testenv.Options{Role: seeded, WithProject: true})
	if role == vendorRole {
		mustVendorTeam(t, scope, scope.UserID)
	}
	f := taskFixture{
		scope:     scope,
		editor:    &editorCatAPI{Pool: scope.Pool, membership: scope.Membership(seeded)},
		jobs:      &projectAPI{pool: scope.Pool, membership: scope.Membership(seeded)},
		path:      "locales/app.json",
		otherPath: "locales/other.json",
		versions:  map[string]string{},
	}
	f.storedFileID, f.keyID = f.mustFile(t, f.path, "greeting", "Hello")
	f.otherStoredFile, f.otherKey = f.mustFile(t, f.otherPath, "farewell", "Goodbye")
	return f
}

// mustFile seeds a source file with one uploaded version and one string.
func (f taskFixture) mustFile(t *testing.T, sourcePath, key, sourceText string) (storedFileID, keyID string) {
	t.Helper()
	fileID := mustEditorCatSourceFile(t, f.scope, sourcePath)
	storedFileID = "file_" + uuid.NewString()
	f.mustStoredFile(t, storedFileID, sourcePath)
	f.versions[storedFileID] = f.mustVersion(t, fileID, sourcePath, storedFileID)
	return storedFileID, mustEditorCatKey(t, f.scope, fileID, key, sourceText)
}

func (f taskFixture) mustStoredFile(t *testing.T, storedFileID, sourcePath string) {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into stored_files (
            id, organization_id, project_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256
        ) values ($1, $2, $3, 'source', 'repository_file', 'test', $1, $1, $4, 'application/json', 10, 'deadbeef')`,
		storedFileID, f.scope.OrganizationID, f.scope.ProjectID, sourcePath)
	require.NoError(t, err)
}

// mustVersion records an upload of a stored file as a version of a source file.
func (f taskFixture) mustVersion(t *testing.T, fileID, sourcePath, storedFileID string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into repository_source_file_versions (
            id, repository_source_file_id, organization_id, project_id, source_path, stored_file_id
        ) values ($1, $2, $3, $4, $5, $6)`,
		id, fileID, f.scope.OrganizationID, f.scope.ProjectID, sourcePath, storedFileID)
	require.NoError(t, err)
	return id
}

type taskSeed struct {
	storedFileID, status, step, kind string
	locales                          string
	owner                            *string
	after                            *string
}

// mustTask seeds a task for a person on a file. The defaults are an open proofread task on the
// fixture's first file, in French, owned by the fixture's person.
func (f taskFixture) mustTask(t *testing.T, seed taskSeed) string {
	t.Helper()
	if seed.storedFileID == "" {
		seed.storedFileID = f.storedFileID
	}
	if seed.status == "" {
		seed.status = "waiting_for_review"
	}
	if seed.kind == "" {
		seed.kind = "proofread"
	}
	if seed.locales == "" {
		seed.locales = `["fr"]`
	}
	if seed.owner == nil {
		seed.owner = &f.scope.UserID
	}
	metadata := `{}`
	if seed.step != "" {
		metadata = `{"workflowTaskStep":"` + seed.step + `"}`
	}
	id := "job_" + uuid.NewString()
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into jobs (id, organization_id, project_id, kind, status, input_payload, owner_user_id, assignee_type, after_job_id)
        values ($1, $2, $3, $4::job_kind, $5::job_status,
            jsonb_build_object('sourceFileId', $6::text, 'sourceLocale', 'en', 'targetLocales', $7::jsonb, 'metadata', $8::jsonb),
            $9, 'user', $10)`,
		id, f.scope.OrganizationID, f.scope.ProjectID, seed.kind, seed.status, seed.storedFileID, seed.locales, metadata, *seed.owner, seed.after)
	require.NoError(t, err)
	// The upload the task was made for, which names its file and branch.
	var version *string
	if id, ok := f.versions[seed.storedFileID]; ok {
		version = &id
	}
	_, err = f.scope.Pool.Exec(t.Context(), `insert into translation_job_details (job_id, type, source_file_version_id) values ($1, 'file', $2)`, id, version)
	require.NoError(t, err)
	return id
}

// mustOtherMember seeds another member of the workspace and returns their user id.
func (f taskFixture) mustOtherMember(t *testing.T) string {
	t.Helper()
	id := uuid.NewString()
	_, err := f.scope.Pool.Exec(t.Context(), `insert into users (id, workos_user_id, email) values ($1, $2, $3)`,
		id, "user_"+id, id+"@example.test")
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(t.Context(), `
        insert into organization_memberships (organization_id, user_id, role, workos_membership_id)
        values ($1, $2, 'translator', $3)`, f.scope.OrganizationID, id, "om_"+id)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = f.scope.Pool.Exec(context.Background(), `delete from users where id=$1`, id)
	})
	return id
}

func (f taskFixture) cat(method, suffix, body string) *httptest.ResponseRecorder {
	return editorCatRequestScope(f.editor, f.scope, method, editorCatPathFor(f.scope, "/files/detail/cat"+suffix), body)
}

func (f taskFixture) queue(sourcePath, locale, extra string) *httptest.ResponseRecorder {
	return f.cat(http.MethodGet, "/queue?sourcePath="+url.QueryEscape(sourcePath)+"&targetLocale="+locale+extra, "")
}

func (f taskFixture) save(sourcePath, locale, keyID string, approve bool) *httptest.ResponseRecorder {
	body := `{"sourcePath":"` + sourcePath + `","targetLocale":"` + locale + `","externalStringId":"` + keyID + `","text":"Bonjour"`
	if approve {
		body += `,"approve":true`
	}
	return f.cat(http.MethodPost, "/translations", body+`}`)
}

func (f taskFixture) jobList(query string) []string {
	return decodeProjectJobIDsLoose(projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs"+query)))
}

func decodeProjectJobIDsLoose(rec *httptest.ResponseRecorder) []string {
	var body struct {
		Jobs []struct {
			ID string `json:"id"`
		} `json:"jobs"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	ids := []string{}
	for _, job := range body.Jobs {
		ids = append(ids, job.ID)
	}
	return ids
}

func (f taskFixture) jobDetailCode(jobID string) int {
	return projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+jobID)).Code
}

func TestVendorJobListAndTaskPage(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	other := f.mustOtherMember(t)
	open := f.mustTask(t, taskSeed{step: "edit"})
	waitingFor := f.mustTask(t, taskSeed{owner: &other})
	waiting := f.mustTask(t, taskSeed{status: "queued", after: &waitingFor})
	finished := f.mustTask(t, taskSeed{status: "succeeded"})
	cancelled := f.mustTask(t, taskSeed{status: "cancelled"})
	translate := f.mustTask(t, taskSeed{kind: "translation", step: "translate"})
	// An AI translation job carrying the translate step is no task for people.
	aiTranslation := f.mustTask(t, taskSeed{kind: "translation", step: "translate", status: "running"})
	queuedNotWaiting := f.mustTask(t, taskSeed{status: "queued"})
	// A task on chosen strings names no file.
	stringsTask := mustProjectJob(t, f.scope, projectJobSeed{kind: "proofread", status: "waiting_for_review", ownerUserID: &f.scope.UserID})
	// A job mirrored from a provider, matched to the person by owner.
	mirrored := f.mustTask(t, taskSeed{})
	mustExternalJobDetails(t, f.scope, mirrored, "synced", `[]`)

	t.Run("the assigned list holds their open and waiting tasks only", func(t *testing.T) {
		require.ElementsMatch(t, []string{open, waiting, translate}, f.jobList("?relationship=assigned&limit=100"))
		require.ElementsMatch(t, []string{open, translate}, f.jobList("?relationship=assigned&status=waiting_for_review"))
	})

	t.Run("every other list is empty", func(t *testing.T) {
		require.Empty(t, f.jobList(""))
		require.Empty(t, f.jobList("?relationship=created"))
		require.Empty(t, f.jobList("?open=1"))
	})

	t.Run("the task page opens for their open and waiting tasks only", func(t *testing.T) {
		require.Equal(t, http.StatusOK, f.jobDetailCode(open))
		require.Equal(t, http.StatusOK, f.jobDetailCode(waiting))
		require.Equal(t, http.StatusOK, f.jobDetailCode(translate))
		for name, hidden := range map[string]string{
			"another person's task": waitingFor, "finished": finished, "cancelled": cancelled,
			"AI translation job": aiTranslation, "queued without an earlier task": queuedNotWaiting,
			"chosen strings": stringsTask, "provider mirror": mirrored,
		} {
			require.Equal(t, http.StatusNotFound, f.jobDetailCode(hidden), name)
		}
	})

	t.Run("a task given to someone else is gone", func(t *testing.T) {
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id=$2 where id=$1`, open, other)
		require.NoError(t, err)
		require.NotContains(t, f.jobList("?relationship=assigned"), open)
		require.Equal(t, http.StatusNotFound, f.jobDetailCode(open))
	})

	t.Run("a team they were left in opens nothing", func(t *testing.T) {
		f.scope.MustTeam(t, "default", "Default", "member")
		require.Empty(t, f.jobList(""))
		require.Equal(t, http.StatusNotFound, f.jobDetailCode(finished))
		require.Equal(t, http.StatusNotFound, f.jobDetailCode(waitingFor))
	})
}

func TestVendorClosedProjectRoutes(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	task := f.mustTask(t, taskSeed{})
	for _, suffix := range []string{
		"/projects", "/projects/" + f.scope.ProjectID, "/projects/" + f.scope.ProjectID + "/files",
		"/projects/" + f.scope.ProjectID + "/jobs", "/projects/" + f.scope.ProjectID + "/jobs/" + task,
		"/projects/" + f.scope.ProjectID + "/members", "/projects/" + f.scope.ProjectID + "/content-editor-behavior",
		"/workspace-files", "/jobs/" + task + "/events", "/jobs/" + task + "/files", "/jobs/" + task + "/comments",
		"/project-templates",
	} {
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath(suffix))
		require.Equal(t, http.StatusForbidden, rec.Code, suffix+": "+rec.Body.String())
		require.Contains(t, rec.Body.String(), "organization_access_denied", suffix)
	}
	// Opened for a vendor team's manager only; anyone else in a vendor team finds nothing.
	rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+task+"/assignable-owners"))
	require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
}

// teamTaskFixture is a vendor team whose manager is the fixture's person, with one other person
// in it, and a task given to the team.
type teamTaskFixture struct {
	taskFixture
	teamID, teammate, task string
}

func newTeamTaskFixture(t *testing.T) teamTaskFixture {
	t.Helper()
	f := teamTaskFixture{taskFixture: newTaskFixture(t, vendorRole)}
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        update team_memberships tm set role = 'manager' from teams t
        where t.id = tm.team_id and t.is_vendor and tm.user_id = $1
        returning tm.team_id`, f.scope.UserID).Scan(&f.teamID))
	// The seed stores a stand-in role; the stored role decides who can be handed a task.
	_, err := f.scope.Pool.Exec(t.Context(), `update organization_memberships set role='reviewer' where user_id=$1`, f.scope.UserID)
	require.NoError(t, err)
	f.teammate = f.mustOtherMember(t)
	f.join(t, f.teamID, f.teammate, "member")
	f.task = f.mustTask(t, taskSeed{})
	f.giveToTeam(t, f.task, f.teamID, nil)
	return f
}

func (f teamTaskFixture) join(t *testing.T, teamID, userID, role string) {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, $3::team_membership_role)`, teamID, userID, role)
	require.NoError(t, err)
}

// Whoever hands out work sees who is away before they choose.
func TestAvailabilityWhereWorkIsHandedOut(t *testing.T) {
	f := newTeamTaskFixture(t)
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into user_availability_periods (user_id, kind, starts_on, ends_on, timezone)
        values ($1, 'away', current_date + 2, current_date + 5, 'UTC'), ($1, 'away', current_date + 60, current_date + 61, 'UTC')`, f.teammate)
	require.NoError(t, err)
	kinds := func(suffix string) map[string][]string {
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath(suffix))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Members []struct {
				UserID       string               `json:"userId"`
				Availability []availabilityPeriod `json:"availability"`
			} `json:"members"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		byUser := map[string][]string{}
		for _, member := range body.Members {
			byUser[member.UserID] = []string{}
			for _, period := range member.Availability {
				byUser[member.UserID] = append(byUser[member.UserID], period.Kind)
			}
		}
		return byUser
	}
	// Only the holiday within two weeks shows.
	owners := kinds("/jobs/" + f.task + "/assignable-owners")
	require.Equal(t, []string{"away"}, owners[f.teammate])
	require.Empty(t, owners[f.scope.UserID])
}

// giveToTeam gives the task to the team, first to claim it, held by owner or by no one.
func (f teamTaskFixture) giveToTeam(t *testing.T, jobID, teamID string, owner *string) {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), `
        update jobs set assignment_mode = 'claim', owner_user_id = $2,
            assignee_type = case when $2::uuid is null then null else 'user'::job_assignee_type end
        where id = $1`, jobID, owner)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(t.Context(), `
        insert into job_audience_entries (organization_id, job_id, position, kind, team_id)
        select organization_id, id, 0, 'team', $2::uuid from jobs
        where id = $1 and not exists (select 1 from job_audience_entries where job_id = $1 and team_id = $2::uuid)`, jobID, teamID)
	require.NoError(t, err)
}

func (f teamTaskFixture) ownerEmails(t *testing.T, jobID string) (int, []string) {
	t.Helper()
	rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+jobID+"/assignable-owners"))
	var body struct {
		Members []struct {
			UserID string `json:"userId"`
		} `json:"members"`
		Teams []any `json:"teams"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	require.Empty(t, body.Teams, "a manager hands out to people, not to teams")
	ids := []string{}
	for _, member := range body.Members {
		ids = append(ids, member.UserID)
	}
	return rec.Code, ids
}

func TestVendorTeamManagerSeesTheTeamsTasks(t *testing.T) {
	f := newTeamTaskFixture(t)
	outsider := f.mustOtherMember(t)
	// A person in the team whose role only reads cannot be handed a task.
	reader := f.mustOtherMember(t)
	_, err := f.scope.Pool.Exec(t.Context(), `update organization_memberships set role='member' where user_id=$1`, reader)
	require.NoError(t, err)
	f.join(t, f.teamID, reader, "member")
	handedOut := f.mustTask(t, taskSeed{})
	f.giveToTeam(t, handedOut, f.teamID, &f.teammate)
	waitingFor := f.mustTask(t, taskSeed{owner: &outsider})
	waiting := f.mustTask(t, taskSeed{status: "queued", after: &waitingFor})
	f.giveToTeam(t, waiting, f.teamID, nil)
	finished := f.mustTask(t, taskSeed{status: "succeeded"})
	f.giveToTeam(t, finished, f.teamID, nil)
	// The teammate's own task, given to them and not to the team, is not the team's.
	direct := f.mustTask(t, taskSeed{owner: &f.teammate})
	otherTeam := mustVendorTeam(t, f.scope)
	elsewhere := f.mustTask(t, taskSeed{owner: &outsider})
	f.giveToTeam(t, elsewhere, otherTeam, nil)

	t.Run("the manager's list and task pages hold the team's open and waiting tasks", func(t *testing.T) {
		require.ElementsMatch(t, []string{f.task, handedOut, waiting}, f.jobList("?relationship=assigned&limit=100"))
		for _, id := range []string{f.task, handedOut, waiting} {
			require.Equal(t, http.StatusOK, f.jobDetailCode(id))
		}
		for name, hidden := range map[string]string{
			"finished": finished, "given to a person in the team": direct, "another team's": elsewhere,
		} {
			require.Equal(t, http.StatusNotFound, f.jobDetailCode(hidden), name)
		}
	})

	t.Run("the manager hands a task to the team's people who work on jobs", func(t *testing.T) {
		code, ids := f.ownerEmails(t, f.task)
		require.Equal(t, http.StatusOK, code)
		require.ElementsMatch(t, []string{f.scope.UserID, f.teammate}, ids)
		code, _ = f.ownerEmails(t, elsewhere)
		require.Equal(t, http.StatusNotFound, code)
		code, _ = f.ownerEmails(t, finished)
		require.Equal(t, http.StatusNotFound, code)
	})

	t.Run("seeing a team task does not open its editor", func(t *testing.T) {
		require.NotEqual(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
		f.giveToTeam(t, f.task, f.teamID, &f.scope.UserID)
		require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
		f.giveToTeam(t, f.task, f.teamID, nil)
	})

	t.Run("a member of the team may claim the team's open task, but not hand tasks out", func(t *testing.T) {
		_, err := f.scope.Pool.Exec(t.Context(), `update team_memberships set role='member' where team_id=$1 and user_id=$2`, f.teamID, f.scope.UserID)
		require.NoError(t, err)
		require.Empty(t, f.jobList("?relationship=assigned"))
		// The team is the task's audience, so they see it among their Available tasks and on its page.
		require.Contains(t, f.jobList("?relationship=available&limit=100"), f.task)
		require.Equal(t, http.StatusOK, f.jobDetailCode(f.task))
		// A task handed to someone else in the team stays hidden.
		require.Equal(t, http.StatusNotFound, f.jobDetailCode(handedOut))
		code, _ := f.ownerEmails(t, f.task)
		require.Equal(t, http.StatusNotFound, code)
	})
}

func TestVendorEditorIsHeldToTheTask(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.mustTask(t, taskSeed{step: "edit"})

	t.Run("the task's file in the task's language", func(t *testing.T) {
		rec := f.queue(f.path, "fr", "")
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Queue struct {
				CanEditTranslations bool               `json:"canEditTranslations"`
				TeamGlossaries      []json.RawMessage  `json:"teamGlossaries"`
				ContributorTeams    []json.RawMessage  `json:"contributorTeams"`
				Segments            []editorCatSegment `json:"segments"`
			} `json:"contentEditorQueue"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.True(t, body.Queue.CanEditTranslations)
		require.Empty(t, body.Queue.TeamGlossaries)
		require.Empty(t, body.Queue.ContributorTeams)
		require.Len(t, body.Queue.Segments, 1)
		require.Equal(t, http.StatusOK, f.cat(http.MethodGet, "?sourcePath="+url.QueryEscape(f.path)+"&targetLocale=fr", "").Code)
	})

	t.Run("refused outside the task", func(t *testing.T) {
		for name, rec := range map[string]*httptest.ResponseRecorder{
			"another file":               f.queue(f.otherPath, "fr", ""),
			"another language":           f.queue(f.path, "de", ""),
			"all files":                  f.queue("*", "fr", ""),
			"several files":              f.queue(f.path, "fr", "&sourcePaths="+url.QueryEscape(f.otherPath)),
			"groups across files":        f.queue("*", "fr", "&grouped=true"),
			"groups with another file":   f.queue(f.path, "fr", "&grouped=true&sourcePaths="+url.QueryEscape(f.otherPath)),
			"another branch":             f.queue(f.path, "fr", "&branch=feature"),
			"a file that does not exist": f.queue("missing.json", "fr", ""),
		} {
			require.Equal(t, http.StatusForbidden, rec.Code, name+": "+rec.Body.String())
		}
	})

	t.Run("identical strings within the task's file", func(t *testing.T) {
		require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "&grouped=true").Code)
		variants := "/segments/" + f.keyID + "/variants?sourcePath=" + url.QueryEscape(f.path) + "&targetLocale=fr"
		require.Equal(t, http.StatusOK, f.cat(http.MethodGet, variants+"&groupSourcePath="+url.QueryEscape(f.path), "").Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodGet, variants+"&groupSourcePath=*", "").Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodGet, variants+"&groupSourcePath="+url.QueryEscape(f.path)+"&groupSourcePaths="+url.QueryEscape(f.otherPath), "").Code)
	})

	t.Run("reads for one string", func(t *testing.T) {
		query := "?sourcePath=" + url.QueryEscape(f.path) + "&targetLocale=fr"
		for _, suffix := range []string{"/target", "/comments", "/revisions"} {
			require.Equal(t, http.StatusOK, f.cat(http.MethodGet, "/segments/"+f.keyID+suffix+query, "").Code, suffix)
		}
		// A string of another file cannot be read by naming the task's file.
		require.Equal(t, http.StatusNotFound, f.cat(http.MethodGet, "/segments/"+f.otherKey+"/comments"+query, "").Code)
		otherQuery := "?sourcePath=" + url.QueryEscape(f.otherPath) + "&targetLocale=fr"
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodGet, "/segments/"+f.otherKey+"/comments"+otherQuery, "").Code)
	})

	t.Run("the translations of many strings", func(t *testing.T) {
		body := func(path, key, locales string) string {
			return `{"segments":[{"externalStringId":"` + key + `","sourcePath":"` + path + `"}],"targetLocales":` + locales + `}`
		}
		require.Equal(t, http.StatusOK, f.cat(http.MethodPost, "/targets", body(f.path, f.keyID, `["fr"]`)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/targets", body(f.otherPath, f.otherKey, `["fr"]`)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/targets", body(f.path, f.keyID, `["fr","de"]`)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/targets", body("*", f.otherKey, `["fr"]`)).Code)
	})

	t.Run("saving and commenting", func(t *testing.T) {
		require.Equal(t, http.StatusOK, f.save(f.path, "fr", f.keyID, false).Code)
		require.Equal(t, http.StatusForbidden, f.save(f.otherPath, "fr", f.otherKey, false).Code)
		require.Equal(t, http.StatusForbidden, f.save(f.path, "de", f.keyID, false).Code)
		// Naming the task's file does not reach a string of another file.
		require.NotEqual(t, http.StatusOK, f.save(f.path, "fr", f.otherKey, false).Code)
		group := func(scope string) string {
			return `{"sourcePath":"` + f.path + `","targetLocale":"fr","externalStringId":"` + f.keyID + `","text":"Bonjour","group":` + scope + `}`
		}
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/translations", group(`{"sourcePath":"*"}`)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/translations", group(`{"sourcePath":"`+f.path+`","sourcePaths":["`+f.otherPath+`"]}`)).Code)
		rec := f.cat(http.MethodPost, "/translations", group(`{"sourcePath":"`+f.path+`"}`))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		comment := func(path, locale, key string) string {
			return `{"sourcePath":"` + path + `","targetLocale":"` + locale + `","externalStringId":"` + key + `","text":"A note"}`
		}
		require.Equal(t, http.StatusOK, f.cat(http.MethodPost, "/comments", comment(f.path, "fr", f.keyID)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/comments", comment(f.otherPath, "fr", f.otherKey)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/comments", comment(f.path, "de", f.keyID)).Code)
	})

	t.Run("attached screenshots", func(t *testing.T) {
		body := func(path, key string) string {
			return `{"sourcePath":"` + path + `","externalStringId":"` + key + `"}`
		}
		require.Equal(t, http.StatusOK, f.cat(http.MethodPost, "/visual-context", body(f.path, f.keyID)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/visual-context", body(f.otherPath, f.otherKey)).Code)

		mustLibraryBinding(t, f.scope, mustReadyVisualContextScreenshot(t, f.scope), f.otherKey, "manual")
		rows := func(path, key string) string {
			return `{"sourcePath":"` + path + `","externalStringIds":["` + key + `"]}`
		}
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/visual-context/strings", rows(f.otherPath, f.otherKey)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/visual-context/strings", rows("*", f.otherKey)).Code)
		// Naming the task's file does not reach the screenshot of a string of another file.
		rec := f.cat(http.MethodPost, "/visual-context/strings", rows(f.path, f.otherKey))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"screenshots":[],"strings":[]}`, rec.Body.String())
	})

	t.Run("nearby strings", func(t *testing.T) {
		rows := func(path, locale, key string) string {
			return `{"sourcePath":"` + path + `","targetLocale":"` + locale + `","externalStringIds":["` + key + `"]}`
		}
		require.Equal(t, http.StatusOK, f.cat(http.MethodPost, "/queue/nearby", rows(f.path, "fr", f.keyID)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/queue/nearby", rows(f.path, "de", f.keyID)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/queue/nearby", rows(f.otherPath, "fr", f.otherKey)).Code)
		require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/queue/nearby", rows("*", "fr", f.otherKey)).Code)
		// Naming the task's file does not reach the strings around a string of another file.
		rec := f.cat(http.MethodPost, "/queue/nearby", rows(f.path, "fr", f.otherKey))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.JSONEq(t, `{"nearby":[],"strings":[]}`, rec.Body.String())
	})

	t.Run("every other editor route refuses a vendor", func(t *testing.T) {
		q := "?sourcePath=" + url.QueryEscape(f.path) + "&targetLocale=fr"
		own := `"sourcePath":"` + f.path + `","targetLocale":"fr"`
		ids := `"externalStringIds":["` + f.keyID + `"]`
		for _, route := range []struct{ name, method, suffix, body string }{
			{"activity log", http.MethodGet, "/activity-logs" + q, ""},
			{"parse back", http.MethodPost, "/document/parse-back", `{` + own + `,"content":""}`},
			{"status", http.MethodPatch, "/translations/status", `{` + own + `,"externalStringId":"` + f.keyID + `","status":"approved"}`},
			{"resolve comment", http.MethodPatch, "/comments/" + uuid.NewString() + "/resolve", `{}`},
			{"lookup in the service", http.MethodPost, "/concordance", `{"sourceLocale":"en","targetLocale":"fr","sourceText":"Hello"}`},
			{"free-text concordance search", http.MethodPost, "/concordance-search", `{"sourceLocale":"en","targetLocale":"fr","query":"Hello"}`},
			{"best memory matches", http.MethodPost, "/tm-best-matches", `{"sourceLocale":"en","targetLocale":"fr","segments":[{"externalStringId":"` + f.keyID + `","sourceText":"Hello"}]}`},
			{"memory entry", http.MethodGet, "/tm-segments/" + uuid.NewString(), ""},
			{"edit memory entry", http.MethodPatch, "/tm-segments/" + uuid.NewString(), `{}`},
			{"delete memory record", http.MethodDelete, "/tm-segments/" + uuid.NewString() + "/records/" + uuid.NewString(), ""},
			{"upload screenshot", http.MethodPost, "/visual-context/screenshots", `{"sourcePath":"` + f.path + `"}`},
			{"delete screenshot", http.MethodDelete, "/visual-context/screenshots/" + uuid.NewString(), ""},
			{"hide", http.MethodPost, "/strings/hidden", `{"sourcePath":"` + f.path + `",` + ids + `,"isHidden":true}`},
			{"lock", http.MethodPost, "/strings/locked", `{` + own + `,` + ids + `,"isLocked":true}`},
			{"string limit", http.MethodPost, "/segments/" + f.keyID + "/max-length", `{"sourcePath":"` + f.path + `","maxLength":10}`},
			{"limit of several strings", http.MethodPost, "/strings/max-length", `{"sourcePath":"` + f.path + `",` + ids + `,"maxLength":10}`},
			{"comments of several strings", http.MethodPost, "/strings/comments/delete", `{` + own + `,` + ids + `,"onlyResolved":false}`},
			{"tags", http.MethodPost, "/strings/tags", `{"sourcePath":"` + f.path + `",` + ids + `,"addTags":["x"]}`},
			{"design link", http.MethodPost, "/segments/" + f.keyID + "/design-url", `{"sourcePath":"` + f.path + `","designUrl":"https://example.test"}`},
			{"context note", http.MethodPost, "/segments/" + f.keyID + "/context", `{"sourcePath":"` + f.path + `","externalStringId":"` + f.keyID + `","context":"Note"}`},
			{"source text", http.MethodPost, "/segments/" + f.keyID + "/source-text", `{"sourcePath":"` + f.path + `","sourceText":"Hi"}`},
			{"image status", http.MethodPatch, "/images/status", `{` + own + `,"status":"approved"}`},
			{"treat as image", http.MethodPost, "/segments/" + f.keyID + "/treat-as-image", `{"sourcePath":"` + f.path + `","treatAsImage":true}`},
		} {
			rec := f.cat(route.method, route.suffix, route.body)
			require.Equal(t, http.StatusForbidden, rec.Code, route.name+": "+rec.Body.String())
			require.Contains(t, rec.Body.String(), "organization_access_denied", route.name)
		}
		rec := editorCatRequestScope(f.editor, f.scope, http.MethodPost, editorCatPathFor(f.scope, "/files/string-context"), `{"sourcePath":"`+f.path+`","key":"greeting","text":"Hello","cachedOnly":true}`)
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
	})
}

// What a vendor may do inside a task follows their role, as for anyone: a reviewer approves on
// either step.
func TestVendorRoleDecidesApproving(t *testing.T) {
	t.Run("a reviewer approves on a post-edit task", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		f.mustTask(t, taskSeed{step: "edit"})
		rec := f.save(f.path, "fr", f.keyID, true)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		require.Contains(t, f.queue(f.path, "fr", "").Body.String(), `"canApproveTranslations":true`)
	})

	t.Run("a reviewer restores an approved version on a post-edit task", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		f.mustTask(t, taskSeed{step: "edit"})
		translationID := mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Salut", "draft")
		var revisionID string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id, target_locale, text, status, provenance, origin, actor_kind)
            values ($1, $2, $3, $4, 'fr', 'Bonjour', 'approved', 'manual', 'human', 'user') returning id`,
			f.scope.OrganizationID, f.scope.ProjectID, translationID, f.keyID).Scan(&revisionID))
		rec := f.cat(http.MethodPost, "/segments/"+f.keyID+"/revisions/"+revisionID+"/restore", `{"sourcePath":"`+f.path+`","targetLocale":"fr"}`)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	})
}

// sendBack sends the string back with a reason, as the fixture's person.
func (f taskFixture) sendBack(sourcePath, locale, keyID string) *httptest.ResponseRecorder {
	return f.cat(http.MethodPost, "/segments/"+keyID+"/send-back",
		`{"sourcePath":"`+sourcePath+`","targetLocale":"`+locale+`","reason":"Use the formal greeting."}`)
}

// mustTranslationBy seeds a French translation whose text the person wrote.
func (f taskFixture) mustTranslationBy(t *testing.T, keyID, userID string) {
	t.Helper()
	translationID := mustEditorCatTranslation(t, f.scope, keyID, "fr", "Salut", "needs_review")
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id, target_locale, text, status, provenance, actor_kind, actor_user_id)
        values ($1, $2, $3, $4, 'fr', 'Salut', 'needs_review', 'manual', 'user', $5)`,
		f.scope.OrganizationID, f.scope.ProjectID, translationID, keyID, userID)
	require.NoError(t, err)
}

func decodeSendBack(t *testing.T, rec *httptest.ResponseRecorder) (notified []string, reopenedJobID *string) {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct {
		NotifiedUserIDs []string `json:"notifiedUserIds"`
		ReopenedJobID   *string  `json:"reopenedJobId"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body.NotifiedUserIDs, body.ReopenedJobID
}

// An agency's proofreader sends a string back to its post-editor, who marked their task done and
// has no other way into the project.
func TestVendorSendsAStringBackToTheirColleague(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	postEditor := f.mustOtherMember(t)
	mustVendorTeam(t, f.scope, postEditor)
	postEdit := f.mustTask(t, taskSeed{step: "edit", status: "succeeded", owner: &postEditor})
	proofread := f.mustTask(t, taskSeed{step: "proofread", after: &postEdit})
	f.mustTranslationBy(t, f.keyID, postEditor)
	f.mustTranslationBy(t, f.otherKey, postEditor)

	t.Run("refused outside the task", func(t *testing.T) {
		require.Equal(t, http.StatusForbidden, f.sendBack(f.otherPath, "fr", f.otherKey).Code, "another file")
		require.Equal(t, http.StatusForbidden, f.sendBack(f.path, "de", f.keyID).Code, "another language")
		require.NotEqual(t, http.StatusOK, f.sendBack(f.path, "fr", f.otherKey).Code, "a string of another file, naming the task's file")
	})

	notified, reopened := decodeSendBack(t, f.sendBack(f.path, "fr", f.keyID))
	require.Equal(t, []string{postEditor}, notified)
	require.Equal(t, &postEdit, reopened)

	var status, owner string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select status::text, owner_user_id::text from jobs where id = $1`, postEdit).Scan(&status, &owner))
	require.Equal(t, "waiting_for_review", status)
	require.Equal(t, postEditor, owner)
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select status::text from jobs where id = $1`, proofread).Scan(&status))
	require.Equal(t, "waiting_for_review", status, "the proofread task stays open")

	// The notification is about the task, the only kind a vendor may read.
	count := func(vendor bool) (visible int) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            select count(*) from issue_notifications n left join projects p on p.id = n.project_id
            where n.organization_id = $1 and n.recipient_user_id = $2 and n.type = 'sent_back'
                and n.job_id = '`+postEdit+`' and n.payload->>'commentExcerpt' = 'Use the formal greeting.'
                and `+notificationAccessSQL(vendor, 3, 2, 1), f.scope.OrganizationID, postEditor, false).Scan(&visible))
		return visible
	}
	require.Equal(t, 1, count(true))

	t.Run("a vendor translator cannot", func(t *testing.T) {
		f.editor.membership = f.scope.Membership("translator")
		require.Equal(t, http.StatusForbidden, f.sendBack(f.path, "fr", f.keyID).Code)
	})
	t.Run("closed again with the task", func(t *testing.T) {
		f.editor.membership = f.scope.Membership("reviewer")
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status = 'succeeded' where id = $1`, proofread)
		require.NoError(t, err)
		require.Equal(t, http.StatusNotFound, f.sendBack(f.path, "fr", f.keyID).Code)
	})
}

// The company's own reviewer sends back what someone wrote who opens the project only through
// their tasks.
func TestSendBackToSomeoneOutsideTheProject(t *testing.T) {
	seed := func(t *testing.T) (taskFixture, string) {
		f := newTaskFixture(t, "admin")
		vendor := f.mustOtherMember(t)
		mustVendorTeam(t, f.scope, vendor)
		f.mustTranslationBy(t, f.keyID, vendor)
		return f, vendor
	}
	t.Run("their done task reopens", func(t *testing.T) {
		f, vendor := seed(t)
		task := f.mustTask(t, taskSeed{step: "edit", status: "succeeded", owner: &vendor})
		notified, reopened := decodeSendBack(t, f.sendBack(f.path, "fr", f.keyID))
		require.Equal(t, []string{vendor}, notified)
		require.Equal(t, &task, reopened)
	})
	t.Run("a member of no team on the project", func(t *testing.T) {
		f := newTaskFixture(t, "admin")
		member := f.mustOtherMember(t)
		f.mustTranslationBy(t, f.keyID, member)
		task := f.mustTask(t, taskSeed{step: "edit", status: "succeeded", owner: &member})
		notified, reopened := decodeSendBack(t, f.sendBack(f.path, "fr", f.keyID))
		require.Equal(t, []string{member}, notified)
		require.Equal(t, &task, reopened)
	})
	t.Run("their open task already holds it", func(t *testing.T) {
		f, vendor := seed(t)
		f.mustTask(t, taskSeed{step: "edit", owner: &vendor})
		notified, reopened := decodeSendBack(t, f.sendBack(f.path, "fr", f.keyID))
		require.Equal(t, []string{vendor}, notified)
		require.Nil(t, reopened)
	})
	t.Run("no task of theirs holds it", func(t *testing.T) {
		f, vendor := seed(t)
		f.mustTask(t, taskSeed{step: "edit", status: "succeeded", owner: &vendor, storedFileID: f.otherStoredFile})
		notified, reopened := decodeSendBack(t, f.sendBack(f.path, "fr", f.keyID))
		require.Empty(t, notified)
		require.Nil(t, reopened)
	})
	t.Run("they left the workspace", func(t *testing.T) {
		f, vendor := seed(t)
		task := f.mustTask(t, taskSeed{step: "edit", status: "succeeded", owner: &vendor})
		_, err := f.scope.Pool.Exec(t.Context(), `delete from organization_memberships where user_id = $1`, vendor)
		require.NoError(t, err)
		notified, reopened := decodeSendBack(t, f.sendBack(f.path, "fr", f.keyID))
		require.Empty(t, notified)
		require.Nil(t, reopened)
		var status string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select status::text from jobs where id = $1`, task).Scan(&status))
		require.Equal(t, "succeeded", status)
	})
}

// A vendor undoes their own find and replace in the task's file. Undo stays held to the task:
// it must name the task's file and language, and every string the operation wrote must be in it.
func TestVendorUndoesTheirOwnReplace(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.mustTask(t, taskSeed{step: "edit"})
	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Acme", "draft")
	// A replace over one string has no operation to undo, so the file gets a second one.
	var fileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select repository_source_file_id from project_translation_keys where id=$1`, f.keyID).Scan(&fileID))
	secondKey := mustEditorCatKey(t, f.scope, fileID, "welcome", "Welcome")
	mustEditorCatTranslation(t, f.scope, secondKey, "fr", "Acme bienvenue", "draft")
	textOf := func(keyID string) string {
		t.Helper()
		var text string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select text from project_translations where translation_key_id=$1 and target_locale='fr'`, keyID).Scan(&text))
		return text
	}

	rec := f.cat(http.MethodPost, "/replace", `{"sourcePath":"`+f.path+`","targetLocale":"fr","find":"Acme","replace":"Nova","externalStringIds":["`+f.keyID+`","`+secondKey+`"]}`)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var applied editorCatReplaceApplyResponse
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &applied))
	require.Equal(t, 2, applied.ReplacedCount)
	require.NotEmpty(t, applied.OperationID)
	require.Equal(t, "Nova", textOf(f.keyID))

	undo := func(operationID, query string) *httptest.ResponseRecorder {
		return f.cat(http.MethodPost, "/operations/"+operationID+"/undo"+query, "")
	}
	own := "?sourcePath=" + url.QueryEscape(f.path) + "&targetLocale=fr"
	require.Equal(t, http.StatusForbidden, undo(applied.OperationID, "").Code)
	require.Equal(t, http.StatusForbidden, undo(applied.OperationID, "?sourcePath="+url.QueryEscape(f.path)+"&targetLocale=de").Code)
	rec = undo(applied.OperationID, own)
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Equal(t, "Acme", textOf(f.keyID))
	require.Equal(t, "Acme bienvenue", textOf(secondKey))

	// An operation that also wrote a string of another file is not theirs to undo.
	otherTranslation := mustEditorCatTranslation(t, f.scope, f.otherKey, "fr", "Au revoir", "draft")
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id, target_locale, text, status, provenance, origin, actor_kind, actor_user_id, operation_id)
        values ($1, $2, $3, $4, 'fr', 'Au revoir', 'draft', 'manual', 'human', 'user', $5, 'op-other-file')`,
		f.scope.OrganizationID, f.scope.ProjectID, otherTranslation, f.otherKey, f.scope.UserID)
	require.NoError(t, err)
	rec = undo("op-other-file", own)
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}

func TestVendorEditorOpensForATranslateTask(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.mustTask(t, taskSeed{kind: "translation", step: "translate"})
	require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
	require.Equal(t, http.StatusOK, f.save(f.path, "fr", f.keyID, false).Code)
	require.Equal(t, http.StatusForbidden, f.queue(f.path, "de", "").Code)
	require.Equal(t, http.StatusForbidden, f.queue(f.otherPath, "fr", "").Code)
}

func TestVendorEditorClosesWhenTheTaskIsNotOpen(t *testing.T) {
	for name, seed := range map[string]taskSeed{
		"finished":  {status: "succeeded"},
		"cancelled": {status: "cancelled"},
		"waiting":   {status: "queued"},
	} {
		t.Run(name, func(t *testing.T) {
			f := newTaskFixture(t, vendorRole)
			if name == "waiting" {
				earlier := f.mustTask(t, taskSeed{status: "succeeded"})
				seed.after = &earlier
			}
			f.mustTask(t, seed)
			require.Equal(t, http.StatusNotFound, f.queue(f.path, "fr", "").Code)
			require.Equal(t, http.StatusNotFound, f.save(f.path, "fr", f.keyID, false).Code)
		})
	}

	t.Run("an AI translation job", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		f.mustTask(t, taskSeed{kind: "translation", step: "translate", status: "running"})
		require.Equal(t, http.StatusNotFound, f.queue(f.path, "fr", "").Code)
	})

	t.Run("given to someone else", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		task := f.mustTask(t, taskSeed{})
		require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
		other := f.mustOtherMember(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id=$2 where id=$1`, task, other)
		require.NoError(t, err)
		require.Equal(t, http.StatusNotFound, f.queue(f.path, "fr", "").Code)
	})

	t.Run("no task at all", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		require.Equal(t, http.StatusNotFound, f.queue(f.path, "fr", "").Code)
	})

	t.Run("a team they were left in opens nothing more", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		f.scope.MustTeam(t, "default", "Default", "member")
		require.Equal(t, http.StatusNotFound, f.queue(f.path, "fr", "").Code)
		f.mustTask(t, taskSeed{})
		require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
		require.Equal(t, http.StatusForbidden, f.queue(f.otherPath, "fr", "").Code)
	})

	t.Run("another workspace's task opens nothing", func(t *testing.T) {
		f := newTaskFixture(t, vendorRole)
		elsewhere := newTaskFixture(t, "admin")
		elsewhere.mustTask(t, taskSeed{owner: &f.scope.UserID})
		require.Equal(t, http.StatusNotFound, f.queue(f.path, "fr", "").Code)
	})
}

// A member who is not on the project's team reaches a task they own the same way, with the
// rights their role already gave them.
func TestTaskOwnerOutsideTheProjectTeam(t *testing.T) {
	t.Run("translator", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		require.Equal(t, http.StatusNotFound, f.queue(f.path, "fr", "").Code)
		task := f.mustTask(t, taskSeed{step: "edit"})
		require.Equal(t, http.StatusOK, f.jobDetailCode(task))
		require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
		require.Equal(t, http.StatusForbidden, f.queue(f.otherPath, "fr", "").Code)
		require.Equal(t, http.StatusForbidden, f.queue(f.path, "de", "").Code)
		// Their role decides approving: a translator saves but never approves.
		require.Equal(t, http.StatusForbidden, f.save(f.path, "fr", f.keyID, true).Code)
		require.Equal(t, http.StatusOK, f.save(f.path, "fr", f.keyID, false).Code)
		// A route that is not opened to task owners answers as it always did off the team.
		rec := f.cat(http.MethodPost, "/strings/hidden", `{"sourcePath":"`+f.path+`","externalStringIds":["`+f.keyID+`"],"isHidden":true}`)
		require.Equal(t, http.StatusNotFound, rec.Code, rec.Body.String())
	})

	t.Run("a member still cannot edit", func(t *testing.T) {
		f := newTaskFixture(t, "member")
		f.mustTask(t, taskSeed{})
		require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
		require.Equal(t, http.StatusForbidden, f.save(f.path, "fr", f.keyID, false).Code)
	})

	t.Run("on the team nothing changes", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		f.scope.MustTeam(t, "default", "Default", "member")
		f.mustTask(t, taskSeed{})
		require.Equal(t, http.StatusOK, f.queue(f.otherPath, "de", "").Code)
		require.Equal(t, http.StatusOK, f.queue("*", "fr", "").Code)
		require.Contains(t, f.queue(f.path, "fr", "").Body.String(), "contentEditorQueue")
	})
}

// mustGrant shares the fixture's project with its person through a project access grant.
func (f taskFixture) mustGrant(t *testing.T, role string, locales []string) {
	t.Helper()
	if locales == nil {
		locales = []string{}
	}
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into project_access_grants (organization_id, project_id, user_id, role, locales)
        values ($1, $2, $3, $4::project_grant_role, $5)`,
		f.scope.OrganizationID, f.scope.ProjectID, f.scope.UserID, role, locales)
	require.NoError(t, err)
}

// A grant adds access: it never takes away the task a person already owns in the project.
func TestTaskOwnerKeepsTheTaskWhenGrantedProjectAccess(t *testing.T) {
	t.Run("a grant on another language", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		f.mustTask(t, taskSeed{step: "edit", locales: `["de"]`})
		f.mustGrant(t, "translator", []string{"fr"})

		require.Equal(t, http.StatusOK, f.queue(f.path, "de", "").Code)
		rec := f.save(f.path, "de", f.keyID, false)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		// The grant still opens its own language on every file.
		require.Equal(t, http.StatusOK, f.queue(f.otherPath, "fr", "").Code)
		// Neither opens a language outside both.
		require.Equal(t, http.StatusForbidden, f.queue(f.otherPath, "de", "").Code)
		require.Equal(t, http.StatusForbidden, f.queue(f.path, "ja", "").Code)
	})

	t.Run("a viewer grant", func(t *testing.T) {
		f := newTaskFixture(t, "translator")
		f.mustTask(t, taskSeed{step: "edit", locales: `["de"]`})
		f.mustGrant(t, "viewer", nil)

		rec := f.save(f.path, "de", f.keyID, false)
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		// Outside the task the viewer grant reads but does not edit.
		require.Equal(t, http.StatusOK, f.queue(f.otherPath, "fr", "").Code)
		require.Equal(t, http.StatusForbidden, f.save(f.otherPath, "fr", f.otherKey, false).Code)
	})
}

func TestJobAssignableOwners(t *testing.T) {
	emails := func(rec *httptest.ResponseRecorder) []string {
		var body struct {
			Members []struct {
				Email string `json:"email"`
			} `json:"members"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &body)
		out := []string{}
		for _, member := range body.Members {
			out = append(out, member.Email)
		}
		return out
	}
	f := newTaskFixture(t, "admin")
	vendor := f.mustOtherMember(t)
	offTeam := f.mustOtherMember(t)
	mustVendorTeam(t, f.scope, vendor)
	fileTask := f.mustTask(t, taskSeed{})
	otherJob := mustProjectJob(t, f.scope, projectJobSeed{})

	// A reader cannot save or mark done, so a task is not offered to one outside the team.
	reader := f.mustOtherMember(t)
	_, err := f.scope.Pool.Exec(t.Context(), `update organization_memberships set role='member' where user_id=$1`, reader)
	require.NoError(t, err)

	all := emails(projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+fileTask+"/assignable-owners")))
	require.Contains(t, all, vendor+"@example.test")
	require.Contains(t, all, offTeam+"@example.test")
	require.NotContains(t, all, reader+"@example.test")

	// A finished task is an ordinary job again: only people who can open the project.
	finished := f.mustTask(t, taskSeed{status: "succeeded"})
	done := emails(projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+finished+"/assignable-owners")))
	require.NotContains(t, done, vendor+"@example.test")
	require.NotContains(t, done, offTeam+"@example.test")

	rest := emails(projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+otherJob+"/assignable-owners")))
	require.NotContains(t, rest, vendor+"@example.test")
	require.NotContains(t, rest, offTeam+"@example.test")
	require.Len(t, rest, 1, "only the admin can open the project")

	// A vendor left in the project's team is still not offered for any other job.
	teamID := f.scope.MustTeam(t, "default", "Default", "")
	_, err = f.scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member'), ($1, $3, 'member')`, teamID, vendor, offTeam)
	require.NoError(t, err)
	rest = emails(projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+otherJob+"/assignable-owners")))
	require.NotContains(t, rest, vendor+"@example.test")
	require.Contains(t, rest, offTeam+"@example.test")

	// A task on a file can also be given to a vendor team; no other job can.
	teams := func(jobID string) []string {
		var body struct {
			Teams []struct {
				ID string `json:"id"`
			} `json:"teams"`
		}
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/"+jobID+"/assignable-owners"))
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		ids := []string{}
		for _, team := range body.Teams {
			ids = append(ids, team.ID)
		}
		return ids
	}
	var vendorTeamID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select tm.team_id from team_memberships tm join teams t on t.id = tm.team_id where tm.user_id=$1 and t.is_vendor`, vendor).Scan(&vendorTeamID))
	// Only a team with a manager who works on jobs: no one would see a task given to any other.
	require.Empty(t, teams(fileTask), "a vendor team with no manager")
	_, err = f.scope.Pool.Exec(t.Context(), `update team_memberships set role='manager' where team_id=$1 and user_id=$2`, vendorTeamID, vendor)
	require.NoError(t, err)
	require.Equal(t, []string{vendorTeamID}, teams(fileTask))
	_, err = f.scope.Pool.Exec(t.Context(), `update organization_memberships set role='member' where user_id=$1`, vendor)
	require.NoError(t, err)
	require.Empty(t, teams(fileTask), "a manager whose role only reads")
	_, err = f.scope.Pool.Exec(t.Context(), `update organization_memberships set role='translator' where user_id=$1`, vendor)
	require.NoError(t, err)
	require.Empty(t, teams(otherJob))
	require.Empty(t, teams(finished))
}

// The Go service is closed to vendors by default: a route accepts one only when its handler asks
// for it. This reads the source so that opening another route, or naming the role in another
// role check, has to be done on purpose, here.
func TestVendorIsAcceptedOnlyWhereListed(t *testing.T) {
	files, err := filepath.Glob("*.go")
	require.NoError(t, err)
	// The editor's rules and Harmonia live in shared packages, and are held to the same list.
	for _, shared := range []string{"../../internal/contenteditor/*.go", "../../internal/harmoniaservice/*.go", "../../internal/queries/*.go"} {
		found, err := filepath.Glob(shared)
		require.NoError(t, err)
		require.NotEmpty(t, found, shared)
		files = append(files, found...)
	}
	callers := map[string]bool{}
	naming := map[string]bool{}
	var opened []string
	openRoute := regexp.MustCompile(`^\s*(?:routeAllowingVendor|taskRoute|taskRouteWithLimits)\("([A-Z]+) "\+([a-zA-Z]+)(?:\+"([^"]*)")?`)
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		raw, err := os.ReadFile(file)
		require.NoError(t, err)
		for line := range strings.SplitSeq(string(raw), "\n") {
			code := line
			if i := strings.Index(code, "//"); i >= 0 {
				code = code[:i]
			}
			if strings.Contains(strings.ToLower(code), "resolveorganizationactorallowingvendor") {
				callers[file] = true
			}
			// Vendor-team membership, by the shared check or the column.
			if strings.Contains(code, "VendorTeamMemberSQL") || strings.Contains(code, "is_vendor") {
				naming[file] = true
			}
			if match := openRoute.FindStringSubmatch(code); match != nil {
				opened = append(opened, match[1]+" "+match[2]+match[3])
			}
		}
	}
	keys := func(set map[string]bool) []string {
		out := make([]string, 0, len(set))
		for key := range set {
			out = append(out, key)
		}
		sort.Strings(out)
		return out
	}

	// harmoniaservice/access.go holds a sync subscription to the editor's rules: a vendor reads only
	// their open tasks' files and languages.
	require.Equal(t, []string{
		"../../internal/contenteditor/organization-actor.go", "../../internal/harmoniaservice/access.go",
		"content-editor-shared.go", "editor-cat.go", "member.go", "notifications.go", "organization-actor.go", "project.go",
	}, keys(callers),
		"only these resolve an actor that may be a vendor; each must then limit a vendor to their own tasks")
	require.Equal(t, []string{
		"../../internal/contenteditor/issue-org-notify.go", "../../internal/contenteditor/organization-actor.go",
		"../../internal/contenteditor/project-access.go",
		// Presence: a vendor sees only the people in their own vendor team.
		"../../internal/harmoniaservice/access.go",
		// Task lists: a vendor's own list follows only their tasks and those of a vendor team they
		// manage. The rule is taskaudience.ManagedTeamEntrySQL, for many people in one query.
		"../../internal/harmoniaservice/lists.go",
		// An admin in a vendor team is not asked for a bigger plan.
		"billing-plan-requests.go",
		// A lost Notion page's notice leaves out localization managers who are vendors.
		"guideline-document-sources.go",
		"issue-sheet-issues.go",
		"member-handlers.go", "project-access-members.go", "project-grants.go",
		"project-job-create.go", "project-jobs.go",
		// A declined task's notice leaves out localization managers who are vendors.
		"project-org-job-answers.go",
		"project-org-job-bulk.go",
		// Nobody can give a quality check to a vendor.
		"project-quality-sample.go",
		"team-handlers.go", "vendor-access.go",
		"vendor-team-members.go",
	}, keys(naming), "vendor teams are read only where a vendor is refused or held to a task, and by the team rules")
	// The two helpers above are the only ways a route is opened: nothing else may ask a wrapper
	// to accept a vendor.
	var accepting []string
	acceptsVendor := regexp.MustCompile(`handleFor\([^)]*\)|\.handle\([^,()]+, [a-zA-Z]+\)`)
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		raw, err := os.ReadFile(file)
		require.NoError(t, err)
		for line := range strings.SplitSeq(string(raw), "\n") {
			if strings.HasPrefix(strings.TrimSpace(line), "func ") || strings.HasPrefix(strings.TrimSpace(line), "//") {
				continue
			}
			for _, call := range acceptsVendor.FindAllString(line, -1) {
				accepting = append(accepting, file+": "+call)
			}
		}
	}
	sort.Strings(accepting)
	require.Equal(t, []string{
		"editor-cat.go: .handle(fn, editorScopeClosed)",
		// Lets a member in through their task; editorScopeRule.allowsVendor refuses a vendor.
		"editor-cat.go: .handle(fn, editorScopeProject)",
		"editor-cat.go: .handle(fn, rule)",
		"member.go: handleFor(fn, false)",
		"member.go: handleFor(fn, true)",
		"project.go: handleFor(fn, true)",
	}, accepting, "a wrapper is asked to accept a vendor only inside routeAllowingVendor and taskRoute")

	sort.Strings(opened)
	require.Equal(t, []string{
		// Take back a comment the person wrote on a string of the task.
		"DELETE cat/comments/{commentId}",
		// Leave a comment thread of the task, so that its replies are no longer news.
		"DELETE cat/comments/{commentId}/follow",
		// Take back a comment the person wrote on a job.
		"DELETE orgRoutePrefix/jobs/{jobId}/job-comments/{commentId}",
		// A vendor team's manager removing someone they brought in (vendor-team-members.go).
		"DELETE vendorTeamMembers/{workosUserId}",
		// The editor, held to the file and languages of an open task the person owns.
		"GET cat",
		// How large that file is to keep on the person's computer.
		"GET cat/offline-size",
		"GET cat/queue",
		// Where the next untranslated string of that queue is.
		"GET cat/queue/next-untranslated",
		"GET cat/segments/{externalStringId}/comments",
		// Which of those comment threads the person follows.
		"GET cat/segments/{externalStringId}/comments/following",
		// The person's own questions about a string of the task, and the answers.
		"GET cat/segments/{externalStringId}/how-translated",
		"GET cat/segments/{externalStringId}/questions",
		"GET cat/segments/{externalStringId}/revisions",
		"GET cat/segments/{externalStringId}/target",
		// The translations of identical strings, only within the task's file.
		"GET cat/segments/{externalStringId}/variants",
		// Leaving the workspace: the caller's own membership.
		"GET m/leave",
		// The job list and a task's page, for the person's own open and waiting tasks.
		"GET orgRoutePrefix/jobs",
		"GET orgRoutePrefix/jobs/{jobId}",
		// Who a vendor team's manager can hand a task of the team to.
		"GET orgRoutePrefix/jobs/{jobId}/assignable-owners",
		// The comments of a job, which everyone who may open its page reads and writes.
		"GET orgRoutePrefix/jobs/{jobId}/job-comments",
		// The errors a quality check marked in the person's own task, once it is open again.
		"GET orgRoutePrefix/jobs/{jobId}/quality-sample",
		"GET orgRoutePrefix/jobs/{jobId}/quality-samples",
		"GET orgRoutePrefix/jobs/{jobId}/reference-files",
		"GET orgRoutePrefix/jobs/{jobId}/reference-files/{fileId}/download-url",
		// A vendor team's manager listing their own team's people.
		"GET vendorTeamMembers",
		// Change a comment the person wrote on a string of the task.
		"PATCH cat/comments/{commentId}",
		"PATCH orgRoutePrefix/jobs/{jobId}/job-comments/{commentId}",
		"POST cat/comments",
		"POST cat/comments/images",
		// Speak a translation of the task and get it back as text. Nothing is written.
		"POST cat/dictation",
		"POST cat/how-translated",
		// Undo of the person's own operation, when every string it wrote is in the task.
		"POST cat/operations/{operationId}/undo",
		// The strings before and after strings of the task's file.
		"POST cat/queue/nearby",
		"POST cat/replace",
		"POST cat/replace/preview",
		// Ask a question about a string of the task.
		"POST cat/segments/{externalStringId}/questions",
		"POST cat/segments/{externalStringId}/revisions/{revisionId}/restore",
		// A reviewer returning a string of the task to who translated it.
		"POST cat/segments/{externalStringId}/send-back",
		"POST cat/targets",
		"POST cat/translations",
		"POST cat/visual-context",
		"POST cat/visual-context/strings",
		"POST m/leave",
		// Claim a task given to a group the vendor is in, or give back one they claimed
		// (project-org-job-tasks.go).
		"POST orgRoutePrefix/jobs/{jobId}/accept",
		"POST orgRoutePrefix/jobs/{jobId}/claim",
		"POST orgRoutePrefix/jobs/{jobId}/decline",
		// A vendor team's manager handing a task of the team to a person in it.
		"POST orgRoutePrefix/jobs/{jobId}/hand-out",
		"POST orgRoutePrefix/jobs/{jobId}/job-comments",
		// Finish an open task job the vendor owns (web mark-done parity).
		"POST orgRoutePrefix/jobs/{jobId}/mark-done",
		"POST orgRoutePrefix/jobs/{jobId}/release",
		// A vendor team's manager inviting a translator or reviewer into their team.
		"POST vendorTeamMembers",
		// Follow a comment thread of the task without writing in it.
		"PUT cat/comments/{commentId}/follow",
	}, opened, "the routes a vendor may call")
}

// A task is on one file on one branch: the upload it was made for. Creating a branch copies the
// file's upload record with the same stored file, which must not open that branch.
func TestTaskScopeIsOneBranchOfTheFile(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.mustTask(t, taskSeed{})
	// The same path on a branch, sharing the stored file, as creating a branch leaves it.
	var branchFileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        insert into repository_source_files (organization_id, project_id, source_path, branch_name)
        values ($1, $2, $3, 'release') returning id`,
		f.scope.OrganizationID, f.scope.ProjectID, f.path).Scan(&branchFileID))
	f.mustVersion(t, branchFileID, f.path, f.storedFileID)
	branchKey := mustEditorCatKey(t, f.scope, branchFileID, "greeting", "Hello on release")
	_, err := f.scope.Pool.Exec(t.Context(), `update project_translation_keys set branch_name='release' where id=$1`, branchKey)
	require.NoError(t, err)
	mustEditorCatTranslation(t, f.scope, branchKey, "fr", "Bonjour release", "draft")

	require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
	require.Equal(t, http.StatusForbidden, f.queue(f.path, "fr", "&branch=release").Code)
	save := `{"sourcePath":"` + f.path + `","targetLocale":"fr","externalStringId":"` + branchKey + `","text":"Changed"}`
	require.Equal(t, http.StatusForbidden, f.cat(http.MethodPost, "/translations?branch=release", save).Code)

	// Naming the other branch's string while on the task's branch returns nothing of it.
	targets := f.cat(http.MethodPost, "/targets", `{"segments":[{"externalStringId":"`+branchKey+`","sourcePath":"`+f.path+`"}],"targetLocales":["fr"]}`)
	require.Equal(t, http.StatusNotFound, targets.Code, targets.Body.String())
	require.NotContains(t, targets.Body.String(), "Bonjour release")

	// Nor is it saved by its id from the task's branch: a save finds a string by its file's path,
	// which both branches share.
	fromTaskBranch := f.cat(http.MethodPost, "/translations", save)
	require.Equal(t, http.StatusBadRequest, fromTaskBranch.Code, fromTaskBranch.Body.String())
	require.Contains(t, fromTaskBranch.Body.String(), "translation_key_not_found")
	var branchText string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
		`select text from project_translations where translation_key_id=$1 and target_locale='fr'`,
		branchKey).Scan(&branchText))
	require.Equal(t, "Bonjour release", branchText)

	// A task made on the branch opens that branch and not the default one.
	onBranch := newTaskFixture(t, vendorRole)
	var releaseFile string
	require.NoError(t, onBranch.scope.Pool.QueryRow(t.Context(), `
        insert into repository_source_files (organization_id, project_id, source_path, branch_name)
        values ($1, $2, $3, 'release') returning id`,
		onBranch.scope.OrganizationID, onBranch.scope.ProjectID, onBranch.path).Scan(&releaseFile))
	releaseStored := "file_" + uuid.NewString()
	onBranch.mustStoredFile(t, releaseStored, onBranch.path)
	onBranch.versions[releaseStored] = onBranch.mustVersion(t, releaseFile, onBranch.path, releaseStored)
	task := onBranch.mustTask(t, taskSeed{storedFileID: releaseStored})
	require.Equal(t, http.StatusOK, onBranch.queue(onBranch.path, "fr", "&branch=release").Code)
	require.Equal(t, http.StatusForbidden, onBranch.queue(onBranch.path, "fr", "").Code)

	// The task's page names the file and branch for the editor.
	rec := projectRequest(onBranch.jobs, onBranch.scope, onBranch.scope.OrgPath("/jobs/"+task))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, rec.Body.String(), `"taskFile":{"sourcePath":"`+onBranch.path+`","branch":"release"}`)
}

// A task saved without the upload it was made for finds its file through its stored file, on the
// task's own branch.
func TestTaskSavedWithoutItsUploadOpensItsFile(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	delete(f.versions, f.storedFileID)
	task := f.mustTask(t, taskSeed{})
	require.Equal(t, http.StatusOK, f.jobDetailCode(task))
	require.Equal(t, http.StatusOK, f.queue(f.path, "fr", "").Code)
	file, err := loadJobTaskFile(t.Context(), f.scope.Pool, f.scope.OrganizationID, task)
	require.NoError(t, err)
	require.Equal(t, &jobTaskFile{SourcePath: f.path, Branch: "main"}, file)

	// Its stored file uploaded on a branch only opens that branch when the task names it.
	onBranch := newTaskFixture(t, vendorRole)
	var releaseFile string
	require.NoError(t, onBranch.scope.Pool.QueryRow(t.Context(), `
        insert into repository_source_files (organization_id, project_id, source_path, branch_name)
        values ($1, $2, $3, 'release') returning id`,
		onBranch.scope.OrganizationID, onBranch.scope.ProjectID, onBranch.path).Scan(&releaseFile))
	onBranch.mustVersion(t, releaseFile, onBranch.path, onBranch.storedFileID)
	delete(onBranch.versions, onBranch.storedFileID)
	branchTask := onBranch.mustTask(t, taskSeed{})
	_, err = onBranch.scope.Pool.Exec(t.Context(),
		`update jobs set input_payload = input_payload || '{"branch":"release"}'::jsonb where id=$1`, branchTask)
	require.NoError(t, err)
	file, err = loadJobTaskFile(t.Context(), onBranch.scope.Pool, onBranch.scope.OrganizationID, branchTask)
	require.NoError(t, err)
	require.Equal(t, &jobTaskFile{SourcePath: onBranch.path, Branch: "release"}, file)
	require.Equal(t, http.StatusOK, onBranch.queue(onBranch.path, "fr", "&branch=release").Code)
	require.Equal(t, http.StatusForbidden, onBranch.queue(onBranch.path, "fr", "").Code)
}

func TestTaskWithNoUploadRecordOpensNoFile(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	stored := "file_" + uuid.NewString()
	f.mustStoredFile(t, stored, f.path)
	task := f.mustTask(t, taskSeed{storedFileID: stored})
	require.Equal(t, http.StatusOK, f.jobDetailCode(task))
	require.Equal(t, http.StatusNotFound, f.queue(f.path, "fr", "").Code)
}

// A task opens its file's latest upload, as Crowdin and Phrase do, after the file is uploaded
// again with changed text.
func TestTaskOpensItsFileAfterItChanges(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	task := f.mustTask(t, taskSeed{})
	var fileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
		`select repository_source_file_id from repository_source_file_versions where id=$1`,
		f.versions[f.storedFileID]).Scan(&fileID))
	next := "file_" + uuid.NewString()
	f.mustStoredFile(t, next, f.path)
	f.mustVersion(t, fileID, f.path, next)
	_, err := f.scope.Pool.Exec(t.Context(),
		`update project_translation_keys set source_text='Hello there', normalized_source_text='hello there' where id=$1`, f.keyID)
	require.NoError(t, err)

	file, err := loadJobTaskFile(t.Context(), f.scope.Pool, f.scope.OrganizationID, task)
	require.NoError(t, err)
	require.Equal(t, &jobTaskFile{SourcePath: f.path, Branch: "main"}, file)
	queue := f.queue(f.path, "fr", "")
	require.Equal(t, http.StatusOK, queue.Code, queue.Body.String())
	require.Contains(t, queue.Body.String(), "Hello there")
}

func TestVendorSeesOnlyWhatTheTaskPageShows(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	other := f.mustOtherMember(t)
	task := f.mustTask(t, taskSeed{step: "edit"})
	_, err := f.scope.Pool.Exec(t.Context(), `
        update jobs set created_by_user_id = $2, workflow_run_id = 'run_secret', last_error = 'secret error',
            context_snapshot = '{"note":"secret context"}'::jsonb,
            input_payload = input_payload || '{"internal":"secret payload","metadata":{"title":"Post-edit: app.json","workflowTaskStep":"edit","ticket":"SECRET-1"}}'::jsonb
        where id = $1`, task, other)
	require.NoError(t, err)

	for _, path := range []string{"/jobs/" + task, "/jobs?relationship=assigned"} {
		body := projectRequest(f.jobs, f.scope, f.scope.OrgPath(path)).Body.String()
		for _, hidden := range []string{other, "run_secret", "secret error", "secret context", "secret payload", "SECRET-1"} {
			require.NotContains(t, body, hidden, path)
		}
		for _, shown := range []string{"Post-edit: app.json", `"workflowTaskStep":"edit"`, f.storedFileID, `"targetLocales":["fr"]`} {
			require.Contains(t, body, shown, path)
		}
	}

	// Someone on the team reads the job as before.
	manager := newTaskFixture(t, "admin")
	job := manager.mustTask(t, taskSeed{})
	_, err = manager.scope.Pool.Exec(t.Context(), `update jobs set workflow_run_id = 'run_visible' where id = $1`, job)
	require.NoError(t, err)
	require.Contains(t, projectRequest(manager.jobs, manager.scope, manager.scope.OrgPath("/jobs/"+job)).Body.String(), "run_visible")
}

func TestTaskScopedQueueCarriesNoTeamsButTheQaRules(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.mustTask(t, taskSeed{})
	teamID := f.scope.MustTeam(t, "default", "Default team name", "")
	_, err := f.scope.Pool.Exec(t.Context(), `update projects set team_id = $2, qa_check_policy = '{"not_localized":{"enabled":true,"severity":"error"},"guideline":{"enabled":true,"severity":"error"}}'::jsonb where id = $1`, f.scope.ProjectID, teamID)
	require.NoError(t, err)
	f.scope.MustAttachGlossaryToProject(t, f.scope.ProjectID, f.scope.MustTeamGlossary(t, uuid.NewString(), "Team glossary name", "en", teamID), 0)

	body := f.queue(f.path, "fr", "").Body.String()
	require.NotContains(t, body, "Default team name")
	require.NotContains(t, body, "Team glossary name")
	for _, teamField := range []string{"teamGlossaries", "contributorTeams", "projectTeamId", "projectTeamSlug", "teamName", "canContributeTeamGlossary"} {
		require.NotContains(t, body, teamField)
	}
	require.Contains(t, body, `"not_localized":{"enabled":true,"severity":"error"}`)
	// Guideline checks read the project's guidelines, which stay closed.
	require.Contains(t, body, `"guideline":{"enabled":false,"severity":"error"}`)

	// The same project for an admin still carries its team and glossaries, and no QA rules here.
	leaveVendorTeams(t, f.scope)
	f.scope.SetRole(t, "admin")
	admin := &editorCatAPI{Pool: f.scope.Pool, membership: f.scope.Membership("admin")}
	adminBody := editorCatRequestScope(admin, f.scope, http.MethodGet, editorCatPathFor(f.scope, "/files/detail/cat/queue?sourcePath="+url.QueryEscape(f.path)+"&targetLocale=fr"), "").Body.String()
	for _, teamField := range []string{"Default team name", "projectTeamId", "projectTeamSlug", "canContributeTeamGlossary"} {
		require.Contains(t, adminBody, teamField)
	}
	require.NotContains(t, adminBody, "qaChecks")
}

func TestTaskScopedCommentsNameAuthorsWithoutEmail(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.mustTask(t, taskSeed{})
	other := f.mustOtherMember(t)
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into project_translation_comments (organization_id, project_id, translation_key_id, target_locale, type, text, author_user_id)
        values ($1, $2, $3, 'fr', 'comment', 'From someone with no name set', $4)`,
		f.scope.OrganizationID, f.scope.ProjectID, f.keyID, other)
	require.NoError(t, err)
	path := "/segments/" + f.keyID + "/comments?sourcePath=" + url.QueryEscape(f.path) + "&targetLocale=fr"

	body := f.cat(http.MethodGet, path, "").Body.String()
	require.Contains(t, body, "From someone with no name set")
	require.NotContains(t, body, other+"@example.test")

	f.scope.MustTeam(t, "default", "Default", "")
	leaveVendorTeams(t, f.scope)
	f.scope.SetRole(t, "admin")
	admin := &editorCatAPI{Pool: f.scope.Pool, membership: f.scope.Membership("admin")}
	adminBody := editorCatRequestScope(admin, f.scope, http.MethodGet, editorCatPathFor(f.scope, "/files/detail/cat"+path), "").Body.String()
	require.Contains(t, adminBody, other+"@example.test")
}

func TestVendorIsToldWhenTheTaskIsNoLongerTheirs(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	task := f.mustTask(t, taskSeed{})
	_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status='succeeded' where id=$1`, task)
	require.NoError(t, err)
	rec := f.save(f.path, "fr", f.keyID, false)
	require.Equal(t, http.StatusNotFound, rec.Code)
	require.Contains(t, rec.Body.String(), "task_not_open")

	// Someone else off the team still gets the answer they always got.
	other := newTaskFixture(t, "translator")
	require.Contains(t, other.queue(other.path, "fr", "").Body.String(), "project_not_found")
}

// A vendor is in their vendor team only, and a vendor team has no projects, so no check that
// asks "is this person on the project's team" can take them for someone who may open it.
func TestVendorTeamRules(t *testing.T) {
	teamsOf := func(t *testing.T, scope *testenv.Scope, userID string) []string {
		t.Helper()
		rows, err := scope.Pool.Query(t.Context(), `select team_id::text from team_memberships where user_id=$1 order by team_id`, userID)
		require.NoError(t, err)
		defer rows.Close()
		var ids []string
		for rows.Next() {
			var id string
			require.NoError(t, rows.Scan(&id))
			ids = append(ids, id)
		}
		require.NoError(t, rows.Err())
		return ids
	}

	t.Run("joining a vendor team leaves the other teams", func(t *testing.T) {
		api, scope := teamTestAPI(t, "admin")
		other := scope.MustTeam(t, "platform", "Platform", "")
		vendorTeam := mustVendorTeam(t, scope)
		workosUserID := "member_" + uuid.NewString()
		personID := mustOrgTeammate(t, scope, workosUserID, uniqueTestEmail("person"), "translator")
		stays := mustOrgTeammate(t, scope, "member_"+uuid.NewString(), uniqueTestEmail("stays"), "translator")
		_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member'), ($1, $3, 'member')`, other, personID, stays)
		require.NoError(t, err)

		rec := teamRequest(api, scope, http.MethodPost, scope.OrgPath("/teams/"+vendorTeam+"/members"), `{"workosUserId":"`+workosUserID+`"}`)
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		require.Equal(t, []string{vendorTeam}, teamsOf(t, scope, personID))
		require.Equal(t, []string{other}, teamsOf(t, scope, stays))
	})

	t.Run("a vendor cannot join another team", func(t *testing.T) {
		api, scope := teamTestAPI(t, "admin")
		other := scope.MustTeam(t, "platform", "Platform", "")
		workosUserID := "vendor_" + uuid.NewString()
		vendorID := mustOrgTeammate(t, scope, workosUserID, uniqueTestEmail("vendor"), "reviewer")
		vendorTeam := mustVendorTeam(t, scope, vendorID)

		for _, team := range []string{other, mustVendorTeam(t, scope)} {
			rec := teamRequest(api, scope, http.MethodPost, scope.OrgPath("/teams/"+team+"/members"), `{"workosUserId":"`+workosUserID+`"}`)
			require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
			require.Contains(t, rec.Body.String(), "vendor_in_other_team")
		}
		require.Equal(t, []string{vendorTeam}, teamsOf(t, scope, vendorID))
	})

	t.Run("an invite into a vendor team leaves the other teams", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		defaultTeam := scope.MustTeam(t, "default", "Default", "")
		vendorTeam := mustVendorTeam(t, scope)
		invited := mustOrgTeammate(t, scope, "invited_"+uuid.NewString(), uniqueTestEmail("invited"), "translator")
		_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member')`, defaultTeam, invited)
		require.NoError(t, err)

		created, err := (&memberAPI{pool: scope.Pool}).ensureTeamAccessForInvitedMember(t.Context(), scope.Pool, scope.OrganizationID, invited, "translator", vendorTeam)
		require.NoError(t, err)
		require.NotNil(t, created)
		require.Equal(t, []string{vendorTeam}, teamsOf(t, scope, invited))
	})

	t.Run("the workspace keeps an admin outside vendor teams", func(t *testing.T) {
		api, scope := teamTestAPI(t, "admin")
		vendorTeam := mustVendorTeam(t, scope)
		join := func(workosUserID string) *httptest.ResponseRecorder {
			return teamRequest(api, scope, http.MethodPost, scope.OrgPath("/teams/"+vendorTeam+"/members"), `{"workosUserId":"`+workosUserID+`"}`)
		}

		rec := join(scope.WorkOSUserID)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "last_admin_protected")
		require.Empty(t, teamsOf(t, scope, scope.UserID))

		// With another admin outside vendor teams, an admin may join one, and then no longer
		// counts towards the rule.
		otherAdmin := mustOrgTeammate(t, scope, "admin_"+uuid.NewString(), uniqueTestEmail("admin"), "admin")
		require.Equal(t, http.StatusCreated, join(scope.WorkOSUserID).Code)
		others, err := countOtherAcceptedAdmins(t.Context(), scope.Pool, scope.OrganizationID, otherAdmin, true)
		require.NoError(t, err)
		require.Zero(t, others, "an admin in a vendor team cannot run the workspace")
	})

	t.Run("only someone who may manage the person can put them in a vendor team", func(t *testing.T) {
		api, scope := teamTestAPI(t, "localization_manager")
		vendorTeam := mustVendorTeam(t, scope)
		workosUserID := "admin_" + uuid.NewString()
		adminID := mustOrgTeammate(t, scope, workosUserID, uniqueTestEmail("admin"), "admin")
		mustOrgTeammate(t, scope, "admin_"+uuid.NewString(), uniqueTestEmail("other-admin"), "admin")

		rec := teamRequest(api, scope, http.MethodPost, scope.OrgPath("/teams/"+vendorTeam+"/members"), `{"workosUserId":"`+workosUserID+`"}`)
		require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
		require.Contains(t, rec.Body.String(), "cannot manage their role")
		require.Empty(t, teamsOf(t, scope, adminID))
	})

	t.Run("a vendor team cannot take the default team's slug by editing", func(t *testing.T) {
		api, scope := teamTestAPI(t, "admin")
		vendorTeam := mustVendorTeam(t, scope)
		rec := teamRequest(api, scope, http.MethodPatch, scope.OrgPath("/teams/"+vendorTeam), `{"slug":"default"}`)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	})

	t.Run("an invite with no team does not put a vendor in the default team", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		scope.MustTeam(t, "default", "Default", "")
		invited := mustOrgTeammate(t, scope, "invited_"+uuid.NewString(), uniqueTestEmail("invited"), "translator")
		vendorTeam := mustVendorTeam(t, scope, invited)

		_, err := (&memberAPI{pool: scope.Pool}).ensureTeamAccessForInvitedMember(t.Context(), scope.Pool, scope.OrganizationID, invited, "translator", "")
		requireMemberFailure(t, err, http.StatusConflict, "vendor_in_other_team")
		require.Equal(t, []string{vendorTeam}, teamsOf(t, scope, invited))
	})

	t.Run("a new vendor team has no members and is never a default", func(t *testing.T) {
		api, scope := teamTestAPI(t, "admin")
		rec := teamRequest(api, scope, http.MethodPost, scope.OrgPath("/teams"), `{"name":"Acme Agency","isVendor":true}`)
		require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
		var body struct {
			Team teamRecord `json:"team"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.True(t, body.Team.IsVendor)
		require.Empty(t, teamsOf(t, scope, scope.UserID), "the maker does not join it")

		rec = teamRequest(api, scope, http.MethodPost, scope.OrgPath("/teams"), `{"name":"Default","slug":"default","isVendor":true}`)
		require.Equal(t, http.StatusConflict, rec.Code, rec.Body.String())
	})

	t.Run("a vendor team has no projects", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin"})
		vendorTeam := mustVendorTeam(t, scope)
		actor := nativeproject.Actor{OrganizationID: scope.OrganizationID, UserID: scope.UserID, CanReadAllTeams: true}

		_, err := nativeproject.ResolveTeam(t.Context(), scope.Pool, actor, &vendorTeam)
		require.ErrorIs(t, err, nativeproject.ErrTeamNotFound)
		chosen, err := nativeproject.ResolveTeam(t.Context(), scope.Pool, actor, nil)
		require.NoError(t, err)
		require.NotEqual(t, vendorTeam, chosen)
	})

	t.Run("issue checks refuse a vendor even if a team membership slips through", func(t *testing.T) {
		scope := testenv.Seed(t, testenv.Options{Role: "admin", WithProject: true})
		teamID := scope.MustTeam(t, "default", "Default", "")
		vendorID := mustOrgTeammate(t, scope, "vendor_"+uuid.NewString(), uniqueTestEmail("vendor"), "reviewer")
		mustVendorTeam(t, scope, vendorID)
		translatorID := mustOrgTeammate(t, scope, "translator_"+uuid.NewString(), uniqueTestEmail("translator"), "translator")
		_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id, role) values ($1, $2, 'member'), ($1, $3, 'member')`, teamID, vendorID, translatorID)
		require.NoError(t, err)
		api := &issueSheetAPI{pool: scope.Pool}

		require.Error(t, queries.RequireAssignable(t.Context(), api.pool, scope.OrganizationID, scope.ProjectID, vendorID))
		require.NoError(t, queries.RequireAssignable(t.Context(), api.pool, scope.OrganizationID, scope.ProjectID, translatorID))

		tx, err := scope.Pool.Begin(t.Context())
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(context.Background()) }()
		require.Error(t, queries.RequireAssignable(t.Context(), tx, scope.OrganizationID, scope.ProjectID, vendorID))
		require.NoError(t, queries.RequireAssignable(t.Context(), tx, scope.OrganizationID, scope.ProjectID, translatorID))

		notified, err := userHasIssueProjectAccess(t.Context(), scope.Pool, scope.OrganizationID, scope.ProjectID, vendorID)
		require.NoError(t, err)
		require.False(t, notified, "a vendor gets no issue notifications")
		notified, err = userHasIssueProjectAccess(t.Context(), scope.Pool, scope.OrganizationID, scope.ProjectID, translatorID)
		require.NoError(t, err)
		require.True(t, notified)
	})
}

// Services that confirm the person themselves go through the shared check, which refuses a vendor
// whatever their role.
func TestVendorRefusedByEveryActorCheck(t *testing.T) {
	scope := testenv.Seed(t, testenv.Options{Role: "admin"})
	mustVendorTeam(t, scope, scope.UserID)
	claims := AuthClaims{UserID: scope.WorkOSUserID}
	lookup := scope.Membership("admin")

	_, err := (&issueSheetAPI{pool: scope.Pool, membership: lookup}).actor(t.Context(), claims, scope.Slug)
	require.Error(t, err, "issue sheets")
	_, err = (&qaReportAPI{pool: scope.Pool, membership: lookup}).actor(t.Context(), claims, scope.Slug)
	require.Error(t, err, "QA reports")
	_, err = (&activityLogAPI{pool: scope.Pool, membership: lookup}).actor(t.Context(), claims, scope.Slug)
	require.Error(t, err, "activity log")

	leaveVendorTeams(t, scope)
	actor, err := (&activityLogAPI{pool: scope.Pool, membership: lookup}).actor(t.Context(), claims, scope.Slug)
	require.NoError(t, err)
	require.Equal(t, "admin", actor.role)
}

func TestRedactJobForVendorHidesWhatGeneratedTheJob(t *testing.T) {
	job := jobWithProjectRecord{
		InputPayload:    json.RawMessage(`{"metadata": {"modelProvider": "lara", "title": "Release"}}`),
		GenerationModel: json.RawMessage(`{"provider": "lara", "model": "lara", "credentialSource": "gateway"}`),
	}
	redactJobForVendor(&job)
	require.Nil(t, job.GenerationModel)
	require.JSONEq(t, `{"metadata": {"title": "Release"}}`, string(job.InputPayload))
}

// A task a vendor may claim is announced in their Inbox while nobody has it.
func TestVendorInboxShowsTasksTheyMayClaim(t *testing.T) {
	f := newTeamTaskFixture(t)
	elsewhere := f.mustTask(t, taskSeed{})
	f.giveToTeam(t, elsewhere, mustVendorTeam(t, f.scope), nil)
	api := &notificationsAPI{pool: f.scope.Pool, membership: vendorLookup(f.scope, "reviewer")}
	tell := func(jobID, kind string) string {
		var id string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            insert into issue_notifications (organization_id, project_id, job_id, recipient_user_id, type, dedupe_key, payload)
            values ($1, $2, $3, $4, $5, $5 || ':' || $3, '{}'::jsonb) returning id`,
			f.scope.OrganizationID, f.scope.ProjectID, jobID, f.scope.UserID, kind).Scan(&id))
		return id
	}
	available := tell(f.task, "job_available")
	// Other news about a task they do not have stays hidden, and so does another team's task.
	tell(f.task, "job_unclaimed")
	tell(elsewhere, "job_available")
	visible := func() []string {
		rec := notificationsServe(api, f.scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodGet, f.scope.OrgPath("/notifications"), ""))
		require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
		var body struct {
			Notifications []struct {
				ID string `json:"id"`
			} `json:"notifications"`
			Total int `json:"total"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		require.Len(t, body.Notifications, body.Total)
		ids := []string{}
		for _, notification := range body.Notifications {
			ids = append(ids, notification.ID)
		}
		return ids
	}

	require.Equal(t, []string{available}, visible())
	rec := notificationsServe(api, f.scope.WorkOSUserID, issueSheetAuthedRequest(http.MethodPost, f.scope.OrgPath("/notifications/"+available+"/read"), ""))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())

	f.giveToTeam(t, f.task, f.teamID, &f.teammate)
	require.Empty(t, visible(), "someone else has the task")
	f.giveToTeam(t, f.task, f.teamID, &f.scope.UserID)
	require.Len(t, visible(), 2, "every update about a task they own")
}
