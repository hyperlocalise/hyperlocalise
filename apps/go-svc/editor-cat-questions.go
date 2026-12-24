package main

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	segmentQuestionMaxBytes   = 16384
	segmentQuestionTitleRunes = 120
	segmentQuestionLimit      = 50
)

// segmentQuestion is a query the person asked about one string, with the replies to it.
//
// Everyone here reads only the queries they asked themselves: a vendor may not open Queries, and
// this is their only way to ask one and to read what came back.
type segmentQuestion struct {
	ID         string                  `json:"id"`
	Identifier string                  `json:"identifier"`
	Text       string                  `json:"text"`
	Status     string                  `json:"status"`
	CreatedAt  string                  `json:"createdAt"`
	Answers    []segmentQuestionAnswer `json:"answers"`
}

type segmentQuestionAnswer struct {
	ID        string  `json:"id"`
	Author    *string `json:"author"`
	FromAgent bool    `json:"fromAgent"`
	Text      string  `json:"text"`
	CreatedAt string  `json:"createdAt"`
}

type askSegmentQuestionInput struct {
	SourcePath   string `json:"sourcePath"`
	TargetLocale string `json:"targetLocale"`
	Text         string `json:"text"`
}

// queriesActor is the same person as the queries routes know them.
func queriesActor(actor editorCatActor) issueSheetActor {
	return issueSheetActor{
		userID: actor.UserID, organizationID: actor.OrganizationID,
		organizationSlug: actor.OrganizationSlug, role: actor.Role,
	}
}

func (api *editorCatAPI) canAskQuestion(ctx context.Context, actor editorCatActor, targetLocale string) bool {
	return api.queries != nil && queriesActor(actor).canMutateIssues() && actor.CanEditLocale(targetLocale) &&
		api.queries.queriesBoardEnabled(ctx, actor.OrganizationID)
}

func (api *editorCatAPI) listSegmentQuestions(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	query := r.URL.Query()
	sourcePath, err := requireEditorCatQuery(query, "sourcePath", 2048)
	if err != nil {
		return nil, 0, err
	}
	targetLocale, err := requireEditorCatQuery(query, "targetLocale", 32)
	if err != nil {
		return nil, 0, err
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, sourcePath, r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	canAsk := api.canAskQuestion(r.Context(), actor, targetLocale)
	questions := []segmentQuestion{}
	if canAsk {
		if questions, err = api.loadOwnQuestions(r.Context(), actor, project.ID, keyID, targetLocale); err != nil {
			return nil, 0, err
		}
	}
	return map[string]any{"questions": questions, "canAsk": canAsk}, 200, nil
}

func (api *editorCatAPI) askSegmentQuestion(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body askSegmentQuestionInput
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	ctx := r.Context()
	targetLocale := trimEditorCat(body.TargetLocale)
	if !api.canAskQuestion(ctx, actor, targetLocale) {
		return nil, 0, editorCatFailure(403, "forbidden", "You cannot ask a question here")
	}
	text := strings.TrimSpace(body.Text)
	if text == "" || len(text) > segmentQuestionMaxBytes {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	keyID, err := api.RequireTranslationKey(r, actor, project, trimEditorCat(body.SourcePath), r.PathValue("externalStringId"))
	if err != nil {
		return nil, 0, err
	}
	// The string's own file: someone on the project's team may be looking at all files at once.
	var sourcePath string
	if err := api.Pool.QueryRow(ctx, `
        select f.source_path from project_translation_keys k
        join repository_source_files f on f.id = k.repository_source_file_id
        where k.id = $1 and k.project_id = $2`, keyID, project.ID).Scan(&sourcePath); err != nil {
		return nil, 0, err
	}
	title := segmentQuestionTitle(text)
	issueType, template, linkKind, priority := "context_request", "tpl_context_request", "content_editor_segment", "P2"
	input := createIssueBody{
		Title: title, IssueType: &issueType, TemplateKey: &template, LinkKind: &linkKind, Priority: &priority,
		TargetLocale: &targetLocale, SourcePath: &sourcePath, SegmentID: &keyID, TranslationKeyID: &keyID,
	}
	if title != text {
		input.Description = &text
	}
	// The access above is stricter than a grant: the string is in the person's reach and they may
	// edit its language, so the query's project carries no grant to check again.
	created, err := api.queries.createIssueFrom(ctx, queriesActor(actor), issueSheetProject{ID: project.ID}, r, input)
	if err != nil {
		var failure *issueSheetError
		if errors.As(err, &failure) {
			return nil, 0, editorCatFailure(failure.status, failure.code, failure.message)
		}
		return nil, 0, err
	}
	createdID, _ := created["id"].(string)
	questions, err := api.loadOwnQuestions(ctx, actor, project.ID, keyID, targetLocale)
	if err != nil {
		return nil, 0, err
	}
	for _, question := range questions {
		if question.ID == createdID {
			return map[string]any{"question": question}, 201, nil
		}
	}
	return nil, 0, errors.New("the question was saved but not found")
}

// segmentQuestionTitle is what the team reads in the list of queries: the question's first line,
// cut when it is long. The whole question is then in the query's description.
func segmentQuestionTitle(text string) string {
	line, _, _ := strings.Cut(text, "\n")
	line = strings.TrimSpace(line)
	if utf8.RuneCountInString(line) <= segmentQuestionTitleRunes {
		return line
	}
	return strings.TrimSpace(string([]rune(line)[:segmentQuestionTitleRunes-1])) + "…"
}

// loadOwnQuestions reads the queries the person asked about a string in a language, newest first,
// each with its replies, oldest first.
func (api *editorCatAPI) loadOwnQuestions(ctx context.Context, actor editorCatActor, projectID, keyID, targetLocale string) ([]segmentQuestion, error) {
	rows, err := api.Pool.Query(ctx, `
        select id::text, identifier, title, description, status, created_at
        from issue_sheet_issues
        where organization_id = $1 and project_id = $2 and translation_key_id = $3
          and target_locale = $4 and reporter_user_id = $5
        order by created_at desc, id
        limit $6`, actor.OrganizationID, projectID, keyID, targetLocale, actor.UserID, segmentQuestionLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	questions := []segmentQuestion{}
	ids := []string{}
	index := map[string]int{}
	for rows.Next() {
		question := segmentQuestion{Answers: []segmentQuestionAnswer{}}
		var title, description string
		var created time.Time
		if err := rows.Scan(&question.ID, &question.Identifier, &title, &description, &question.Status, &created); err != nil {
			return nil, err
		}
		question.Text = title
		if strings.TrimSpace(description) != "" {
			question.Text = description
		}
		question.CreatedAt = formatGlossaryTime(created)
		index[question.ID] = len(questions)
		ids = append(ids, question.ID)
		questions = append(questions, question)
	}
	if err := rows.Err(); err != nil || len(ids) == 0 {
		return questions, err
	}
	rows.Close()

	answers, err := api.Pool.Query(ctx, `
        select c.id::text, c.issue_id::text, c.body, c.author_kind, c.created_at, u.first_name, u.last_name, u.email
        from issue_sheet_comments c
        left join users u on u.id = c.author_user_id
        where c.organization_id = $1 and c.project_id = $2 and c.issue_id::text = any($3)
        order by c.created_at, c.id`, actor.OrganizationID, projectID, ids)
	if err != nil {
		return nil, err
	}
	defer answers.Close()
	for answers.Next() {
		var answer segmentQuestionAnswer
		var issueID, authorKind string
		var created time.Time
		var first, last, email *string
		if err := answers.Scan(&answer.ID, &issueID, &answer.Text, &authorKind, &created, &first, &last, &email); err != nil {
			return nil, err
		}
		if actor.TaskScope != nil {
			// Names only: a member's email address is not for someone here through a task.
			email = nil
		}
		answer.FromAgent = authorKind == commentAuthorAgent
		if answer.FromAgent {
			name := agentDisplayName
			answer.Author = &name
		} else {
			answer.Author = formatEditorCatAuthor(first, last, email)
		}
		answer.CreatedAt = formatGlossaryTime(created)
		position := index[issueID]
		questions[position].Answers = append(questions[position].Answers, answer)
	}
	return questions, answers.Err()
}
