package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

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
