package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func (f taskFixture) jobNumbers(t *testing.T, jobIDs ...string) map[string]jobNumbers {
	t.Helper()
	rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs/numbers?"+url.Values{"job": jobIDs}.Encode()))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var body struct{ Numbers []jobNumbers }
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	byJob := map[string]jobNumbers{}
	for _, item := range body.Numbers {
		byJob[item.JobID] = item
	}
	require.Len(t, byJob, len(body.Numbers))
	return byJob
}

func (f taskFixture) jobsByProgress(t *testing.T, progress ...string) []string {
	t.Helper()
	return decodeProjectJobIDs(t, projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs?"+url.Values{"progress": progress}.Encode())))
}

// mustExec changes the data of a test in the way its SQL says.
func (f taskFixture) mustExec(t *testing.T, sql string, args ...any) {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), sql, args...)
	require.NoError(t, err)
}

func TestJobProgress(t *testing.T) {
	f := newTaskFixture(t, "admin")
	fileOf := func(keyID string) (fileID string) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select repository_source_file_id::text from project_translation_keys where id = $1`, keyID).Scan(&fileID))
		return fileID
	}
	add := func(key, sourceText string) string {
		return mustEditorCatKey(t, f.scope, fileOf(f.keyID), key, sourceText)
	}
	cart := add("cart", "Your {count} items")
	f.mustExec(t, `update project_translation_keys set is_hidden = true where id = $1`, add("secret", "Not for translators"))
	add("callout", ":::callout info")
	// English has one and other. Polish also uses few, and French does not.
	f.mustExec(t, `update project_translation_keys set plural_target_only = true, plural_category = 'few' where id = $1`, add("cart_few", "Your items now"))

	// Greeting, cart and, in Polish, cart_few.
	started := f.mustTask(t, taskSeed{locales: `["fr","pl"]`})
	translated := f.mustTask(t, taskSeed{})
	untouched := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
	approved := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile, locales: `["de"]`})
	chosen := f.mustStringsJob(t)
	f.mustExec(t, `delete from translation_job_keys where job_id = $1`, chosen)
	f.mustExec(t, `insert into translation_job_keys (job_id, translation_key_id) values ($1, $2)`, chosen, cart)
	f.mustExec(t, `update jobs set input_payload = '{"targetLocales":["de"]}' where id = $1`, chosen)
	external := f.mustTask(t, taskSeed{})
	mustExternalJobDetails(t, f.scope, external, "synced", "[]")
	text := mustProjectJob(t, f.scope, projectJobSeed{inputPayload: `{"sourceText":"Hi","targetLocales":["fr"]}`, jobType: "string"})
	oddLocales := mustProjectJob(t, f.scope, projectJobSeed{inputPayload: `{"targetLocales":"fr"}`})
	jobs := []string{started, translated, untouched, approved, chosen, external, text, oddLocales}

	mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "approved")
	cartInFrench := mustEditorCatTranslation(t, f.scope, cart, "fr", "Vos articles", "draft")
	mustEditorCatTranslation(t, f.scope, f.otherKey, "fr", "  ", "draft")
	mustEditorCatTranslation(t, f.scope, f.otherKey, "de", "Tschüss", "approved")
	mustEditorCatTranslation(t, f.scope, cart, "de", "Ihre Artikel", "rejected")

	check := func(t *testing.T) {
		t.Helper()
		require.Equal(t, map[string]jobNumbers{
			started:    {JobID: started, Words: 3, Strings: 5, TranslatedStrings: 2, ApprovedStrings: 1},
			translated: {JobID: translated, Words: 3, Strings: 2, TranslatedStrings: 2, ApprovedStrings: 1},
			untouched:  {JobID: untouched, Words: 1, Strings: 1},
			approved:   {JobID: approved, Words: 1, Strings: 1, TranslatedStrings: 1, ApprovedStrings: 1},
			chosen:     {JobID: chosen, Words: 2, Strings: 1},
		}, f.jobNumbers(t, jobs...))
		require.ElementsMatch(t, []string{untouched, chosen}, f.jobsByProgress(t, jobProgressNotStarted))
		require.ElementsMatch(t, []string{started}, f.jobsByProgress(t, jobProgressTranslating))
		require.ElementsMatch(t, []string{translated}, f.jobsByProgress(t, jobProgressToReview))
		require.ElementsMatch(t, []string{approved}, f.jobsByProgress(t, jobProgressDone))
		require.ElementsMatch(t, []string{translated, approved}, f.jobsByProgress(t, jobProgressToReview, jobProgressDone))
		require.ElementsMatch(t, jobs, f.jobsByProgress(t), "no filter")
	}
	t.Run("counted from the strings", check)

	// Reading the project's progress stores the counts.
	rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/projects/"+f.scope.ProjectID+"/locale-progress"))
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.True(t, backgroundWork.Wait(t.Context()))
	var marks int
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
		`select count(*) from translation_progress_marks where project_id = $1`, f.scope.ProjectID).Scan(&marks))
	require.Zero(t, marks)
	t.Run("from the stored counts", check)

	t.Run("a change after the counts were stored", func(t *testing.T) {
		f.mustExec(t, `update project_translations set status = 'approved' where id = $1`, cartInFrench)
		require.ElementsMatch(t, []string{translated, approved}, f.jobsByProgress(t, jobProgressDone))
		add("new", "One two three four")
		require.ElementsMatch(t, []string{started, translated}, f.jobsByProgress(t, jobProgressTranslating))
		require.Equal(t, jobNumbers{JobID: translated, Words: 7, Strings: 3, TranslatedStrings: 2, ApprovedStrings: 2},
			f.jobNumbers(t, translated)[translated])
	})

	t.Run("the list of one project", func(t *testing.T) {
		rec := projectRequest(f.jobs, f.scope, f.scope.OrgPath("/projects/"+f.scope.ProjectID+"/jobs?limit=1&progress="+jobProgressDone))
		require.Equal(t, []string{approved}, decodeProjectJobIDs(t, rec))
	})
}

func TestJobOpenComments(t *testing.T) {
	f := newTaskFixture(t, "admin")
	inFrench := f.mustTask(t, taskSeed{})
	inBoth := f.mustTask(t, taskSeed{locales: `["fr","de"]`})
	onOtherFile := f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
	chosen := f.mustStringsJob(t)
	f.mustExec(t, `delete from translation_job_keys where job_id = $1 and translation_key_id <> $2`, chosen, f.otherKey)
	f.mustExec(t, `update jobs set input_payload = '{"targetLocales":["fr"]}' where id = $1`, chosen)

	comment := func(keyID, locale string) string {
		return mustEditorCatComment(t, f.scope, keyID, locale, "comment", "unresolved", "Formal or not?")
	}
	thread := comment(f.keyID, "fr")
	f.mustExec(t, `update project_translation_comments set parent_id = $2 where id = $1`, comment(f.keyID, "fr"), thread)
	comment(f.keyID, "de")
	comment(f.otherKey, "fr")
	f.mustExec(t, `update project_translation_comments set resolved_at = now() where id = $1`, comment(f.keyID, "fr"))
	f.mustExec(t, `
		insert into project_translation_comments (organization_id, project_id, repository_source_file_id, target_locale, text)
		select organization_id, project_id, repository_source_file_id, 'fr', 'The whole picture is dark'
		from project_translation_keys where id = $1`, f.keyID)

	open := map[string]int{}
	for id, numbers := range f.jobNumbers(t, inFrench, inBoth, onOtherFile, chosen) {
		open[id] = numbers.OpenComments
	}
	require.Equal(t, map[string]int{inFrench: 2, inBoth: 3, onOtherFile: 1, chosen: 1}, open)
}

// A person gets the numbers of the jobs whose pages they may open, and of no other.
func TestJobNumbersAccess(t *testing.T) {
	for _, role := range []string{"translator", vendorRole} {
		t.Run(role, func(t *testing.T) {
			f := newTaskFixture(t, role)
			teamID := f.scope.MustTeam(t, "others-"+f.scope.OrganizationID[:8], "Others", "")
			f.mustExec(t, `delete from team_memberships where team_id = $1`, teamID)
			f.mustExec(t, `update projects set team_id = $2 where id = $1`, f.scope.ProjectID, teamID)
			other := mustSecondUser(t, f.scope)
			mine := f.mustTask(t, taskSeed{})
			notMine := f.mustTask(t, taskSeed{owner: &other})
			numbers := f.jobNumbers(t, mine, notMine)
			require.Contains(t, numbers, mine)
			require.NotContains(t, numbers, notMine)
		})
	}
}

func TestJobNumbersRequest(t *testing.T) {
	f := newTaskFixture(t, "admin")
	require.Empty(t, f.jobNumbers(t))
	path := f.scope.OrgPath("/jobs/numbers?job=") + strings.Join(slices.Repeat([]string{"x"}, jobListMaxLimit+1), "&job=")
	require.Equal(t, http.StatusBadRequest, projectRequest(f.jobs, f.scope, path).Code)
	require.Equal(t, http.StatusBadRequest, projectRequest(f.jobs, f.scope, f.scope.OrgPath("/jobs?progress=half")).Code)
}
