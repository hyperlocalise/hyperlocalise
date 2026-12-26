package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
)

type sampleAnswer struct {
	Samples    []qualitySample       `json:"samples"`
	Choices    []sampleChoice        `json:"choices"`
	Reviewers  []qualitySamplePerson `json:"reviewers"`
	Translator *qualitySamplePerson  `json:"translator"`
	CanManage  bool                  `json:"canManage"`
}

type samplePage struct {
	Sample  qualitySample         `json:"sample"`
	Strings []checkedSampleString `json:"strings"`
}

// sampleFixture is a finished translate task of 40 strings of 10 words each in French, done by
// translator, with a reviewer who may check it. The first four strings have a low AI estimate.
type sampleFixture struct {
	taskFixture
	job, translator, reviewer string
	keys                      []string
}

func newSampleFixture(t *testing.T) sampleFixture {
	t.Helper()
	f := sampleFixture{taskFixture: newTaskFixture(t, "admin")}
	f.translator, f.reviewer = f.mustOtherMember(t), f.mustOtherMember(t)
	team := f.scope.MustTeam(t, "linguists", "Linguists", "member")
	mustSetProjectTeam(t, f.scope, f.scope.ProjectID, team)
	for _, user := range []string{f.translator, f.reviewer} {
		_, err := f.scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id) values ($1, $2)`, team, user)
		require.NoError(t, err)
	}
	f.job = f.mustTask(t, taskSeed{kind: "translation", step: "translate", owner: &f.translator})
	f.keys = append(f.keys, f.keyID)
	var fileID string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `update project_translation_keys set source_text = 'one two three four five six seven eight nine ten'
        where id = $1 returning repository_source_file_id::text`, f.keyID).Scan(&fileID))
	for i := 1; i < 40; i++ {
		f.keys = append(f.keys, mustEditorCatKey(t, f.scope, fileID, fmt.Sprintf("key_%02d", i), "one two three four five six seven eight nine ten"))
	}
	for i, key := range f.keys {
		var translationID string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text)
            values ($1, $2, $3, 'fr', 'Bonjour à tous') returning id::text`, f.scope.OrganizationID, f.scope.ProjectID, key).Scan(&translationID))
		if i < 4 {
			_, err := f.scope.Pool.Exec(t.Context(), `
                insert into translation_quality_estimates (organization_id, project_id, translation_id, translation_key_id, target_locale,
                    score, reason, source_hash, target_hash, domain, estimator_version)
                select organization_id, project_id, $1, id, 'fr', $3, '', md5(source_text), md5('Bonjour à tous'), 'general', 1
                from project_translation_keys where id = $2`, translationID, key, 10+i)
			require.NoError(t, err)
		}
	}
	f.setStatus(t, "succeeded")
	return f
}

func (f sampleFixture) setStatus(t *testing.T, status string) {
	t.Helper()
	_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status = $2::job_status where id = $1`, f.job, status)
	require.NoError(t, err)
}

func (f sampleFixture) send(method, jobID, suffix string, body any) *httptest.ResponseRecorder {
	return projectMutationRequest(f.jobs, f.scope, method, f.scope.OrgPath("/jobs/"+jobID+suffix), body)
}

func (f sampleFixture) start(percent int, risky bool) *httptest.ResponseRecorder {
	return f.send(http.MethodPost, f.job, "/quality-samples", map[string]any{
		"targetLocale": "fr", "percent": percent, "risky": risky, "reviewerUserId": f.reviewer, "title": "Check app.json", "jobTitle": "app.json",
	})
}

func decodeSample[T any](t *testing.T, rec *httptest.ResponseRecorder, status int) T {
	t.Helper()
	require.Equal(t, status, rec.Code, rec.Body.String())
	var body T
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	return body
}

func (f sampleFixture) mustStart(t *testing.T, percent int, risky bool) qualitySample {
	t.Helper()
	answer := decodeSample[sampleAnswer](t, f.start(percent, risky), http.StatusCreated)
	require.Len(t, answer.Samples, 1)
	return answer.Samples[0]
}

func (f sampleFixture) page(t *testing.T, id string) samplePage {
	t.Helper()
	return decodeSample[samplePage](t, f.send(http.MethodGet, id, "/quality-sample", nil), http.StatusOK)
}

func (f sampleFixture) mustMark(t *testing.T, id, stringID, severity string) checkedSampleError {
	t.Helper()
	return decodeSample[struct {
		Error checkedSampleError `json:"error"`
	}](t, f.send(http.MethodPost, id, "/quality-sample/strings/"+stringID+"/errors", map[string]any{
		"dimension": "accuracy", "severity": severity, "spanStart": 0, "spanEnd": 7, "comment": " Too short ",
	}), http.StatusCreated).Error
}

func (f sampleFixture) mustCheckAll(t *testing.T, id string) {
	t.Helper()
	for _, item := range f.page(t, id).Strings {
		if !item.Checked {
			require.Equal(t, http.StatusOK, f.send(http.MethodPost, id, "/quality-sample/strings/"+item.ID+"/checked", nil).Code)
		}
	}
}

func (f sampleFixture) act(id, action string) *httptest.ResponseRecorder {
	return f.send(http.MethodPost, id, "/quality-sample/actions", map[string]any{"action": action})
}

// firstOf is the id of the first string of a part.
func (p samplePage) firstOf(part string) string {
	for _, item := range p.Strings {
		if item.Part == part {
			return item.ID
		}
	}
	return ""
}

// mustFail finishes a sample with one major error: 5 points in 80 words, 93.75.
func (f sampleFixture) mustFail(t *testing.T, id string) qualitySample {
	t.Helper()
	f.mustMark(t, id, f.page(t, id).firstOf("random"), "major")
	f.mustCheckAll(t, id)
	require.Equal(t, http.StatusOK, f.send(http.MethodPost, id, "/quality-sample/finish", nil).Code)
	return f.page(t, id).Sample
}

func TestQualitySampleStart(t *testing.T) {
	t.Run("offers sizes and gives the reviewer a job of their own", func(t *testing.T) {
		f := newSampleFixture(t)
		before := decodeSample[sampleAnswer](t, f.send(http.MethodGet, f.job, "/quality-samples", nil), http.StatusOK)
		require.Empty(t, before.Samples)
		require.True(t, before.CanManage)
		require.Equal(t, f.translator, before.Translator.UserID)
		reviewers := []string{}
		for _, person := range before.Reviewers {
			reviewers = append(reviewers, person.UserID)
		}
		require.ElementsMatch(t, []string{f.reviewer, f.scope.UserID}, reviewers)
		require.Equal(t, []sampleChoice{{TargetLocale: "fr", RiskyStrings: 4, Sizes: []sampleSize{
			{Percent: 5, Strings: 2, Words: 20}, {Percent: 10, Strings: 4, Words: 40}, {Percent: 20, Strings: 8, Words: 80},
		}}}, before.Choices)

		sample := f.mustStart(t, 20, true)
		require.Equal(t, "to_do", sample.Status)
		require.Equal(t, 8, sample.RandomStrings)
		require.Equal(t, 80, sample.Words)
		require.Equal(t, f.reviewer, sample.Reviewer.UserID)
		require.Equal(t, "app.json", sample.CheckedJobTitle)

		page := f.page(t, sample.ID)
		seen := map[string]bool{}
		for _, item := range page.Strings {
			require.False(t, seen[item.ID])
			seen[item.ID] = true
			require.Equal(t, "Bonjour à tous", item.Target)
			if item.Part == "risky" {
				require.NotNil(t, item.Estimate)
			}
		}
		require.Len(t, page.Strings, sample.RandomStrings+sample.RiskyStrings)

		var kind, status, owner, title string
		var excluded []string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select kind::text, status::text, owner_user_id::text,
            input_payload->'metadata'->>'title', excluded_user_ids::text[] from jobs where id = $1`, sample.ID).Scan(&kind, &status, &owner, &title, &excluded))
		require.Equal(t, []string{"review", "waiting_for_review", f.reviewer, "Check app.json"}, []string{kind, status, owner, title})
		require.Equal(t, []string{f.translator}, excluded)

		// The language is taken until somebody decides about the sample.
		requireJobError(t, f.start(5, false), http.StatusConflict, "quality_sample_exists")
		require.Empty(t, decodeSample[sampleAnswer](t, f.send(http.MethodGet, f.job, "/quality-samples", nil), http.StatusOK).Choices)
		// A cancelled one frees it.
		require.Equal(t, http.StatusOK, f.send(http.MethodPost, sample.ID, "/cancel", nil).Code)
		require.NotEqual(t, sample.ID, f.mustStart(t, 5, false).ID)
	})

	t.Run("refuses what makes no sense", func(t *testing.T) {
		f := newSampleFixture(t)
		body := func(changes map[string]any) map[string]any {
			full := map[string]any{"targetLocale": "fr", "percent": 10, "reviewerUserId": f.reviewer}
			for key, value := range changes {
				full[key] = value
			}
			return full
		}
		for _, changes := range []map[string]any{
			{"percent": 0}, {"percent": 101}, {"targetLocale": "de"}, {"reviewerUserId": ""}, {"reviewerUserId": f.translator},
		} {
			requireJobError(t, f.send(http.MethodPost, f.job, "/quality-samples", body(changes)), http.StatusBadRequest, "invalid_quality_sample")
		}
		requireJobError(t, f.send(http.MethodPost, f.job, "/quality-samples", body(map[string]any{"reviewerUserId": uuid.NewString()})),
			http.StatusBadRequest, "owner_not_found")
		// Someone outside the project's team can't open its strings.
		outsider := f.mustOtherMember(t)
		requireJobError(t, f.send(http.MethodPost, f.job, "/quality-samples", body(map[string]any{"reviewerUserId": outsider})),
			http.StatusBadRequest, "owner_not_found")
		f.setStatus(t, "waiting_for_review")
		requireJobError(t, f.start(10, false), http.StatusConflict, "job_action_unavailable")
		other := newSampleFixture(t)
		requireJobError(t, f.send(http.MethodGet, other.job, "/quality-samples", nil), http.StatusNotFound, "job_not_found")
		requireJobError(t, f.send(http.MethodPost, other.job, "/quality-samples", body(nil)), http.StatusNotFound, "job_not_found")
	})

	t.Run("a translator can't start one", func(t *testing.T) {
		f := newSampleFixture(t)
		f.jobs.membership = f.scope.Membership("translator")
		mustJoinProjectTeam(t, f.scope)
		requireForbiddenCode(t, f.start(10, false))
	})
}

func TestQualitySampleCheck(t *testing.T) {
	t.Run("random strings give the score, risky ones never change it", func(t *testing.T) {
		f := newSampleFixture(t)
		// Nothing below the threshold is left at random when all are: 5% leaves risky ones over.
		sample := f.mustStart(t, 5, true)
		page := f.page(t, sample.ID)
		require.NotEmpty(t, page.firstOf("risky"))
		marked := f.mustMark(t, sample.ID, page.firstOf("risky"), "critical")
		require.Equal(t, "Too short", marked.Comment)
		requireJobError(t, f.send(http.MethodPost, sample.ID, "/quality-sample/finish", nil), http.StatusConflict, "quality_sample_unchecked")
		require.Equal(t, "checking", f.page(t, sample.ID).Sample.Status)
		f.mustCheckAll(t, sample.ID)
		require.Equal(t, http.StatusOK, f.send(http.MethodPost, sample.ID, "/quality-sample/finish", nil).Code)

		done := f.page(t, sample.ID).Sample
		require.True(t, done.Passed)
		require.InDelta(t, 100, done.Score, 0)
		require.Empty(t, done.Errors)
		require.Equal(t, map[string]int{"critical": 1}, done.RiskyErrors)
		require.False(t, done.CanCheck)
		require.Equal(t, 40-done.CheckedStrings, done.StringsLeft)

		// Nothing changes a finished one, and a passed one has nothing to decide but more strings.
		for _, rec := range []*httptest.ResponseRecorder{
			f.send(http.MethodPost, sample.ID, "/quality-sample/finish", nil),
			f.send(http.MethodPost, sample.ID, "/quality-sample/strings/"+page.Strings[0].ID+"/checked", nil),
			f.send(http.MethodDelete, sample.ID, "/quality-sample/errors/"+marked.ID, nil),
			f.act(sample.ID, "sent_back"), f.act(sample.ID, "rest"),
		} {
			requireJobError(t, rec, http.StatusConflict, "job_action_unavailable")
		}
	})

	t.Run("an error that is taken back costs nothing", func(t *testing.T) {
		f := newSampleFixture(t)
		sample := f.mustStart(t, 5, false)
		first := f.page(t, sample.ID).firstOf("random")
		marked := f.mustMark(t, sample.ID, first, "major")
		for range 2 {
			require.Equal(t, http.StatusOK, f.send(http.MethodDelete, sample.ID, "/quality-sample/errors/"+marked.ID, nil).Code)
		}
		f.mustCheckAll(t, sample.ID)
		require.Equal(t, http.StatusOK, f.send(http.MethodPost, sample.ID, "/quality-sample/finish", nil).Code)
		require.InDelta(t, 100, f.page(t, sample.ID).Sample.Score, 0)
	})

	t.Run("stops early only when it can't pass", func(t *testing.T) {
		f := newSampleFixture(t)
		sample := f.mustStart(t, 20, false)
		f.mustMark(t, sample.ID, f.page(t, sample.ID).firstOf("random"), "critical")
		require.Equal(t, http.StatusOK, f.send(http.MethodPost, sample.ID, "/quality-sample/finish", nil).Code)
		done := f.page(t, sample.ID).Sample
		require.True(t, done.StoppedEarly)
		require.False(t, done.Passed)
		require.Equal(t, 39, done.StringsLeft)
		require.Nil(t, done.More)
	})

	t.Run("uses the project's pass mark and weights as they were", func(t *testing.T) {
		f := newSampleFixture(t)
		policy := func(raw string) {
			_, err := f.scope.Pool.Exec(t.Context(), `update projects set qa_scoring_policy = $2::jsonb where id = $1`, f.scope.ProjectID, raw)
			require.NoError(t, err)
		}
		policy(`{"passThreshold": 90, "dimensionWeights": {"accuracy": 1.5}, "severityPoints": {"major": 4}}`)
		sample := f.mustStart(t, 20, false)
		policy(`{"passThreshold": 100}`)
		done := f.mustFail(t, sample.ID)
		require.InDelta(t, 92.5, done.Score, 0)
		require.True(t, done.Passed)
	})

	t.Run("only the reviewer and managers, and no wrong input", func(t *testing.T) {
		f := newSampleFixture(t)
		sample := f.mustStart(t, 20, false)
		first := f.page(t, sample.ID).Strings[0].ID
		errors := "/quality-sample/strings/" + first + "/errors"
		for _, body := range []map[string]any{
			{"dimension": "accuracy"},
			{"dimension": "accuracy", "severity": "major", "spanStart": 3},
			{"dimension": "accuracy", "severity": "major", "spanStart": 0, "spanEnd": 900},
		} {
			requireJobError(t, f.send(http.MethodPost, sample.ID, errors, body), http.StatusBadRequest, "invalid_quality_sample")
		}
		requireJobError(t, f.send(http.MethodPost, sample.ID, "/quality-sample/strings/"+uuid.NewString()+"/checked", nil),
			http.StatusNotFound, "quality_sample_string_not_found")
		require.False(t, f.page(t, sample.ID).Strings[0].Checked)

		f.jobs.membership = f.scope.Membership("translator")
		mustJoinProjectTeam(t, f.scope)
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set created_by_user_id = null where id = $1`, sample.ID)
		require.NoError(t, err)
		require.False(t, f.page(t, sample.ID).Sample.CanCheck)
		requireForbiddenCode(t, f.send(http.MethodPost, sample.ID, "/quality-sample/strings/"+first+"/checked", nil))
		_, err = f.scope.Pool.Exec(t.Context(), `update jobs set owner_user_id = $2 where id = $1`, sample.ID, f.scope.UserID)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, f.send(http.MethodPost, sample.ID, "/quality-sample/strings/"+first+"/checked", nil).Code)
	})
}

func TestQualitySampleActions(t *testing.T) {
	t.Run("sends the task back", func(t *testing.T) {
		f := newSampleFixture(t)
		done := f.mustFail(t, f.mustStart(t, 20, false).ID)
		require.InDelta(t, 93.75, done.Score, 0)
		require.True(t, done.CanSendBack)
		answer := decodeSample[sampleAnswer](t, f.act(done.ID, "sent_back"), http.StatusOK)
		require.Equal(t, "sent_back", *answer.Samples[0].Outcome)
		require.Empty(t, answer.Choices, "the task is open again")
		require.Equal(t, "waiting_for_review", mustJobStatus(t, f.scope, f.job))
		requireJobError(t, f.act(done.ID, "rest"), http.StatusConflict, "job_action_unavailable")

		// Done again, it can be checked again, and the page shows the new check.
		f.setStatus(t, "succeeded")
		require.NotEqual(t, done.ID, f.mustStart(t, 5, false).ID)
	})

	t.Run("gives the rest to the reviewer", func(t *testing.T) {
		f := newSampleFixture(t)
		done := f.mustFail(t, f.mustStart(t, 20, false).ID)
		answer := decodeSample[sampleAnswer](t, f.act(done.ID, "rest"), http.StatusOK)
		require.Equal(t, "rest", *answer.Samples[0].Outcome)
		var strings int
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            select count(*)::int from jobs j join translation_job_keys jk on jk.job_id = j.id
            where j.project_id = $1 and j.kind = 'proofread' and j.status = 'waiting_for_review' and j.owner_user_id = $2
                and not exists (select 1 from quality_sample_strings ss where ss.job_id = $3 and ss.translation_key_id = jk.translation_key_id)`,
			f.scope.ProjectID, f.reviewer, done.ID).Scan(&strings))
		require.Equal(t, 32, strings)
		require.Equal(t, "succeeded", mustJobStatus(t, f.scope, f.job))
	})

	t.Run("adds more strings and scores all of them", func(t *testing.T) {
		f := newSampleFixture(t)
		done := f.mustFail(t, f.mustStart(t, 20, false).ID)
		require.Equal(t, &sampleMore{Strings: 8, Words: 80}, done.More)
		answer := decodeSample[sampleAnswer](t, f.act(done.ID, "more"), http.StatusOK)
		require.Equal(t, "checking", answer.Samples[0].Status)
		require.Equal(t, 16, answer.Samples[0].RandomStrings)
		require.Equal(t, "waiting_for_review", mustJobStatus(t, f.scope, done.ID))
		f.mustCheckAll(t, done.ID)
		require.Equal(t, http.StatusOK, f.send(http.MethodPost, done.ID, "/quality-sample/finish", nil).Code)
		require.InDelta(t, 96.88, f.page(t, done.ID).Sample.Score, 0)
	})

	t.Run("work by AI can't be sent back", func(t *testing.T) {
		f := newSampleFixture(t)
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set assignee_type = 'agent', owner_user_id = null where id = $1`, f.job)
		require.NoError(t, err)
		done := f.mustFail(t, f.mustStart(t, 20, false).ID)
		require.False(t, done.CanSendBack)
		require.Nil(t, done.Translator)
		requireJobError(t, f.act(done.ID, "sent_back"), http.StatusConflict, "job_action_unavailable")
	})

	t.Run("a vendor reads the errors in their own task only, once it is back", func(t *testing.T) {
		f := newSampleFixture(t)
		done := f.mustFail(t, f.mustStart(t, 20, false).ID)
		read := func(user, jobID string) (qualitySample, error) {
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
			req.SetPathValue("jobId", jobID)
			answer, _, err := f.jobs.jobQualitySamplesHandler(req, projectActor{
				role: "translator", userID: user, organizationID: f.scope.OrganizationID, vendor: true,
			})
			if err != nil {
				return qualitySample{}, err
			}
			return answer.(map[string]any)["samples"].([]qualitySample)[0], nil
		}
		_, err := read(f.translator, f.job)
		requireWorkflowFailure(t, err, http.StatusNotFound, "job_not_found")
		require.Equal(t, http.StatusOK, f.act(done.ID, "sent_back").Code)

		for _, id := range []string{f.job, done.ID} {
			sample, err := read(f.translator, id)
			require.NoError(t, err)
			require.Equal(t, 1, sample.Errors["major"])
			require.Nil(t, sample.Reviewer)
			require.False(t, sample.CanCheck)
			require.False(t, sample.CanManage)
			_, err = read(f.reviewer, id)
			requireWorkflowFailure(t, err, http.StatusNotFound, "job_not_found")
		}
	})

	t.Run("the reviewer can't decide", func(t *testing.T) {
		f := newSampleFixture(t)
		done := f.mustFail(t, f.mustStart(t, 20, false).ID)
		f.jobs.membership = f.scope.Membership("reviewer")
		mustJoinProjectTeam(t, f.scope)
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set created_by_user_id = null where id = $1`, done.ID)
		require.NoError(t, err)
		requireForbiddenCode(t, f.act(done.ID, "sent_back"))
	})
}

func mustJobStatus(t *testing.T, scope *testenv.Scope, jobID string) string {
	t.Helper()
	var status string
	require.NoError(t, scope.Pool.QueryRow(t.Context(), `select status::text from jobs where id = $1`, jobID).Scan(&status))
	return status
}

func mustJoinProjectTeam(t *testing.T, scope *testenv.Scope) {
	t.Helper()
	_, err := scope.Pool.Exec(t.Context(), `insert into team_memberships (team_id, user_id)
        select team_id, $2 from projects where id = $1 on conflict do nothing`, scope.ProjectID, scope.UserID)
	require.NoError(t, err)
}

func requireForbiddenCode(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	require.Equal(t, http.StatusForbidden, rec.Code, rec.Body.String())
}
