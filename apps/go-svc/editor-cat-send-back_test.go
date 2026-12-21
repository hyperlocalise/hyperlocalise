package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/hyperlocalise/hyperlocalise/apps/go-svc/internal/testenv"
	"github.com/stretchr/testify/require"
)

func TestValidateEditorCatSendBack(t *testing.T) {
	valid := editorCatSendBackInput{SourcePath: "a.json", TargetLocale: "fr", Reason: "Use the longer label."}
	negative := int64(-1)
	for _, tc := range []struct {
		name   string
		actor  editorCatActor
		id     string
		body   func(editorCatSendBackInput) editorCatSendBackInput
		status int
		code   string
	}{
		{"reviewer", editorCatActor{role: "reviewer"}, "key", nil, 0, ""},
		{"admin", editorCatActor{role: "admin"}, "key", nil, 0, ""},
		{"localization manager", editorCatActor{role: "localization_manager"}, "key", nil, 0, ""},
		{"translator cannot approve", editorCatActor{role: "translator"}, "key", nil, 403, "forbidden"},
		{"developer cannot approve", editorCatActor{role: "developer"}, "key", nil, 403, "forbidden"},
		{"vendor outside a task", editorCatActor{role: "reviewer", vendor: true}, "key", nil, 403, "forbidden"},
		{"no reason", editorCatActor{role: "reviewer"}, "key", func(b editorCatSendBackInput) editorCatSendBackInput {
			b.Reason = "   "
			return b
		}, 400, "send_back_reason_required"},
		{"reason too long", editorCatActor{role: "reviewer"}, "key", func(b editorCatSendBackInput) editorCatSendBackInput {
			b.Reason = strings.Repeat("a", editorCatSendBackReasonMaxBytes+1)
			return b
		}, 400, "invalid_project_payload"},
		{"no language", editorCatActor{role: "reviewer"}, "key", func(b editorCatSendBackInput) editorCatSendBackInput {
			b.TargetLocale = ""
			return b
		}, 400, "invalid_project_payload"},
		{"no file", editorCatActor{role: "reviewer"}, "key", func(b editorCatSendBackInput) editorCatSendBackInput {
			b.SourcePath = " "
			return b
		}, 400, "invalid_project_payload"},
		{"no string", editorCatActor{role: "reviewer"}, " ", nil, 400, "invalid_project_payload"},
		{"negative base version", editorCatActor{role: "reviewer"}, "key", func(b editorCatSendBackInput) editorCatSendBackInput {
			b.BaseVersion = &negative
			return b
		}, 400, "invalid_project_payload"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := valid
			if tc.body != nil {
				body = tc.body(body)
			}
			err := validateEditorCatSendBack(tc.actor, tc.id, body)
			if tc.status == 0 {
				require.NoError(t, err)
				return
			}
			var failure *editorCatError
			require.True(t, errors.As(err, &failure), "want an editor error, got %v", err)
			require.Equal(t, tc.status, failure.status)
			require.Equal(t, tc.code, failure.code)
		})
	}
}

func TestSentBackNotificationPayload(t *testing.T) {
	payload := sentBackNotificationPayload(sentBackNotification{
		projectID:    "project_1",
		commentID:    "comment-1",
		sourcePath:   "a.json",
		targetLocale: "fr",
		reason:       "Use the **longer** label.",
	}, "key-1", "checkout.cta")
	require.Equal(t, "checkout.cta", payload["issueTitle"])
	require.Equal(t, "key-1", payload["translationKeyId"])
	require.Equal(t, "key-1", payload["externalStringId"])
	require.Equal(t, "comment-1", payload["threadCommentId"])
	require.Equal(t, "rejected", payload["nextStatus"])
	require.Equal(t, commentExcerpt("Use the **longer** label."), payload["commentExcerpt"])
	require.Equal(t, "string_sent_back:comment-1:user-1", sentBackDedupeKey("comment-1", "user-1"))
	_, ok := payload["reopenedJobId"]
	require.False(t, ok, "no task reopened, no field")

	reopened := "job_1"
	payload = sentBackNotificationPayload(sentBackNotification{projectID: "project_1", reopenedJobID: &reopened}, "key-1", "checkout.cta")
	require.Equal(t, "job_1", payload["reopenedJobId"])
}

func TestPickSentBackTask(t *testing.T) {
	const translator = "translator"
	str := func(value string) *string { return &value }
	at := func(hour int) *time.Time {
		value := time.Date(2026, 12, 1, hour, 0, 0, 0, time.UTC)
		return &value
	}
	done := func(id string, completed *time.Time) sentBackTaskCandidate {
		return sentBackTaskCandidate{
			ID: id, Kind: "translation", Status: "succeeded", TaskStep: str("translate"),
			OwnerUserID: str(translator), CompletedAt: completed,
		}
	}
	with := func(c sentBackTaskCandidate, change func(*sentBackTaskCandidate)) sentBackTaskCandidate {
		change(&c)
		return c
	}
	for _, tc := range []struct {
		name       string
		candidates []sentBackTaskCandidate
		want       string
	}{
		{"none", nil, ""},
		{"the done task", []sentBackTaskCandidate{done("a", at(1))}, "a"},
		{"the latest done task", []sentBackTaskCandidate{done("a", at(1)), done("b", at(3)), done("c", at(2))}, "b"},
		{"a task with no completion time is the oldest", []sentBackTaskCandidate{done("z", nil), done("a", at(1))}, "a"},
		{"equal times fall to the higher id", []sentBackTaskCandidate{done("a", at(1)), done("b", at(1))}, "b"},
		{"a post-edit task", []sentBackTaskCandidate{with(done("a", at(1)), func(c *sentBackTaskCandidate) {
			c.Kind, c.TaskStep = "proofread", str("edit")
		})}, "a"},
		{"an open task already holds the string", []sentBackTaskCandidate{
			done("a", at(3)),
			with(done("b", nil), func(c *sentBackTaskCandidate) { c.Status = "waiting_for_review" }),
		}, ""},
		{"a waiting task does not stop it", []sentBackTaskCandidate{
			done("a", at(1)),
			with(done("b", nil), func(c *sentBackTaskCandidate) { c.Kind, c.Status, c.TaskStep = "proofread", "queued", str("proofread") }),
		}, "a"},
		{"not a cancelled task", []sentBackTaskCandidate{with(done("a", at(1)), func(c *sentBackTaskCandidate) { c.Status = "cancelled" })}, ""},
		{"not a failed task", []sentBackTaskCandidate{with(done("a", at(1)), func(c *sentBackTaskCandidate) { c.Status = "failed" })}, ""},
		{"not an AI translation job", []sentBackTaskCandidate{with(done("a", at(1)), func(c *sentBackTaskCandidate) { c.TaskStep = nil })}, ""},
		{"not an agent's task", []sentBackTaskCandidate{with(done("a", at(1)), func(c *sentBackTaskCandidate) { c.AssigneeType = str("agent") })}, ""},
		{"not a provider's task", []sentBackTaskCandidate{with(done("a", at(1)), func(c *sentBackTaskCandidate) { c.External = true })}, ""},
		{"not someone else's task", []sentBackTaskCandidate{
			with(done("a", at(3)), func(c *sentBackTaskCandidate) { c.OwnerUserID = str("reviewer") }),
			done("b", at(1)),
		}, "b"},
		{"not a task nobody holds", []sentBackTaskCandidate{with(done("a", at(1)), func(c *sentBackTaskCandidate) { c.OwnerUserID = nil })}, ""},
		{"someone else's open task does not stop it", []sentBackTaskCandidate{
			done("a", at(1)),
			with(done("b", nil), func(c *sentBackTaskCandidate) { c.Status, c.OwnerUserID = "waiting_for_review", str("reviewer") }),
		}, "a"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := pickSentBackTask(tc.candidates, translator)
			if tc.want == "" {
				require.False(t, ok, "picked %q", got.ID)
				return
			}
			require.True(t, ok)
			require.Equal(t, tc.want, got.ID)
		})
	}
}

func TestSentBackTaskReopenedPayload(t *testing.T) {
	step := "translate"
	payload := sentBackTaskReopenedPayload("project_1", "key-1", "fr-FR", sentBackTaskCandidate{
		ID: "job_1", Kind: "translation", TaskStep: &step,
	})
	require.Equal(t, map[string]any{
		"jobId":            "job_1",
		"kind":             "translation",
		"projectId":        "project_1",
		"status":           "waiting_for_review",
		"taskStep":         "translate",
		"externalStringId": "key-1",
		"targetLocale":     "fr-FR",
	}, payload)
}

func TestEditorCatResultField(t *testing.T) {
	id := "t-1"
	result := map[string]any{"translation": editorCatTranslation{Text: "Bonjour", ExternalTranslationID: &id}}
	translation, ok := editorCatResultField[editorCatTranslation](result, "translation")
	require.True(t, ok)
	require.Equal(t, "Bonjour", translation.Text)
	_, ok = editorCatResultField[editorCatComment](result, "translation")
	require.False(t, ok)
	_, ok = editorCatResultField[editorCatTranslation]("not a map", "translation")
	require.False(t, ok)
}

// sendBackFixture is an approved French translation whose text a translator wrote.
type sendBackFixture struct {
	api           *editorCatAPI
	scope         *testenv.Scope
	keyID         string
	translationID string
	translator    string
}

func newSendBackFixture(t *testing.T, role string) sendBackFixture {
	t.Helper()
	api, scope := editorCatTestAPI(t, role)
	team := scope.MustTeam(t, "send-back", "Send back", "member")
	mustSetProjectTeam(t, scope, scope.ProjectID, team)
	translator := mustAssignableOrgMember(t, scope, team)
	fileID := mustEditorCatSourceFile(t, scope, "a.json")
	keyID := mustEditorCatKey(t, scope, fileID, "checkout.cta", "Buy")
	translationID := mustEditorCatTranslation(t, scope, keyID, "fr", "Acheter", "approved")
	_, err := scope.Pool.Exec(t.Context(), `
        insert into project_translation_revisions (
            organization_id, project_id, translation_id, translation_key_id, target_locale, text, status,
            provenance, actor_kind, actor_user_id, created_at
        ) values
            ($1, $2, $3, $4, 'fr', 'Acheter', 'needs_review', 'manual', 'user', $5::uuid, $6),
            ($1, $2, $3, $4, 'fr', 'Acheter', 'approved', 'manual', 'user', $7::uuid, $8)`,
		scope.OrganizationID, scope.ProjectID, translationID, keyID,
		translator, time.Now().Add(-2*time.Hour), scope.UserID, time.Now().Add(-time.Hour))
	require.NoError(t, err)
	return sendBackFixture{api: api, scope: scope, keyID: keyID, translationID: translationID, translator: translator}
}

func (f sendBackFixture) send(t *testing.T, body string) (int, string) {
	t.Helper()
	path := editorCatPathFor(f.scope, "/files/detail/cat/segments/"+f.keyID+"/send-back")
	rec := editorCatRequestScope(f.api, f.scope, http.MethodPost, path, body)
	return rec.Code, rec.Body.String()
}

func TestEditorCatSendBackReturnsTheStringToItsTranslator(t *testing.T) {
	f := newSendBackFixture(t, "admin")
	code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Please use the longer label here."}`)
	require.Equal(t, http.StatusOK, code, raw)

	var response struct {
		Translation     editorCatTranslation `json:"translation"`
		Comment         editorCatComment     `json:"comment"`
		NotifiedUserIDs []string             `json:"notifiedUserIds"`
		ReopenedJobID   *string              `json:"reopenedJobId"`
	}
	require.NoError(t, json.Unmarshal([]byte(raw), &response))
	require.Contains(t, raw, `"reopenedJobId":null`, "no task of the translator holds the string")
	require.Nil(t, response.ReopenedJobID)
	require.Equal(t, "rejected", response.Translation.Status)
	require.Equal(t, "Acheter", response.Translation.Text, "the text stays")
	require.Equal(t, "Please use the longer label here.", response.Comment.Text)
	require.Equal(t, []string{f.translator}, response.NotifiedUserIDs)

	ctx := t.Context()
	var status, text string
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `select status::text, text from project_translations where id=$1`, f.translationID).Scan(&status, &text))
	require.Equal(t, "rejected", status)
	require.Equal(t, "Acheter", text)

	var notifType, excerpt, nextStatus string
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        select type, payload->>'commentExcerpt', payload->>'nextStatus' from issue_notifications
        where recipient_user_id=$1 and translation_comment_id=$2`,
		f.translator, response.Comment.ExternalCommentID).Scan(&notifType, &excerpt, &nextStatus))
	require.Equal(t, "sent_back", notifType)
	require.Equal(t, "Please use the longer label here.", excerpt)
	require.Equal(t, "rejected", nextStatus)

	var sentBack bool
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        select exists(select 1 from organization_activity_events
        where organization_id=$1 and target_kind='string_segment' and target_id=$2
            and event_type='string_segment_status_changed'
            and payload->>'nextStatus'='rejected' and (payload->>'sentBack')::boolean)`,
		f.scope.OrganizationID, f.keyID).Scan(&sentBack))
	require.True(t, sentBack)

	var revisions int
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        select count(*) from project_translation_revisions
        where translation_id=$1 and status='rejected' and actor_user_id=$2`,
		f.translationID, f.scope.UserID).Scan(&revisions))
	require.Equal(t, 1, revisions)
}

func TestEditorCatSendBackRefusals(t *testing.T) {
	t.Run("a translator cannot send back", func(t *testing.T) {
		f := newSendBackFixture(t, "translator")
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"No"}`)
		require.Equal(t, http.StatusForbidden, code, raw)
	})
	t.Run("a reason is required", func(t *testing.T) {
		f := newSendBackFixture(t, "admin")
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":" "}`)
		require.Equal(t, http.StatusBadRequest, code, raw)
		require.Contains(t, raw, "send_back_reason_required")
	})
	t.Run("an untranslated string cannot go back", func(t *testing.T) {
		f := newSendBackFixture(t, "admin")
		_, err := f.scope.Pool.Exec(t.Context(), `update project_translations set text='' where id=$1`, f.translationID)
		require.NoError(t, err)
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Translate it"}`)
		require.Equal(t, http.StatusConflict, code, raw)
		require.Contains(t, raw, "cat_send_back_untranslated")
	})
	t.Run("a stale base version is refused", func(t *testing.T) {
		f := newSendBackFixture(t, "admin")
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Shorter","baseVersion":999999}`)
		require.Equal(t, http.StatusConflict, code, raw)
		require.Contains(t, raw, "stale_base")
	})
	t.Run("nobody is told when the reviewer wrote the text", func(t *testing.T) {
		f := newSendBackFixture(t, "admin")
		_, err := f.scope.Pool.Exec(t.Context(), `update project_translation_revisions set actor_user_id=$2 where translation_id=$1`, f.translationID, f.scope.UserID)
		require.NoError(t, err)
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Mine"}`)
		require.Equal(t, http.StatusOK, code, raw)
		require.Contains(t, raw, `"notifiedUserIds":[]`)
	})
}

// doneTask gives the translator a task on the fixture's string in French that they marked done,
// and returns its id.
func (f sendBackFixture) doneTask(t *testing.T, seed projectJobSeed, completedAt time.Time) string {
	t.Helper()
	if seed.kind == "" {
		seed.kind = "translation"
	}
	if seed.status == "" {
		seed.status = "succeeded"
	}
	if seed.inputPayload == "" {
		seed.inputPayload = `{"targetLocales":["fr"],"metadata":{"workflowTaskStep":"translate"}}`
	}
	if seed.ownerUserID == nil {
		seed.ownerUserID = &f.translator
	}
	seed.jobType = "keys"
	id := mustProjectJob(t, f.scope, seed)
	_, err := f.scope.Pool.Exec(t.Context(), `
        update jobs set completed_at = $2, outcome_payload = '{"code":"marked_done_by_user"}'::jsonb where id = $1`,
		id, completedAt)
	require.NoError(t, err)
	_, err = f.scope.Pool.Exec(t.Context(), `insert into translation_job_keys (job_id, translation_key_id) values ($1, $2)`, id, f.keyID)
	require.NoError(t, err)
	return id
}

func TestEditorCatSendBackReopensTheTranslatorsDoneTask(t *testing.T) {
	f := newSendBackFixture(t, "admin")
	ctx := t.Context()
	older := f.doneTask(t, projectJobSeed{}, time.Now().Add(-3*time.Hour))
	task := f.doneTask(t, projectJobSeed{}, time.Now().Add(-2*time.Hour))
	// The reviewer's proofread task comes after the translator's and is already open.
	later := mustProjectJob(t, f.scope, projectJobSeed{
		kind: "proofread", status: "waiting_for_review", jobType: "keys",
		inputPayload: `{"targetLocales":["fr"]}`, ownerUserID: &f.scope.UserID,
	})
	_, err := f.scope.Pool.Exec(ctx, `update jobs set after_job_id = $2 where id = $1`, later, task)
	require.NoError(t, err)

	code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Please use the longer label here."}`)
	require.Equal(t, http.StatusOK, code, raw)
	var response struct {
		Comment       editorCatComment `json:"comment"`
		ReopenedJobID *string          `json:"reopenedJobId"`
	}
	require.NoError(t, json.Unmarshal([]byte(raw), &response))
	require.NotNil(t, response.ReopenedJobID)
	require.Equal(t, task, *response.ReopenedJobID, "the most recently finished task")

	var status, owner string
	var completedAt *time.Time
	var outcome *string
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        select status::text, owner_user_id::text, completed_at, outcome_payload::text from jobs where id = $1`, task,
	).Scan(&status, &owner, &completedAt, &outcome))
	require.Equal(t, "waiting_for_review", status)
	require.Equal(t, f.translator, owner, "the owner is kept")
	require.Nil(t, completedAt)
	require.Nil(t, outcome)

	require.NoError(t, f.scope.Pool.QueryRow(ctx, `select status::text from jobs where id = $1`, older).Scan(&status))
	require.Equal(t, "succeeded", status, "only one task reopens")
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `select status::text from jobs where id = $1`, later).Scan(&status))
	require.Equal(t, "waiting_for_review", status, "the later task stays open")

	var changes int
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        select count(*) from job_change_events
        where job_id = $1 and type = 'job.status_changed' and from_status = 'succeeded'
            and to_status = 'waiting_for_review' and actor_user_id = $2`, task, f.scope.UserID).Scan(&changes))
	require.Equal(t, 1, changes)
	require.Equal(t, 0, jobChangeCount(t, f.scope, later, "job.status_changed"))

	var reopenedActivity bool
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        select exists(select 1 from organization_activity_events
        where organization_id = $1 and event_type = 'job_reopened' and target_kind = 'job' and target_id = $2
            and payload->>'status' = 'waiting_for_review' and payload->>'externalStringId' = $3)`,
		f.scope.OrganizationID, task, f.keyID).Scan(&reopenedActivity))
	require.True(t, reopenedActivity)

	var notifiedJob string
	require.NoError(t, f.scope.Pool.QueryRow(ctx, `
        select payload->>'reopenedJobId' from issue_notifications
        where recipient_user_id = $1 and translation_comment_id = $2`,
		f.translator, response.Comment.ExternalCommentID).Scan(&notifiedJob))
	require.Equal(t, task, notifiedJob)
}

func TestEditorCatSendBackReopensNothingElse(t *testing.T) {
	agent := "agent"
	for name, seed := range map[string]projectJobSeed{
		"a cancelled task":         {status: "cancelled"},
		"a failed task":            {status: "failed"},
		"an AI translation job":    {inputPayload: `{"targetLocales":["fr"]}`},
		"a task in another locale": {inputPayload: `{"targetLocales":["de"],"metadata":{"workflowTaskStep":"translate"}}`},
	} {
		t.Run(name, func(t *testing.T) {
			f := newSendBackFixture(t, "admin")
			task := f.doneTask(t, seed, time.Now().Add(-time.Hour))
			code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Shorter"}`)
			require.Equal(t, http.StatusOK, code, raw)
			require.Contains(t, raw, `"reopenedJobId":null`)
			var status string
			require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select status::text from jobs where id = $1`, task).Scan(&status))
			want := seed.status
			if want == "" {
				want = "succeeded"
			}
			require.Equal(t, want, status, "left as it was")
		})
	}
	t.Run("an agent's task", func(t *testing.T) {
		f := newSendBackFixture(t, "admin")
		task := f.doneTask(t, projectJobSeed{}, time.Now().Add(-time.Hour))
		_, err := f.scope.Pool.Exec(t.Context(), `update jobs set assignee_type = $2 where id = $1`, task, agent)
		require.NoError(t, err)
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Shorter"}`)
		require.Equal(t, http.StatusOK, code, raw)
		require.Contains(t, raw, `"reopenedJobId":null`)
	})
	t.Run("another person's task", func(t *testing.T) {
		f := newSendBackFixture(t, "admin")
		f.doneTask(t, projectJobSeed{ownerUserID: &f.scope.UserID}, time.Now().Add(-time.Hour))
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Shorter"}`)
		require.Equal(t, http.StatusOK, code, raw)
		require.Contains(t, raw, `"reopenedJobId":null`)
	})
	t.Run("the translator still has an open task on the string", func(t *testing.T) {
		f := newSendBackFixture(t, "admin")
		done := f.doneTask(t, projectJobSeed{}, time.Now().Add(-time.Hour))
		f.doneTask(t, projectJobSeed{status: "waiting_for_review"}, time.Now())
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Shorter"}`)
		require.Equal(t, http.StatusOK, code, raw)
		require.Contains(t, raw, `"reopenedJobId":null`)
		var status string
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select status::text from jobs where id = $1`, done).Scan(&status))
		require.Equal(t, "succeeded", status)
	})
	t.Run("nobody is told, so nothing reopens", func(t *testing.T) {
		f := newSendBackFixture(t, "admin")
		f.doneTask(t, projectJobSeed{ownerUserID: &f.scope.UserID}, time.Now().Add(-time.Hour))
		_, err := f.scope.Pool.Exec(t.Context(), `update project_translation_revisions set actor_user_id=$2 where translation_id=$1`, f.translationID, f.scope.UserID)
		require.NoError(t, err)
		code, raw := f.send(t, `{"sourcePath":"a.json","targetLocale":"fr","reason":"Mine"}`)
		require.Equal(t, http.StatusOK, code, raw)
		require.Contains(t, raw, `"reopenedJobId":null`)
	})
}
