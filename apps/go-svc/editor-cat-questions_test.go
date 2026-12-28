package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/queries"
	"github.com/stretchr/testify/require"
)

type questionsAnswer struct {
	CanAsk    bool              `json:"canAsk"`
	Questions []segmentQuestion `json:"questions"`
}

func newQuestionFixture(t *testing.T, role string) taskFixture {
	t.Helper()
	t.Setenv("LOCAL_AUTUMN_FEATURES_ENABLED", "true")
	f := newTaskFixture(t, role)
	f.editor.queries = &issueSheetAPI{pool: f.scope.Pool}
	return f
}

func (f taskFixture) ask(t *testing.T, sourcePath, locale, keyID, text string) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(askSegmentQuestionInput{SourcePath: sourcePath, TargetLocale: locale, Text: text})
	require.NoError(t, err)
	return f.cat(http.MethodPost, "/segments/"+keyID+"/questions", string(body))
}

func (f taskFixture) questions(sourcePath, locale, keyID string) *httptest.ResponseRecorder {
	return f.cat(http.MethodGet, "/segments/"+keyID+"/questions?sourcePath="+url.QueryEscape(sourcePath)+"&targetLocale="+locale, "")
}

func decodeQuestions(t *testing.T, rec *httptest.ResponseRecorder) questionsAnswer {
	t.Helper()
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var out questionsAnswer
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
	return out
}

func TestVendorAsksAboutAStringOfTheirTask(t *testing.T) {
	f := newQuestionFixture(t, vendorRole)
	f.mustTask(t, taskSeed{})

	require.Equal(t, questionsAnswer{CanAsk: true, Questions: []segmentQuestion{}}, decodeQuestions(t, f.questions(f.path, "fr", f.keyID)))

	text := "Is this a greeting on the home page?\nOr the title of an email?"
	rec := f.ask(t, f.path, "fr", f.keyID, text)
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created struct {
		Question segmentQuestion `json:"question"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	require.Equal(t, text, created.Question.Text)
	require.Equal(t, "open", created.Question.Status)

	// To the team it is a query like any other.
	var title, description, issueType, template, locale, sourcePath, keyID, reporter string
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
        select title, description, issue_type, template_key, target_locale, source_path, translation_key_id::text, reporter_user_id::text
        from issue_sheet_issues where id = $1`, created.Question.ID).
		Scan(&title, &description, &issueType, &template, &locale, &sourcePath, &keyID, &reporter))
	require.Equal(t, "Is this a greeting on the home page?", title)
	require.Equal(t, text, description)
	require.Equal(t, []string{"context_request", "tpl_context_request", "fr", f.path, f.keyID, f.scope.UserID},
		[]string{issueType, template, locale, sourcePath, keyID, reporter})

	// An answer from someone with no name set must not give away their email address.
	other := f.mustOtherMember(t)
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into issue_sheet_comments (organization_id, project_id, issue_id, path, depth, author_user_id, author_kind, body)
        values ($1, $2, $3, 'a', 0, $4, 'user', 'The home page.'), ($1, $2, $3, 'b', 0, null, 'agent', 'Found in Home.tsx.')`,
		f.scope.OrganizationID, f.scope.ProjectID, created.Question.ID, other)
	require.NoError(t, err)
	rec = f.questions(f.path, "fr", f.keyID)
	require.NotContains(t, rec.Body.String(), "@example.test")
	list := decodeQuestions(t, rec).Questions
	require.Len(t, list, 1)
	require.Len(t, list[0].Answers, 2)
	byText := map[string]bool{}
	for _, answer := range list[0].Answers {
		byText[answer.Text] = answer.FromAgent
	}
	require.Equal(t, map[string]bool{"The home page.": false, "Found in Home.tsx.": true}, byText)
}

func TestVendorSeesOnlyTheirOwnQuestions(t *testing.T) {
	f := newQuestionFixture(t, vendorRole)
	f.mustTask(t, taskSeed{})
	other := f.mustOtherMember(t)
	insert := func(number int, locale, reporter string) {
		_, err := f.scope.Pool.Exec(t.Context(), `
            insert into issue_sheet_issues (identifier, number, organization_id, project_id, title, issue_type, status, target_locale, translation_key_id, reporter_user_id)
            values ('Q-' || $1::int, $1, $2, $3, 'Not for the vendor', 'context_request', 'open', $4, $5, $6)`,
			number, f.scope.OrganizationID, f.scope.ProjectID, locale, f.keyID, reporter)
		require.NoError(t, err)
	}
	insert(901, "fr", other)
	insert(902, "de", f.scope.UserID)
	require.Empty(t, decodeQuestions(t, f.questions(f.path, "fr", f.keyID)).Questions)
}

func TestVendorQuestionsAreHeldToTheTask(t *testing.T) {
	f := newQuestionFixture(t, vendorRole)

	// With no task they reach nothing.
	require.Equal(t, http.StatusNotFound, f.ask(t, f.path, "fr", f.keyID, "Why?").Code)

	taskID := f.mustTask(t, taskSeed{})
	for name, target := range map[string][3]string{
		"another file":     {f.otherPath, "fr", f.otherKey},
		"another language": {f.path, "de", f.keyID},
		"another file's string, named as this one": {f.path, "fr", f.otherKey},
	} {
		t.Run(name, func(t *testing.T) {
			require.Contains(t, []int{403, 404}, f.ask(t, target[0], target[1], target[2], "Why?").Code)
			require.Contains(t, []int{403, 404}, f.questions(target[0], target[1], target[2]).Code)
		})
	}

	_, err := f.scope.Pool.Exec(t.Context(), `update jobs set status = 'succeeded' where id = $1`, taskID)
	require.NoError(t, err)
	require.Equal(t, http.StatusNotFound, f.ask(t, f.path, "fr", f.keyID, "Why?").Code)
	require.Equal(t, http.StatusNotFound, f.questions(f.path, "fr", f.keyID).Code)

	var count int
	require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `select count(*) from issue_sheet_issues where project_id = $1`, f.scope.ProjectID).Scan(&count))
	require.Zero(t, count)
}

func TestQuestionsNeedThePlanAndText(t *testing.T) {
	f := newQuestionFixture(t, vendorRole)
	f.mustTask(t, taskSeed{})
	require.Equal(t, http.StatusBadRequest, f.ask(t, f.path, "fr", f.keyID, "  \n ").Code)
	require.Equal(t, http.StatusBadRequest, f.ask(t, f.path, "fr", f.keyID, strings.Repeat("a", segmentQuestionMaxBytes+1)).Code)

	t.Setenv("LOCAL_AUTUMN_FEATURES_ENABLED", "")
	require.False(t, decodeQuestions(t, f.questions(f.path, "fr", f.keyID)).CanAsk)
	require.Equal(t, http.StatusForbidden, f.ask(t, f.path, "fr", f.keyID, "Why?").Code)
}

func TestSegmentQuestionTitle(t *testing.T) {
	require.Equal(t, "Which screen?", segmentQuestionTitle("Which screen?"))
	require.Equal(t, "Which screen?", segmentQuestionTitle("Which screen? \nI see two."))
	long := segmentQuestionTitle(strings.Repeat("ü", 300))
	require.Len(t, []rune(long), segmentQuestionTitleRunes)
	require.True(t, strings.HasSuffix(long, "…"))
}

// askAndAnswer has the fixture's person ask a query about the string, and the author answer it.
func (f taskFixture) askAndAnswer(t *testing.T, author string) (queryID, replyID string) {
	t.Helper()
	rec := f.ask(t, f.path, "fr", f.keyID, "Is this a greeting?")
	require.Equal(t, http.StatusCreated, rec.Code, rec.Body.String())
	var created struct {
		Question segmentQuestion `json:"question"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &created))
	return created.Question.ID, f.answer(t, created.Question.ID, author)
}

func (f taskFixture) answer(t *testing.T, queryID, author string) string {
	t.Helper()
	id, err := queries.Rules{Pool: f.scope.Pool}.AddReply(t.Context(),
		queries.Actor{UserID: author, OrganizationID: f.scope.OrganizationID, Role: "admin"},
		f.scope.ProjectID, queryID, queries.NewReply{Body: "Yes, on the **home** page."})
	require.NoError(t, err)
	return id
}

// notifications is what the fixture's person, in the role, reads in their Inbox.
func (f taskFixture) notifications(t *testing.T, role string) (list []map[string]any, body string) {
	t.Helper()
	api := &notificationsAPI{pool: f.scope.Pool, membership: f.scope.Membership(role)}
	actor, err := api.actor(t.Context(), AuthClaims{UserID: f.scope.WorkOSUserID}, f.scope.Slug)
	require.NoError(t, err)
	value, _, err := api.listNotificationsHandler(httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil), actor)
	require.NoError(t, err)
	encoded, err := json.Marshal(value)
	require.NoError(t, err)
	var out struct {
		Notifications []map[string]any `json:"notifications"`
	}
	require.NoError(t, json.Unmarshal(encoded, &out))
	return out.Notifications, string(encoded)
}

func TestVendorIsToldOfAnAnswer(t *testing.T) {
	f := newQuestionFixture(t, vendorRole)
	taskID := f.mustTask(t, taskSeed{})
	other := f.mustOtherMember(t)
	queryID, replyID := f.askAndAnswer(t, other)

	list, body := f.notifications(t, "reviewer")
	require.Len(t, list, 1)
	require.Equal(t, "query_answered", list[0]["type"])
	require.Equal(t, taskID, list[0]["jobId"])
	require.Nil(t, list[0]["issueId"])
	require.Equal(t, map[string]any{
		"issueTitle": "Is this a greeting?", "projectId": f.scope.ProjectID, "queryId": queryID,
		"commentId": replyID, "commentExcerpt": "Yes, on the home page.",
		"translationKeyId": f.keyID, "targetLocale": "fr",
	}, list[0]["payload"])
	require.NotContains(t, body, "@example.test", "a member's email address")

	// Each answer is its own update.
	f.answer(t, queryID, other)
	list, _ = f.notifications(t, "reviewer")
	require.Len(t, list, 2)
}

// The team can turn a vendor's question into one for all languages. They still read it and its
// answers on their own string.
func TestVendorKeepsAQuestionMadeForAllLanguages(t *testing.T) {
	f := newQuestionFixture(t, vendorRole)
	taskID := f.mustTask(t, taskSeed{})
	other := f.mustOtherMember(t)
	queryID, _ := f.askAndAnswer(t, other)
	_, err := f.scope.Pool.Exec(t.Context(), `update issue_sheet_issues set target_locale = null where id = $1`, queryID)
	require.NoError(t, err)

	f.answer(t, queryID, other)
	list, _ := f.notifications(t, "reviewer")
	require.Len(t, list, 2)
	for _, told := range list {
		require.Equal(t, taskID, told["jobId"])
		require.Equal(t, "fr", told["payload"].(map[string]any)["targetLocale"], "the language of their task")
	}
	questions := decodeQuestions(t, f.questions(f.path, "fr", f.keyID)).Questions
	require.Len(t, questions, 1)
	require.Len(t, questions[0].Answers, 2)
}

// An update names its task as it is now, not as it was when the update was sent.
func TestUpdatesCarryTheirTask(t *testing.T) {
	f := newQuestionFixture(t, vendorRole)
	taskID := f.mustTask(t, taskSeed{})
	f.askAndAnswer(t, f.mustOtherMember(t))
	task := func() any {
		list, _ := f.notifications(t, "reviewer")
		require.Len(t, list, 1)
		require.Nil(t, list[0]["needsFix"], "only a string that was sent back can need a fix")
		return list[0]["task"]
	}
	require.Equal(t, map[string]any{
		"title": nil, "status": "waiting_for_review", "dueAt": nil, "targetLocales": []any{"fr"}, "isReaders": true,
	}, task())

	_, err := f.scope.Pool.Exec(t.Context(), `
        update jobs set status = 'succeeded', due_at = '2026-12-24T09:00:00Z',
            input_payload = jsonb_set(input_payload, '{metadata}', '{"title":" Proofread checkout.json "}')
        where id = $1`, taskID)
	require.NoError(t, err)
	require.Equal(t, map[string]any{
		"title": "Proofread checkout.json", "status": "succeeded", "dueAt": "2026-12-24T09:00:00Z", "targetLocales": []any{"fr"}, "isReaders": true,
	}, task())
}

// A string sent back asks for a fix until its translation changes.
func TestASentBackStringSaysWhetherItNeedsAFix(t *testing.T) {
	f := newTaskFixture(t, vendorRole)
	f.mustTask(t, taskSeed{step: "edit"})
	f.mustTranslationBy(t, f.keyID, f.scope.UserID)
	_, err := f.scope.Pool.Exec(t.Context(), `
        insert into issue_notifications (organization_id, project_id, job_id, recipient_user_id, type, payload, dedupe_key)
        select organization_id, project_id, id, owner_user_id, 'sent_back',
            jsonb_build_object('issueTitle', 'cta', 'translationKeyId', $2::text, 'targetLocale', 'fr'), $2::text
        from jobs where project_id = $1`, f.scope.ProjectID, f.keyID)
	require.NoError(t, err)
	for status, needsFix := range map[string]bool{"rejected": true, "needs_review": false, "approved": false} {
		_, err := f.scope.Pool.Exec(t.Context(), `update project_translations set status = $2::project_translation_status where translation_key_id = $1`, f.keyID, status)
		require.NoError(t, err)
		list, _ := f.notifications(t, "reviewer")
		require.Len(t, list, 1)
		require.Equal(t, needsFix, list[0]["needsFix"], status)

		api := &notificationsAPI{pool: f.scope.Pool, membership: f.scope.Membership("reviewer")}
		one, err := api.loadOwnedNotification(t.Context(), notificationsActor{userID: f.scope.UserID, organizationID: f.scope.OrganizationID, role: "reviewer", vendor: true}, list[0]["id"].(string))
		require.NoError(t, err)
		require.Equal(t, &needsFix, one["needsFix"], status)
	}
}

func TestVendorIsNotToldOfAnAnswer(t *testing.T) {
	count := func(t *testing.T, f taskFixture) (n int) {
		require.NoError(t, f.scope.Pool.QueryRow(t.Context(), `
            select count(*) from issue_notifications where organization_id = $1 and type = 'query_answered'`,
			f.scope.OrganizationID).Scan(&n))
		return n
	}
	for name, change := range map[string]string{
		"the task has ended":         `update jobs set status = 'succeeded' where project_id = $1`,
		"the task is someone else's": `update jobs set owner_user_id = null where project_id = $1`,
		"the task lost the language": `update jobs set input_payload = jsonb_set(input_payload, '{targetLocales}', '["de"]') where project_id = $1`,
		"they left the workspace": `update organization_memberships set workos_membership_id = ''
            where user_id = (select reporter_user_id from issue_sheet_issues where project_id = $1)`,
	} {
		t.Run(name, func(t *testing.T) {
			f := newQuestionFixture(t, vendorRole)
			f.mustTask(t, taskSeed{})
			other := f.mustOtherMember(t)
			queryID, _ := f.askAndAnswer(t, other)
			require.Equal(t, 1, count(t, f))
			_, err := f.scope.Pool.Exec(t.Context(), change, f.scope.ProjectID)
			require.NoError(t, err)
			f.answer(t, queryID, other)
			require.Equal(t, 1, count(t, f))
		})
	}

	t.Run("they wrote the reply", func(t *testing.T) {
		f := newQuestionFixture(t, vendorRole)
		f.mustTask(t, taskSeed{})
		f.askAndAnswer(t, f.scope.UserID)
		require.Zero(t, count(t, f))
	})

	t.Run("someone on the project's team gets the usual notification", func(t *testing.T) {
		f := newQuestionFixture(t, "admin")
		other := f.mustOtherMember(t)
		f.askAndAnswer(t, other)
		require.Zero(t, count(t, f))
		list, _ := f.notifications(t, "admin")
		require.Len(t, list, 1)
		require.Equal(t, "comment", list[0]["type"])
	})
}
