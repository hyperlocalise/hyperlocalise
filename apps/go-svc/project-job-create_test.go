package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativejob"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestJobCreateBodyCheck(t *testing.T) {
	admin, translator := projectActor{role: "admin"}, projectActor{role: "translator"}
	person := uuid.NewString()
	people := []jobCreateAssignee{{UserID: person}}
	base := func(change func(*jobCreateBody)) jobCreateBody {
		body := jobCreateBody{FileIDs: []string{"a.json"}, TargetLocales: []string{"fr"}, AssignToAgent: true}
		change(&body)
		return body
	}
	for _, tc := range []struct {
		name   string
		actor  projectActor
		body   jobCreateBody
		status int
		code   string
	}{
		{"no files", admin, base(func(b *jobCreateBody) { b.FileIDs = nil }), 400, "invalid_request_body"},
		{"no languages", admin, base(func(b *jobCreateBody) { b.TargetLocales = nil }), 400, "invalid_request_body"},
		{"unknown scope", admin, base(func(b *jobCreateBody) { b.Scope = "some" }), 400, "invalid_request_body"},
		{"bad due date", admin, base(func(b *jobCreateBody) { b.DueAt = "soon" }), 400, "invalid_request_body"},
		{"audience on an AI job", admin, base(func(b *jobCreateBody) { b.Assignees = people }), 400, "invalid_job_assignees"},
		{"audience on chosen strings", admin, base(func(b *jobCreateBody) {
			b.Kind, b.Scope, b.Assignees = "proofread", "unapproved", people
		}), 400, "invalid_job_assignees"},
		{"an owner and an audience", admin, base(func(b *jobCreateBody) {
			b.Kind, b.Assignees, b.AssigneeUserIDs, b.AssignToAgent = "proofread", people, []string{person}, false
		}), 400, "invalid_job_assignees"},
		{"an assignment for nobody", admin, base(func(b *jobCreateBody) { b.Assignment = &jobCreateAssignment{Mode: "auto"} }), 400, "invalid_job_assignees"},
		{"a threshold out of range", admin, base(func(b *jobCreateBody) { b.Pretranslation = json.RawMessage(`{"memoryThreshold":10}`) }), 400, "invalid_pretranslation"},
		{"pre-translation on a proofread task", admin, base(func(b *jobCreateBody) {
			b.Kind, b.Pretranslation, b.AssignToAgent = "proofread", json.RawMessage(`{"aiFill":true}`), false
		}), 400, "invalid_pretranslation"},
		{"a proofread task for the agent", admin, base(func(b *jobCreateBody) {
			b.Kind, b.AssignToAgent = "proofread", true
		}), 400, "invalid_job_assignees"},
		{"a translation for the agent and people", admin, base(func(b *jobCreateBody) {
			b.AssignToAgent, b.AssigneeUserIDs = true, []string{person}
		}), 400, "invalid_job_assignees"},
		{"pre-translation on a translate task for people", admin, base(func(b *jobCreateBody) {
			b.AssignToAgent, b.Pretranslation = false, json.RawMessage(`{"aiFill":true}`)
		}), 400, "invalid_pretranslation"},
		{"a translator confirming exact matches", translator, base(func(b *jobCreateBody) {
			b.Pretranslation = json.RawMessage(`{"confirmExactMatches":true}`)
		}), 403, "pretranslation_approval_forbidden"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := tc.body.check(tc.actor)
			requireWorkflowFailure(t, err, tc.status, tc.code)
		})
	}

	request, err := base(func(b *jobCreateBody) {
		b.Pretranslation = json.RawMessage(`{"aiFill":false,"memoryThreshold":null}`)
	}).check(translator)
	require.NoError(t, err)
	require.Equal(t, map[string]any{"aiFill": false}, request.pretranslation)
}

func TestJobCreateAudienceKeepsOneEntryEach(t *testing.T) {
	person, team := uuid.NewString(), uuid.NewString()
	audience, err := jobCreateBody{
		Assignees:  []jobCreateAssignee{{UserID: person}, {TeamID: team}, {UserID: person}},
		Assignment: &jobCreateAssignment{Mode: "auto", Strategy: "unknown", ClaimWithinHours: 1.5},
	}.audience()
	require.NoError(t, err)
	require.Len(t, audience.entries, 2)
	require.Equal(t, "user", audience.entries[0].Kind)
	require.Equal(t, "auto", audience.mode)
	require.Equal(t, "least_busy", *audience.strategy)
	require.Nil(t, audience.claimWithinHours)

	_, err = jobCreateBody{Assignees: []jobCreateAssignee{{UserID: person, TeamID: team}}}.audience()
	requireWorkflowFailure(t, err, http.StatusBadRequest, "invalid_job_assignees")
}

func TestJobCreatePlan(t *testing.T) {
	path := "locales/app.json"
	files := []nativejob.SourceStoredFile{{ID: "file_1", Filename: "app.json", SourcePath: &path}, {ID: "file_2", Filename: "other.json"}}
	now := time.Date(2026, 12, 14, 9, 30, 0, 0, time.UTC)

	t.Run("a translation and its review for each file", func(t *testing.T) {
		jobs := jobCreateRequest{metadata: map[string]string{}, locales: []string{"fr"}, reviewStep: true, branch: "release"}.plan("en", files, now)
		require.Len(t, jobs, 4)
		translation, review := jobs[0], jobs[1]
		require.Equal(t, []any{"translation", "queued", false}, []any{translation.kind, translation.status, translation.person})
		require.Equal(t, "app.json · 2026-12-14 09:30", translation.title)
		require.Equal(t, "release", translation.payload["branch"])
		require.Equal(t, []any{"proofread", "queued", true}, []any{review.kind, review.status, review.person})
		require.Equal(t, translation.id, *review.after)
		require.Equal(t, "Proofread: app.json · 2026-12-14 09:30", review.title)
		require.Equal(t, jobs[2].id, *jobs[3].after)
	})

	t.Run("one job for the strings that need work", func(t *testing.T) {
		jobs := jobCreateRequest{title: "Fill gaps", metadata: map[string]string{}, locales: []string{"fr"}, needing: "approval", branch: "main"}.plan("en", files, now)
		require.Len(t, jobs, 1)
		require.Equal(t, []string{"file_1", "file_2"}, jobs[0].fileIDs)
		require.Equal(t, true, jobs[0].payload["overwriteUnapproved"])
		require.NotContains(t, jobs[0].payload, "branch")
	})

	t.Run("a translate task for people on each file and on chosen strings", func(t *testing.T) {
		request := jobCreateRequest{metadata: map[string]string{}, locales: []string{"fr"}, translateTask: true, reviewStep: true}
		jobs := request.plan("en", files[:1], now)
		require.Len(t, jobs, 2)
		translate := jobs[0]
		require.Equal(t, []any{"translation", "waiting_for_review", true, "translate"}, []any{translate.kind, translate.status, translate.person, translate.step})
		require.Equal(t, "Translate: app.json · 2026-12-14 09:30", translate.title)
		require.Equal(t, "translate", translate.payload["metadata"].(map[string]string)["workflowTaskStep"])
		require.Equal(t, translate.id, *jobs[1].after)

		request.needing, request.reviewStep = "translation", false
		jobs = request.plan("en", files, now)
		require.Len(t, jobs, 1)
		require.Equal(t, []any{"waiting_for_review", true, "translate"}, []any{jobs[0].status, jobs[0].person, jobs[0].step})
		require.Equal(t, "translate", jobs[0].payload["metadata"].(map[string]string)["workflowTaskStep"])
		require.Empty(t, request.metadata, "the request's metadata is not changed")
	})

	t.Run("an open task for people", func(t *testing.T) {
		jobs := jobCreateRequest{metadata: map[string]string{}, locales: []string{"fr"}, proofread: true}.plan("en", files[:1], now)
		require.Len(t, jobs, 1)
		require.Equal(t, "waiting_for_review", jobs[0].status)
		require.Nil(t, jobs[0].after)
	})
}

func createJobs(t *testing.T, api *projectAPI, scope *testenv.Scope, body string) ([]map[string]string, error) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
	req.SetPathValue("projectId", scope.ProjectID)
	answer, status, err := api.nativeJobCreate(req, orgActor(scope, "admin"))
	if err != nil {
		return nil, err
	}
	require.Equal(t, http.StatusCreated, status)
	return answer.(map[string]any)["jobs"].([]map[string]string), nil
}

func TestNativeJobCreate(t *testing.T) {
	setUp := func(t *testing.T) (taskFixture, *projectAPI) {
		f := newTaskFixture(t, "admin")
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set source_locale = 'en', target_locales = '["fr"]'::jsonb where id = $1`, f.scope.ProjectID)
		require.NoError(t, err)
		return f, &projectAPI{pool: f.scope.Pool, membership: f.scope.Membership("admin"), autumn: allowingAutumn(t)}
	}
	count := func(t *testing.T, f taskFixture) (n int) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*) from jobs where project_id = $1`, f.scope.ProjectID).Scan(&n))
		return n
	}

	t.Run("sets the workspace's own fields on every job, or makes none", func(t *testing.T) {
		f, api := setUp(t)
		captureJobActions(t, nil)
		mustCustomField(t, f.scope, map[string]any{"name": "PO number", "type": "text", "usedOn": []string{"job"}})
		_, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"assignToAgent":true,"customFields":{"po_number":7}}`)
		var failure *projectError
		require.ErrorAs(t, err, &failure)
		require.Equal(t, customFieldInvalidPayload, failure.code)
		require.Zero(t, count(t, f))
		jobs, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"reviewStep":true,"assignToAgent":true,"customFields":{"po_number":"PO-7"}}`)
		require.NoError(t, err)
		require.Len(t, jobs, 2)
		var set int
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*) from job_custom_field_values v
			join jobs j on j.id = v.job_id where j.project_id = $1 and v.value = '"PO-7"'`, f.scope.ProjectID).Scan(&set))
		require.Equal(t, 2, set)
	})

	t.Run("writes a translation and its waiting review, and starts only the translation", func(t *testing.T) {
		f, api := setUp(t)
		calls := captureJobActions(t, nil)
		jobs, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"reviewStep":true,"assignToAgent":true}`)
		require.NoError(t, err)
		require.Len(t, jobs, 2)
		started := map[string]any{}
		for _, call := range calls.all() {
			action := call["action"].(string)
			started[action] = jobActionPayload(t, call)["jobId"]
			if action == "translation_job_start" {
				require.Equal(t, true, jobActionPayload(t, call)["created"])
			}
		}
		require.Equal(t, map[string]any{"translation_job_start": jobs[0]["id"], "task_analysis_start": jobs[1]["id"]}, started)
		var after *string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select after_job_id from jobs where id = $1`, jobs[1]["id"]).Scan(&after))
		require.Equal(t, jobs[0]["id"], *after)
		require.Equal(t, 1, jobChangeCount(t, f.scope, jobs[0]["id"], "job.created"))
	})

	t.Run("refuses an archived project until it is restored", func(t *testing.T) {
		f, api := setUp(t)
		calls := captureJobActions(t, nil)
		before := count(t, f)
		setActive := func(active bool) {
			_, err := f.scope.Pool.Exec(t.Context(), `update projects set is_active = $2 where id = $1`, f.scope.ProjectID, active)
			require.NoError(t, err)
		}
		body := `{"fileIds":["` + f.path + `"],"targetLocales":["fr"],"assignToAgent":true}`
		setActive(false)
		_, err := createJobs(t, api, f.scope, body)
		requireWorkflowFailure(t, err, http.StatusConflict, "project_archived")
		require.Equal(t, before, count(t, f))
		require.Empty(t, calls.all())
		setActive(true)
		_, err = createJobs(t, api, f.scope, body)
		require.NoError(t, err)
	})

	t.Run("leaves no job behind when one of them is refused", func(t *testing.T) {
		f, api := setUp(t)
		calls := captureJobActions(t, nil)
		f.mustTask(t, taskSeed{storedFileID: f.otherStoredFile})
		before := count(t, f)
		_, err := createJobs(t, api, f.scope, `{"kind":"proofread","fileIds":["`+f.path+`","`+f.otherPath+`"],"targetLocales":["fr"]}`)
		requireWorkflowFailure(t, err, http.StatusConflict, nativejob.StringsInActiveTaskCode)
		require.Equal(t, before, count(t, f))
		require.Empty(t, calls.all())
	})

	t.Run("fails the job when its workflow did not start", func(t *testing.T) {
		f, api := setUp(t)
		answerJobActions(t, http.StatusServiceUnavailable, workflowQueueUnavailable)
		_, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"assignToAgent":true}`)
		requireWorkflowFailure(t, err, http.StatusServiceUnavailable, "job_queue_unavailable")
		var status, lastError string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select status::text, last_error from jobs where project_id = $1`, f.scope.ProjectID).Scan(&status, &lastError))
		require.Equal(t, "failed", status)
		require.NotEmpty(t, lastError)
	})

	t.Run("takes the strings still missing a translation", func(t *testing.T) {
		f, api := setUp(t)
		captureJobActions(t, nil)
		mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "draft")
		body := `{"scope":"untranslated","fileIds":["` + f.path + `","` + f.otherPath + `"],"targetLocales":["fr"],"assignToAgent":true}`
		jobs, err := createJobs(t, api, f.scope, body)
		require.NoError(t, err)
		var keys []string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select array_agg(translation_key_id::text) from translation_job_keys where job_id = $1`, jobs[0]["id"]).Scan(&keys))
		require.Equal(t, []string{f.otherKey}, keys)

		_, err = createJobs(t, api, f.scope, strings.Replace(body, `,"`+f.otherPath+`"`, "", 1))
		requireWorkflowFailure(t, err, http.StatusBadRequest, "no_strings_matched")
	})

	t.Run("takes only the strings that the named file versions changed", func(t *testing.T) {
		f, api := setUp(t)
		captureJobActions(t, nil)
		var version, otherVersion string
		for key, id := range map[string]*string{f.keyID: &version, f.otherKey: &otherVersion} {
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
                update project_translation_keys k set source_changed_version_id = (
                    select v.id from repository_source_file_versions v
                    where v.repository_source_file_id = k.repository_source_file_id limit 1)
                where k.id = $1 returning source_changed_version_id::text`, key).Scan(id))
		}
		body := `{"scope":"untranslated","fileIds":["` + f.path + `","` + f.otherPath + `"],"targetLocales":["fr"],"assignToAgent":true,"sourceVersionIds":["` + version + `"]}`
		jobs, err := createJobs(t, api, f.scope, body)
		require.NoError(t, err)
		require.Len(t, jobs, 1)
		var keys []string
		var replacesRejected bool
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            select (select array_agg(translation_key_id::text) from translation_job_keys where job_id = $1),
                (select input_payload ? 'replaceRejected' from jobs where id = $1)`, jobs[0]["id"]).Scan(&keys, &replacesRejected))
		require.Equal(t, []string{f.keyID}, keys)
		require.False(t, replacesRejected)

		_, err = createJobs(t, api, f.scope, strings.Replace(body, version, uuid.NewString(), 1))
		requireWorkflowFailure(t, err, http.StatusBadRequest, "no_strings_matched")
		for _, bad := range []string{
			strings.Replace(body, version, "nope", 1),
			strings.Replace(body, `"scope":"untranslated",`, "", 1),
			strings.Replace(body, `"assignToAgent":true`, `"assignToAgent":false`, 1),
			strings.Replace(body, `"assignToAgent":true`, `"assignToAgent":true,"reviewStep":true`, 1),
		} {
			_, err = createJobs(t, api, f.scope, bad)
			requireWorkflowFailure(t, err, http.StatusBadRequest, "invalid_request_body")
		}
	})

	t.Run("takes rejected strings as untranslated, and has the agent replace them", func(t *testing.T) {
		f, api := setUp(t)
		captureJobActions(t, nil)
		mustEditorCatTranslation(t, f.scope, f.keyID, "fr", "Bonjour", "rejected")
		jobs, err := createJobs(t, api, f.scope, `{"scope":"untranslated","fileIds":["`+f.path+`"],"targetLocales":["fr"],"assignToAgent":true}`)
		require.NoError(t, err)
		require.Equal(t, []string{f.keyID}, jobStringIDs(t, f, jobs[0]["id"]))
		var replaces bool
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select (input_payload->>'replaceRejected')::boolean from jobs where id = $1`, jobs[0]["id"]).Scan(&replaces))
		require.True(t, replaces)
	})

	t.Run("leaves out strings an open task already has, unless that leaves none", func(t *testing.T) {
		f, api := setUp(t)
		captureJobActions(t, nil)
		first := `{"scope":"untranslated","fileIds":["` + f.path + `"],"targetLocales":["fr"]}`
		both := `{"scope":"untranslated","fileIds":["` + f.path + `","` + f.otherPath + `"],"targetLocales":["fr"]}`
		jobs, err := createJobs(t, api, f.scope, first)
		require.NoError(t, err)
		require.Equal(t, []string{f.keyID}, jobStringIDs(t, f, jobs[0]["id"]))

		_, err = createJobs(t, api, f.scope, first)
		requireWorkflowFailure(t, err, http.StatusConflict, nativejob.StringsInActiveTaskCode)

		jobs, err = createJobs(t, api, f.scope, both)
		require.NoError(t, err)
		require.Equal(t, []string{f.otherKey}, jobStringIDs(t, f, jobs[0]["id"]))
	})

	t.Run("gives the review no strings another open task still has to translate", func(t *testing.T) {
		f, api := setUp(t)
		captureJobActions(t, nil)
		_, err := createJobs(t, api, f.scope, `{"scope":"untranslated","fileIds":["`+f.path+`"],"targetLocales":["fr"]}`)
		require.NoError(t, err)

		jobs, err := createJobs(t, api, f.scope,
			`{"scope":"untranslated","fileIds":["`+f.path+`","`+f.otherPath+`"],"targetLocales":["fr"],"reviewStep":true}`)
		require.NoError(t, err)
		require.Equal(t, []string{f.otherKey}, jobStringIDs(t, f, jobs[0]["id"]))
		var reviewID string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select id from jobs where after_job_id = $1`, jobs[0]["id"]).Scan(&reviewID))
		require.Equal(t, []string{f.otherKey}, jobStringIDs(t, f, reviewID))
	})

	t.Run("keeps a string in the review for a language no other task translates", func(t *testing.T) {
		f, api := setUp(t)
		captureJobActions(t, nil)
		_, err := f.scope.Pool.Exec(t.Context(), `update projects set target_locales = '["fr","de"]'::jsonb where id = $1`, f.scope.ProjectID)
		require.NoError(t, err)
		_, err = createJobs(t, api, f.scope, `{"scope":"untranslated","fileIds":["`+f.path+`"],"targetLocales":["fr"]}`)
		require.NoError(t, err)
		mustEditorCatTranslation(t, f.scope, f.keyID, "de", "Hallo", "needs_review")

		jobs, err := createJobs(t, api, f.scope,
			`{"scope":"untranslated","fileIds":["`+f.path+`","`+f.otherPath+`"],"targetLocales":["fr","de"],"reviewStep":true}`)
		require.NoError(t, err)
		require.Equal(t, []string{f.otherKey}, jobStringIDs(t, f, jobs[0]["id"]))
		var reviewID string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select id from jobs where after_job_id = $1`, jobs[0]["id"]).Scan(&reviewID))
		require.ElementsMatch(t, []string{f.keyID, f.otherKey}, jobStringIDs(t, f, reviewID))
	})

	t.Run("refuses a workbook with no header row and no target column for a language", func(t *testing.T) {
		f, api := setUp(t)
		calls := captureJobActions(t, nil)
		book := "locales/book.xlsx"
		f.mustFile(t, book, "Sheet1!A1", "Hello")
		setSettings := func(settings string) {
			_, err := f.scope.Pool.Exec(t.Context(), `update repository_source_files set import_settings = $3::jsonb
                where project_id = $1 and source_path = $2`, f.scope.ProjectID, book, settings)
			require.NoError(t, err)
		}
		setSettings(`{"excel":{"firstLineContainsHeader":false,"columns":{"source":0,"context":1}}}`)
		before := count(t, f)
		_, err := createJobs(t, api, f.scope, `{"fileIds":["`+book+`"],"targetLocales":["fr"],"assignToAgent":true}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "excel_target_column_missing")
		require.Equal(t, before, count(t, f))
		require.Empty(t, calls.all())

		// A proofread task writes no workbook.
		_, err = createJobs(t, api, f.scope, `{"kind":"proofread","fileIds":["`+book+`"],"targetLocales":["fr"]}`)
		require.NoError(t, err)

		setSettings(`{"excel":{"firstLineContainsHeader":false,"columns":{"source":0,"targets":{"fr":2}}}}`)
		_, err = createJobs(t, api, f.scope, `{"fileIds":["`+book+`"],"targetLocales":["fr"],"assignToAgent":true}`)
		require.NoError(t, err)
	})

	t.Run("refuses a file of no project and an owner outside the workspace", func(t *testing.T) {
		f, api := setUp(t)
		captureJobActions(t, nil)
		_, err := createJobs(t, api, f.scope, `{"fileIds":["missing.json"],"targetLocales":["fr"],"assignToAgent":true}`)
		requireWorkflowFailure(t, err, http.StatusNotFound, "source_file_not_found")
		_, err = createJobs(t, api, f.scope, `{"kind":"proofread","fileIds":["`+f.path+`"],"targetLocales":["fr"],"assigneeUserIds":["`+uuid.NewString()+`"]}`)
		requireWorkflowFailure(t, err, http.StatusBadRequest, "owner_not_found")
		require.Zero(t, count(t, f))
	})
	assigneeOf := func(t *testing.T, f taskFixture, jobID string) (assignee *string, owner *string, status string) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select assignee_type::text, owner_user_id::text, status::text from jobs where id = $1`, jobID).Scan(&assignee, &owner, &status))
		return assignee, owner, status
	}

	t.Run("gives a translation to the agent only when asked", func(t *testing.T) {
		f, api := setUp(t)
		calls := captureJobActions(t, nil)
		jobs, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"assignToAgent":true}`)
		require.NoError(t, err)
		assignee, owner, status := assigneeOf(t, f, jobs[0]["id"])
		require.Equal(t, "agent", *assignee)
		require.Nil(t, owner)
		require.Equal(t, "queued", status)
		require.Equal(t, "translation_job_start", calls.all()[0]["action"])

		// Without the agent nobody is assigned: the translation waits for people.
		jobs, err = createJobs(t, api, f.scope, `{"fileIds":["`+f.otherPath+`"],"targetLocales":["fr"]}`)
		require.NoError(t, err)
		assignee, _, status = assigneeOf(t, f, jobs[0]["id"])
		require.Nil(t, assignee)
		require.Equal(t, "waiting_for_review", status)
	})

	t.Run("makes a translation not given to the agent a translate task for people", func(t *testing.T) {
		f, api := setUp(t)
		calls := captureJobActions(t, nil)
		jobs, err := createJobs(t, api, f.scope, `{"fileIds":["`+f.path+`"],"targetLocales":["fr"],"assignToAgent":false}`)
		require.NoError(t, err)
		assignee, owner, status := assigneeOf(t, f, jobs[0]["id"])
		require.Nil(t, assignee)
		require.Nil(t, owner)
		require.Equal(t, "waiting_for_review", status)
		require.Len(t, calls.all(), 1)
		require.Equal(t, "task_analysis_start", calls.all()[0]["action"])
		require.Equal(t, "translation", jobActionPayload(t, calls.all()[0])["step"])
		var step string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
			`select input_payload->'metadata'->>'workflowTaskStep' from jobs where id = $1`, jobs[0]["id"]).Scan(&step))
		require.Equal(t, "translate", step)

		jobs, err = createJobs(t, api, f.scope, `{"fileIds":["`+f.otherPath+`"],"targetLocales":["fr"],"assignToAgent":false,"assigneeUserIds":["`+f.scope.UserID+`"]}`)
		require.NoError(t, err)
		assignee, owner, _ = assigneeOf(t, f, jobs[0]["id"])
		require.Equal(t, "user", *assignee)
		require.Equal(t, f.scope.UserID, *owner)
	})
}

func jobStringIDs(t *testing.T, f taskFixture, jobID string) (ids []string) {
	t.Helper()
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(),
		`select array_agg(translation_key_id::text) from translation_job_keys where job_id = $1`, jobID).Scan(&ids))
	return ids
}
