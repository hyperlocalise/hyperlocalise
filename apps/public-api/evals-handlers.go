package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/jackc/pgx/v5/pgxpool"
)

// /v1/evals: compares two models or prompts on a project's own approved translations, as the Evals
// page does. The rules are internal/evals', shared with go-svc, and apps/eval-lambda does the work.
// An eval is a run there; its test set and versions are made on the way.

const (
	// evalsFlag is the WorkOS flag that turns evals on for a workspace. Only starting one checks it.
	evalsFlag = "workspace-evals"
	// evalMaxBodyBytes fits four texts of 20,000 characters in any script.
	evalMaxBodyBytes = 512 << 10
	// evalStartTimeout is how long sampling a test set and queueing the run may take.
	evalStartTimeout = 45 * time.Second
)

// flagChecker reports whether a WorkOS flag is on. The ids are WorkOS'.
type flagChecker interface {
	Enabled(ctx context.Context, workosOrganizationID, workosUserID, slug string) (bool, error)
}

type evalRoutes struct {
	pool    *pgxpool.Pool
	service *evals.Service
	flags   flagChecker
}

// withEvals serves evals. Without a queue they can be read, not started.
func withEvals(pool *pgxpool.Pool, queue evals.Publisher, flags flagChecker) handlerOption {
	return func(s *apiServer) {
		s.evals = &evalRoutes{pool: pool, service: &evals.Service{DB: pool, Queue: queue}, flags: flags}
	}
}

// evalVersion is one side of an eval, as it is sent and answered. A null prompt is the prompt of
// file translation jobs.
type evalVersion struct {
	Name         *string `json:"name"`
	Model        string  `json:"model"`
	Prompt       *string `json:"prompt"`
	Instructions *string `json:"instructions"`
	ExampleCount int     `json:"exampleCount"`
}

func (v evalVersion) toVersion() evals.NewVersion {
	version := evals.NewVersion{Name: v.Model, Model: v.Model, ExampleCount: v.ExampleCount}
	if v.Name != nil {
		version.Name = *v.Name
	}
	if v.Prompt != nil {
		version.BasePrompt = *v.Prompt
	}
	if v.Instructions != nil {
		version.Instructions = *v.Instructions
	}
	return version
}

func toEvalVersion(version evals.SavedVersion) evalVersion {
	answer := evalVersion{Name: &version.Name, Model: version.Model, Prompt: version.BasePrompt, ExampleCount: version.ExampleCount}
	if version.Instructions != "" {
		answer.Instructions = &version.Instructions
	}
	return answer
}

type evalCreate struct {
	ProjectID    *string      `json:"projectId"`
	TargetLocale *string      `json:"targetLocale"`
	Size         *int         `json:"size"`
	TestSetID    *string      `json:"testSetId"`
	Baseline     *evalVersion `json:"baseline"`
	Candidate    *evalVersion `json:"candidate"`
	JudgeModel   *string      `json:"judgeModel"`
}

// comparison checks what internal/evals can't: which fields go together.
func (body evalCreate) comparison(now time.Time) (evals.Comparison, string) {
	if body.Baseline == nil || body.Candidate == nil {
		return evals.Comparison{}, "Send both baseline and candidate"
	}
	in := evals.Comparison{Baseline: body.Baseline.toVersion(), Candidate: body.Candidate.toVersion()}
	if body.Candidate.Name == nil && in.Candidate.Name == in.Baseline.Name {
		in.Candidate.Name += " (candidate)"
	}
	if body.JudgeModel != nil {
		in.JudgeModel = *body.JudgeModel
	}
	if body.TestSetID != nil {
		if body.ProjectID != nil || body.TargetLocale != nil || body.Size != nil {
			return evals.Comparison{}, "Send either testSetId, or projectId and targetLocale"
		}
		if in.TestSetID = strings.TrimSpace(*body.TestSetID); in.TestSetID == "" {
			return evals.Comparison{}, "testSetId is empty"
		}
		return in, ""
	}
	if body.ProjectID == nil || body.TargetLocale == nil {
		return evals.Comparison{}, "Send projectId and targetLocale, or a testSetId"
	}
	in.TestSet = evals.NewTestSet{
		ProjectID: *body.ProjectID, TargetLocale: *body.TargetLocale, Size: body.Size,
		Name: fmt.Sprintf("API %s %s", *body.TargetLocale, now.UTC().Format("2006-01-02 15:04")),
	}
	return in, ""
}

type evalAnswer struct {
	ID           string      `json:"id"`
	ProjectID    string      `json:"projectId"`
	TestSetID    string      `json:"testSetId"`
	SourceLocale string      `json:"sourceLocale"`
	TargetLocale string      `json:"targetLocale"`
	StringCount  int         `json:"stringCount"`
	Baseline     evalVersion `json:"baseline"`
	Candidate    evalVersion `json:"candidate"`
	JudgeModel   string      `json:"judgeModel"`
	Status       string      `json:"status"`
	FailureCode  *string     `json:"failureCode"`
	CallLimit    int         `json:"callLimit"`
	CallsUsed    int         `json:"callsUsed"`
	// Result is null until the eval is done.
	Result      json.RawMessage `json:"result"`
	CreatedAt   time.Time       `json:"createdAt"`
	CompletedAt *time.Time      `json:"completedAt"`
}

// evalString is one string of an eval with both translations.
type evalString struct {
	ID         string `json:"id"`
	Key        string `json:"key"`
	SourceText string `json:"sourceText"`
	Approved   string `json:"approvedTranslation"`
	// ApprovedFromAI means that the approved translation is an AI draft nobody changed.
	ApprovedFromAI bool    `json:"approvedFromAI"`
	Winner         *string `json:"winner"`
	DecidedBy      *string `json:"decidedBy"`
	// Problem and Reason say what the judge found wrong with the losing translation.
	Problem *string `json:"problem"`
	Reason  *string `json:"reason"`
	// The answers are null while the string hasn't been compared, or if a model gave none.
	Baseline    json.RawMessage `json:"baseline"`
	Candidate   json.RawMessage `json:"candidate"`
	FailureCode *string         `json:"failureCode"`
}

// answers names the versions and test sets of runs, in the same order.
func (e *evalRoutes) answers(ctx context.Context, organizationID string, runs []evals.Run) ([]evalAnswer, error) {
	versions, sets, err := e.service.RunParts(ctx, organizationID, runs)
	if err != nil {
		return nil, err
	}
	versionByID := make(map[string]evalVersion, len(versions))
	for _, version := range versions {
		versionByID[version.ID] = toEvalVersion(version)
	}
	setByID := make(map[string]evals.TestSet, len(sets))
	for _, set := range sets {
		setByID[set.ID] = set
	}
	items := make([]evalAnswer, len(runs))
	for i, run := range runs {
		set := setByID[run.TestSetID]
		items[i] = evalAnswer{
			ID: run.ID, ProjectID: run.ProjectID, TestSetID: run.TestSetID,
			SourceLocale: set.SourceLocale, TargetLocale: set.TargetLocale, StringCount: set.StringCount,
			Baseline: versionByID[run.BaselineVersionID], Candidate: versionByID[run.CandidateVersionID],
			JudgeModel: run.JudgeModel, Status: run.Status, FailureCode: run.FailureCode,
			CallLimit: run.CallLimit, CallsUsed: run.CallsUsed, Result: run.Summary,
			CreatedAt: run.CreatedAt, CompletedAt: run.CompletedAt,
		}
	}
	return items, nil
}

func (e *evalRoutes) answer(ctx context.Context, organizationID string, run evals.Run) (evalAnswer, error) {
	items, err := e.answers(ctx, organizationID, []evals.Run{run})
	if err != nil {
		return evalAnswer{}, err
	}
	return items[0], nil
}

// enabled reads the flag for the token's workspace and owner.
func (e *evalRoutes) enabled(ctx context.Context, p principal) (bool, error) {
	var organizationID, userID string
	if err := e.pool.QueryRow(ctx, `
        select o.workos_organization_id, u.workos_user_id from organizations o, users u
        where o.id = $1 and u.id = $2`, p.OrganizationID, p.UserID).Scan(&organizationID, &userID); err != nil {
		return false, err
	}
	return e.flags.Enabled(ctx, organizationID, userID, evalsFlag)
}

func (s apiServer) authenticateEvals(w http.ResponseWriter, r *http.Request, permission string) (principal, bool) {
	p, ok := s.authenticate(w, r, permission)
	if ok && s.evals == nil {
		writeError(w, http.StatusServiceUnavailable, "evals_unavailable", "Evals are not available right now")
		return principal{}, false
	}
	return p, ok
}

// evalErrorCodes are the names this API gives to internal/evals' refusals; the others keep theirs.
var evalErrorCodes = map[string]string{
	evals.CodeRunNotFound: "eval_not_found",
	evals.CodeRunEnded:    "eval_ended",
	evals.CodeTooManyRuns: "too_many_evals",
}

func writeEvalError(w http.ResponseWriter, err error, operation string) {
	if refusal, ok := errors.AsType[*evals.Refusal](err); ok {
		code := refusal.Code
		if name, ok := evalErrorCodes[code]; ok {
			code = name
		}
		writeError(w, refusal.Status, code, refusal.Message)
		return
	}
	logRequestFailure(w, "public_api_evals_failed", operation, err)
	writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Evals are temporarily unavailable")
}

func (s apiServer) evalList(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet, http.MethodPost) {
		return
	}
	if r.Method == http.MethodPost {
		s.startEval(w, r)
		return
	}
	p, ok := s.authenticateEvals(w, r, "evals:read")
	if !ok {
		return
	}
	page, ok := parsePagination(w, r.URL.Query(), 50)
	if !ok {
		return
	}
	runs, total, err := s.evals.service.Runs(r.Context(), p.OrganizationID, evals.RunFilter{
		ProjectID: strings.TrimSpace(r.URL.Query().Get("projectId")), Limit: page.Limit, Offset: page.Offset,
	})
	if err != nil {
		writeEvalError(w, err, "list evals")
		return
	}
	items, err := s.evals.answers(r.Context(), p.OrganizationID, runs)
	if err != nil {
		writeEvalError(w, err, "list evals")
		return
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		Evals      []evalAnswer `json:"evals"`
		Pagination pagination   `json:"pagination"`
	}{items, page})
}

func (s apiServer) startEval(w http.ResponseWriter, r *http.Request) {
	p, ok := s.authenticateEvals(w, r, "evals:write")
	if !ok {
		return
	}
	var body evalCreate
	if !decodeJSONBodyLimit(w, r, &body, evalMaxBodyBytes) {
		return
	}
	in, problem := body.comparison(time.Now())
	if problem != "" {
		writeError(w, http.StatusBadRequest, "invalid_body", problem)
		return
	}
	enabled, err := s.evals.enabled(r.Context(), p)
	if err != nil {
		writeEvalError(w, err, "read evals flag")
		return
	}
	if !enabled {
		writeError(w, http.StatusForbidden, "feature_unavailable", "Evals are not enabled for this workspace")
		return
	}
	extendWriteDeadline(w, evalStartTimeout)
	run, err := s.evals.service.Compare(r.Context(), p.OrganizationID, p.UserID, in)
	if err != nil {
		writeEvalError(w, err, "start eval")
		return
	}
	s.writeEval(w, r, p, run, http.StatusAccepted)
}

func (s apiServer) writeEval(w http.ResponseWriter, r *http.Request, p principal, run evals.Run, status int) {
	item, err := s.evals.answer(r.Context(), p.OrganizationID, run)
	if err != nil {
		writeEvalError(w, err, "read eval")
		return
	}
	writeJSON(w, status, struct {
		Eval evalAnswer `json:"eval"`
	}{item})
}

func (s apiServer) evalDetail(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	p, ok := s.authenticateEvals(w, r, "evals:read")
	if !ok {
		return
	}
	run, err := s.evals.service.Run(r.Context(), p.OrganizationID, r.PathValue("evalId"))
	if err != nil {
		writeEvalError(w, err, "read eval")
		return
	}
	item, err := s.evals.answer(r.Context(), p.OrganizationID, run)
	if err != nil {
		writeEvalError(w, err, "read eval")
		return
	}
	check, err := evals.LoadJudgeCheck(r.Context(), s.evals.pool, run.ID)
	if err != nil {
		writeEvalError(w, err, "check judge")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Eval       evalAnswer       `json:"eval"`
		JudgeCheck evals.JudgeCheck `json:"judgeCheck"`
	}{item, check})
}

func (s apiServer) evalResults(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodGet) {
		return
	}
	p, ok := s.authenticateEvals(w, r, "evals:read")
	if !ok {
		return
	}
	page, ok := parsePagination(w, r.URL.Query(), 50)
	if !ok {
		return
	}
	results, total, err := s.evals.service.Results(r.Context(), p.OrganizationID, r.PathValue("evalId"),
		evals.ResultFilter{Winner: r.URL.Query().Get("winner"), Limit: page.Limit, Offset: page.Offset})
	if err != nil {
		writeEvalError(w, err, "read eval results")
		return
	}
	items := make([]evalString, len(results))
	for i, result := range results {
		items[i] = evalString{
			ID: result.StringID, Key: result.Key, SourceText: result.SourceText, Approved: result.ReferenceText, ApprovedFromAI: result.ReferenceFromAI,
			Winner: result.Winner, DecidedBy: result.DecidedBy, Problem: result.Problem, Reason: result.Reason, Baseline: result.Baseline, Candidate: result.Candidate,
			FailureCode: result.FailureCode,
		}
	}
	page.Total = total
	writeJSON(w, http.StatusOK, struct {
		Results    []evalString `json:"results"`
		Pagination pagination   `json:"pagination"`
	}{items, page})
}

func (s apiServer) evalCancel(w http.ResponseWriter, r *http.Request) {
	if !allowMethods(w, r, http.MethodPost) {
		return
	}
	p, ok := s.authenticateEvals(w, r, "evals:write")
	if !ok {
		return
	}
	run, err := s.evals.service.CancelRun(r.Context(), p.OrganizationID, r.PathValue("evalId"))
	if err != nil {
		writeEvalError(w, err, "cancel eval")
		return
	}
	s.writeEval(w, r, p, run, http.StatusOK)
}
