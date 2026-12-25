package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/jackc/pgx/v5"
)

const (
	evalNameMaxLength = 120
	// evalPromptMaxLength is the most characters of a base prompt or of instructions.
	evalPromptMaxLength = 20_000
	evalModelMaxLength  = 120
	evalListLimit       = 100
	evalResultsLimit    = 50
	evalResultsMaxLimit = 200
	evalBlindPairs      = 20
	// evalMaxWorkingRuns is how many runs a workspace may have at once.
	evalMaxWorkingRuns = 3
	evalPublishTimeout = 10 * time.Second
)

// evalModelPattern is an AI Gateway model name, such as "openai/gpt-6-luna".
var evalModelPattern = regexp.MustCompile(`^[a-z0-9-]+/[a-z0-9][a-z0-9._-]*$`)

// evalAPI compares models and prompts on a project's own approved translations. The work itself is
// apps/eval-lambda's.
type evalAPI struct {
	pool  dictionaryPool
	queue evalPublisher
}

func (api *evalAPI) register(mux *http.ServeMux, verifier SessionVerifier, h *handler) {
	base := orgRoutePrefix + "/evals"
	// Test sets hold any project's text, so only those who may see every project use evals.
	allow := func(actor workspaceActor) bool { return actor.orgWideProjectAccess() }
	route := func(pattern string, fn func(*http.Request, workspaceActor) (any, int, error)) {
		method, path, _ := strings.Cut(pattern, " ")
		registerAuthenticated(mux, verifier, method+" "+base+path, h.workspaceHandle(
			"Only admins and localization managers can use evals", allow, func(r *http.Request, actor workspaceActor) (any, int, error) {
				if err := h.workspace.requireFlag(r.Context(), actor, workspaceEvalsFlag, "Evals are not enabled for this workspace"); err != nil {
					return nil, 0, err
				}
				return fn(r, actor)
			}))
	}
	route("GET /test-sets", api.listTestSets)
	route("POST /test-sets", api.createTestSet)
	route("GET /versions", api.listVersions)
	route("POST /versions", api.createVersion)
	route("GET /runs", api.listRuns)
	route("POST /runs", api.createRun)
	route("GET /runs/{runId}", api.getRun)
	route("POST /runs/{runId}/cancel", api.cancelRun)
	route("GET /runs/{runId}/results", api.listResults)
	route("GET /runs/{runId}/blind-pairs", api.listBlindPairs)
	route("PUT /runs/{runId}/choices/{stringId}", api.saveChoice)
}

func evalInvalid(code, message string) error { return workspaceFailure(400, code, message) }

func evalNotFound(code, message string) error { return workspaceFailure(404, code, message) }

// evalID reads an id from a path or body; one that is no id names nothing.
func evalID(value, code, message string) (string, error) {
	id, err := uuid.Parse(value)
	if err != nil {
		return "", evalNotFound(code, message)
	}
	return id.String(), nil
}

func evalRunID(r *http.Request) (string, error) {
	return evalID(r.PathValue("runId"), "eval_run_not_found", "Eval run not found")
}

func evalName(value string) (string, error) {
	name := strings.TrimSpace(value)
	if name == "" || utf8.RuneCountInString(name) > evalNameMaxLength {
		return "", evalInvalid("invalid_name", "Give a name of at most "+strconv.Itoa(evalNameMaxLength)+" characters")
	}
	return name, nil
}

func evalModel(value string) (string, error) {
	model := strings.TrimSpace(value)
	if len(model) > evalModelMaxLength || !evalModelPattern.MatchString(model) {
		return "", evalInvalid("invalid_model", "Name the model as provider/model, such as openai/gpt-6-luna")
	}
	return model, nil
}

type evalTestSet struct {
	ID           string    `json:"id"`
	ProjectID    string    `json:"projectId"`
	ProjectName  string    `json:"projectName"`
	Name         string    `json:"name"`
	SourceLocale string    `json:"sourceLocale"`
	TargetLocale string    `json:"targetLocale"`
	StringCount  int       `json:"stringCount"`
	CreatedAt    time.Time `json:"createdAt"`
	// EstimatedCalls is how many model calls a run on this set needs at least.
	EstimatedCalls int `json:"estimatedCalls"`
}

// testSets gives the newest test sets, or those with the ids.
func (api *evalAPI) testSets(ctx context.Context, organizationID string, ids ...string) ([]evalTestSet, error) {
	rows, err := api.pool.Query(ctx, `
        select t.id::text, t.project_id, p.name, t.name, t.source_locale, t.target_locale, t.string_count, t.created_at
        from eval_test_sets t join projects p on p.id = t.project_id
        where t.organization_id = $1 and ($2::text[] is null or t.id = any($2::text[]::uuid[]))
        order by t.created_at desc, t.id limit $3`, organizationID, ids, evalListLimit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (evalTestSet, error) {
		var set evalTestSet
		err := row.Scan(&set.ID, &set.ProjectID, &set.ProjectName, &set.Name, &set.SourceLocale, &set.TargetLocale, &set.StringCount, &set.CreatedAt)
		set.EstimatedCalls = evals.EstimateCalls(set.StringCount)
		return set, err
	})
}

func (api *evalAPI) listTestSets(r *http.Request, actor workspaceActor) (any, int, error) {
	sets, err := api.testSets(r.Context(), actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"testSets": sets}, http.StatusOK, nil
}

func (api *evalAPI) createTestSet(r *http.Request, actor workspaceActor) (any, int, error) {
	var body struct {
		ProjectID    string `json:"projectId"`
		Name         string `json:"name"`
		TargetLocale string `json:"targetLocale"`
		Size         *int   `json:"size"`
	}
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	name, err := evalName(body.Name)
	if err != nil {
		return nil, 0, err
	}
	size := evals.DefaultTestStrings
	if body.Size != nil {
		size = *body.Size
	}
	if size < evals.MinTestStrings || size > evals.MaxTestStrings {
		return nil, 0, evalInvalid("invalid_size", "A test set has between "+strconv.Itoa(evals.MinTestStrings)+" and "+strconv.Itoa(evals.MaxTestStrings)+" strings")
	}
	var sourceLocale *string
	var targetLocales []string
	err = api.pool.QueryRow(r.Context(), `
        select source_locale, target_locales from projects
        where id = $1 and organization_id = $2 and source = 'native'`, body.ProjectID, actor.organizationID).Scan(&sourceLocale, &targetLocales)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, evalNotFound("project_not_found", "Project not found")
	}
	if err != nil {
		return nil, 0, err
	}
	if sourceLocale == nil || !slices.Contains(targetLocales, body.TargetLocale) {
		return nil, 0, evalInvalid("invalid_target_locale", "Choose one of the project's target languages")
	}
	id, _, err := evals.CreateTestSet(r.Context(), api.pool, evals.TestSetInput{
		OrganizationID: actor.organizationID, ProjectID: body.ProjectID, Name: name,
		SourceLocale: *sourceLocale, TargetLocale: body.TargetLocale, Size: size, UserID: actor.userID,
	})
	if errors.Is(err, evals.ErrTooFewStrings) {
		return nil, 0, workspaceFailure(409, "too_few_approved_translations",
			"People must have approved at least "+strconv.Itoa(evals.MinTestStrings)+" different strings in this language")
	}
	if err != nil {
		return nil, 0, err
	}
	sets, err := api.testSets(r.Context(), actor.organizationID, id)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"testSet": sets[0]}, http.StatusCreated, nil
}

type evalVersion struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Model string `json:"model"`
	// BasePrompt is null when the version uses the prompt of file translation jobs.
	BasePrompt   *string   `json:"basePrompt"`
	Instructions string    `json:"instructions"`
	ExampleCount int       `json:"exampleCount"`
	CreatedAt    time.Time `json:"createdAt"`
}

const evalVersionColumns = `id::text, name, model, base_prompt, instructions, example_count, created_at`

func scanEvalVersion(row pgx.CollectableRow) (evalVersion, error) {
	var version evalVersion
	err := row.Scan(&version.ID, &version.Name, &version.Model, &version.BasePrompt, &version.Instructions, &version.ExampleCount, &version.CreatedAt)
	return version, err
}

// versions gives the newest versions, or those with the ids.
func (api *evalAPI) versions(ctx context.Context, organizationID string, ids ...string) ([]evalVersion, error) {
	limit := max(evalListLimit, len(ids))
	rows, err := api.pool.Query(ctx, `
        select `+evalVersionColumns+` from eval_versions
        where organization_id = $1 and ($2::text[] is null or id = any($2::text[]::uuid[]))
        order by created_at desc, id limit $3`, organizationID, ids, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanEvalVersion)
}

func (api *evalAPI) listVersions(r *http.Request, actor workspaceActor) (any, int, error) {
	versions, err := api.versions(r.Context(), actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"versions": versions}, http.StatusOK, nil
}

// createVersion saves a version. Versions never change, so that a run's result keeps its meaning.
func (api *evalAPI) createVersion(r *http.Request, actor workspaceActor) (any, int, error) {
	var body struct {
		Name         string `json:"name"`
		Model        string `json:"model"`
		BasePrompt   string `json:"basePrompt"`
		Instructions string `json:"instructions"`
		ExampleCount int    `json:"exampleCount"`
	}
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	name, err := evalName(body.Name)
	if err != nil {
		return nil, 0, err
	}
	model, err := evalModel(body.Model)
	if err != nil {
		return nil, 0, err
	}
	basePrompt, instructions := strings.TrimSpace(body.BasePrompt), strings.TrimSpace(body.Instructions)
	if utf8.RuneCountInString(basePrompt) > evalPromptMaxLength || utf8.RuneCountInString(instructions) > evalPromptMaxLength {
		return nil, 0, evalInvalid("prompt_too_long", "A prompt has at most "+strconv.Itoa(evalPromptMaxLength)+" characters")
	}
	if body.ExampleCount < 0 || body.ExampleCount > evals.MaxExamples {
		return nil, 0, evalInvalid("invalid_example_count", "Send between 0 and "+strconv.Itoa(evals.MaxExamples)+" examples with a string")
	}
	rows, err := api.pool.Query(r.Context(), `
        insert into eval_versions (organization_id, name, model, base_prompt, instructions, example_count, created_by_user_id)
        values ($1, $2, $3, nullif($4, ''), $5, $6, $7) returning `+evalVersionColumns,
		actor.organizationID, name, model, basePrompt, instructions, body.ExampleCount, actor.userID)
	if err != nil {
		return nil, 0, err
	}
	version, err := pgx.CollectExactlyOneRow(rows, scanEvalVersion)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"version": version}, http.StatusCreated, nil
}

type evalRun struct {
	ID                 string          `json:"id"`
	ProjectID          string          `json:"projectId"`
	TestSetID          string          `json:"testSetId"`
	BaselineVersionID  string          `json:"baselineVersionId"`
	CandidateVersionID string          `json:"candidateVersionId"`
	JudgeModel         string          `json:"judgeModel"`
	Status             string          `json:"status"`
	FailureCode        *string         `json:"failureCode"`
	CallLimit          int             `json:"callLimit"`
	CallsUsed          int             `json:"callsUsed"`
	PromptVersion      string          `json:"promptVersion"`
	ChunksTotal        int             `json:"chunksTotal"`
	ChunksSettled      int             `json:"chunksSettled"`
	Summary            json.RawMessage `json:"summary"`
	CreatedAt          time.Time       `json:"createdAt"`
	CompletedAt        *time.Time      `json:"completedAt"`
}

func (api *evalAPI) runs(ctx context.Context, organizationID, id string) ([]evalRun, error) {
	rows, err := api.pool.Query(ctx, `
        select id::text, project_id, test_set_id::text, baseline_version_id::text, candidate_version_id::text, judge_model,
            status, failure_code, call_limit, calls_used, prompt_version, chunks_total, chunks_settled, summary, created_at, completed_at
        from eval_runs where organization_id = $1 and ($2 = '' or id = nullif($2, '')::uuid)
        order by created_at desc, id limit $3`, organizationID, id, evalListLimit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (evalRun, error) {
		var run evalRun
		var summary []byte
		err := row.Scan(&run.ID, &run.ProjectID, &run.TestSetID, &run.BaselineVersionID, &run.CandidateVersionID, &run.JudgeModel,
			&run.Status, &run.FailureCode, &run.CallLimit, &run.CallsUsed, &run.PromptVersion, &run.ChunksTotal, &run.ChunksSettled,
			&summary, &run.CreatedAt, &run.CompletedAt)
		run.Summary = summary
		return run, err
	})
}

func (api *evalAPI) run(ctx context.Context, organizationID, id string) (evalRun, error) {
	runs, err := api.runs(ctx, organizationID, id)
	if err != nil {
		return evalRun{}, err
	}
	if len(runs) == 0 {
		return evalRun{}, evalNotFound("eval_run_not_found", "Eval run not found")
	}
	return runs[0], nil
}

// runParts gives the versions and test sets that runs are about, however old they are, so that a page
// can name them.
func (api *evalAPI) runParts(ctx context.Context, organizationID string, runs []evalRun) ([]evalVersion, []evalTestSet, error) {
	if len(runs) == 0 {
		return []evalVersion{}, []evalTestSet{}, nil
	}
	versionIDs, setIDs := make([]string, 0, 2*len(runs)), make([]string, 0, len(runs))
	for _, run := range runs {
		versionIDs = append(versionIDs, run.BaselineVersionID, run.CandidateVersionID)
		setIDs = append(setIDs, run.TestSetID)
	}
	versions, err := api.versions(ctx, organizationID, versionIDs...)
	if err != nil {
		return nil, nil, err
	}
	sets, err := api.testSets(ctx, organizationID, setIDs...)
	return versions, sets, err
}

func (api *evalAPI) listRuns(r *http.Request, actor workspaceActor) (any, int, error) {
	runs, err := api.runs(r.Context(), actor.organizationID, "")
	if err != nil {
		return nil, 0, err
	}
	versions, sets, err := api.runParts(r.Context(), actor.organizationID, runs)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"runs": runs, "versions": versions, "testSets": sets}, http.StatusOK, nil
}

func (api *evalAPI) createRun(r *http.Request, actor workspaceActor) (any, int, error) {
	if api.queue == nil {
		return nil, 0, workspaceFailure(503, "evals_unavailable", "Evals are not available right now")
	}
	var body struct {
		TestSetID          string `json:"testSetId"`
		BaselineVersionID  string `json:"baselineVersionId"`
		CandidateVersionID string `json:"candidateVersionId"`
		JudgeModel         string `json:"judgeModel"`
		CallLimit          *int   `json:"callLimit"`
	}
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	testSetID, err := evalID(body.TestSetID, "eval_test_set_not_found", "Test set not found")
	if err != nil {
		return nil, 0, err
	}
	baselineID, err := evalID(body.BaselineVersionID, "eval_version_not_found", "Version not found")
	if err != nil {
		return nil, 0, err
	}
	candidateID, err := evalID(body.CandidateVersionID, "eval_version_not_found", "Version not found")
	if err != nil {
		return nil, 0, err
	}
	if baselineID == candidateID {
		return nil, 0, evalInvalid("same_version", "Choose two different versions")
	}
	sets, err := api.testSets(r.Context(), actor.organizationID, testSetID)
	if err != nil {
		return nil, 0, err
	}
	if len(sets) == 0 {
		return nil, 0, evalNotFound("eval_test_set_not_found", "Test set not found")
	}
	set := sets[0]
	models := map[string]string{}
	rows, err := api.pool.Query(r.Context(), `
        select id::text, model from eval_versions where organization_id = $1 and id = any($2::uuid[])`,
		actor.organizationID, []string{baselineID, candidateID})
	if err != nil {
		return nil, 0, err
	}
	var id, model string
	if _, err := pgx.ForEachRow(rows, []any{&id, &model}, func() error { models[id] = model; return nil }); err != nil {
		return nil, 0, err
	}
	if len(models) != 2 {
		return nil, 0, evalNotFound("eval_version_not_found", "Version not found")
	}

	judge := evals.DefaultJudge(models[baselineID], models[candidateID])
	if strings.TrimSpace(body.JudgeModel) != "" {
		if judge, err = evalModel(body.JudgeModel); err != nil {
			return nil, 0, err
		}
		if !evals.IndependentJudge(judge, models[baselineID], models[candidateID]) {
			return nil, 0, evalInvalid("judge_not_independent", "Choose a judge from another provider than both versions' models")
		}
	}
	// Twice the default leaves room for a version whose answers are often sent back.
	callLimit, highestLimit := evals.DefaultCallLimit(set.StringCount), 2*evals.DefaultCallLimit(set.StringCount)
	if body.CallLimit != nil {
		callLimit = *body.CallLimit
	}
	if callLimit < 1 || callLimit > highestLimit {
		return nil, 0, evalInvalid("invalid_call_limit", "The call limit for this test set is between 1 and "+strconv.Itoa(highestLimit))
	}

	disabledBy, err := aipolicy.Read(r.Context(), api.pool, actor.organizationID, set.ProjectID)
	if err != nil {
		return nil, 0, err
	}
	if disabledBy != aipolicy.On {
		return nil, 0, workspaceFailure(403, aipolicy.CodeDisabled, disabledBy.Message())
	}

	var runID string
	err = api.pool.QueryRow(r.Context(), `
        insert into eval_runs (organization_id, project_id, test_set_id, baseline_version_id, candidate_version_id, judge_model, call_limit, created_by_user_id)
        select $1, $2, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8
        where (select count(*) from eval_runs where organization_id = $1 and status in ('preparing', 'running')) < $9
        returning id::text`,
		actor.organizationID, set.ProjectID, testSetID, baselineID, candidateID, judge, callLimit, actor.userID, evalMaxWorkingRuns).Scan(&runID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, workspaceFailure(409, "too_many_eval_runs", "Wait for a running eval to finish, or cancel it")
	}
	if err != nil {
		return nil, 0, err
	}
	if err := api.startRun(r.Context(), runID); err != nil {
		return nil, 0, err
	}
	run, err := api.run(r.Context(), actor.organizationID, runID)
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"run": run}, http.StatusAccepted, nil
}

func (api *evalAPI) startRun(ctx context.Context, runID string) error {
	// A client that leaves must not leave a run behind that nobody works on.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), evalPublishTimeout)
	defer cancel()
	err := api.queue.Publish(ctx, evals.Message{Kind: evals.KindPrepare, RunID: runID})
	if err == nil {
		return nil
	}
	slog.WarnContext(ctx, "eval_run_start_failed", "run_id", runID, "error", err)
	if _, updateErr := api.pool.Exec(context.WithoutCancel(ctx), `
        update eval_runs set status = 'failed', failure_code = $2, completed_at = now()
        where id = $1 and status = 'preparing'`, runID, evals.CodeQueueUnavailable); updateErr != nil {
		return updateErr
	}
	return workspaceFailure(503, "eval_start_failed", "The eval could not be started. Try again.")
}

func (api *evalAPI) getRun(r *http.Request, actor workspaceActor) (any, int, error) {
	runID, err := evalRunID(r)
	if err != nil {
		return nil, 0, err
	}
	run, err := api.run(r.Context(), actor.organizationID, runID)
	if err != nil {
		return nil, 0, err
	}
	check, err := evals.LoadJudgeCheck(r.Context(), api.pool, runID)
	if err != nil {
		return nil, 0, err
	}
	versions, sets, err := api.runParts(r.Context(), actor.organizationID, []evalRun{run})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"run": run, "judgeCheck": check, "versions": versions, "testSets": sets}, http.StatusOK, nil
}

// cancelRun ends a run. Its next model call is refused; what was compared so far stays readable.
func (api *evalAPI) cancelRun(r *http.Request, actor workspaceActor) (any, int, error) {
	runID, err := evalRunID(r)
	if err != nil {
		return nil, 0, err
	}
	tag, err := api.pool.Exec(r.Context(), `
        update eval_runs set status = 'cancelled', completed_at = now()
        where id = $1 and organization_id = $2 and status in ('preparing', 'running')`, runID, actor.organizationID)
	if err != nil {
		return nil, 0, err
	}
	run, err := api.run(r.Context(), actor.organizationID, runID)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, workspaceFailure(409, "eval_run_ended", "This eval has already ended")
	}
	return map[string]any{"run": run}, http.StatusOK, nil
}

type evalResult struct {
	StringID      string          `json:"stringId"`
	Key           string          `json:"key"`
	SourceText    string          `json:"sourceText"`
	ReferenceText string          `json:"referenceText"`
	Baseline      json.RawMessage `json:"baseline"`
	Candidate     json.RawMessage `json:"candidate"`
	Winner        *string         `json:"winner"`
	DecidedBy     *string         `json:"decidedBy"`
	FailureCode   *string         `json:"failureCode"`
}

func evalPageParam(r *http.Request, name string, fallback, lowest, highest int) (int, error) {
	raw := r.URL.Query().Get(name)
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < lowest || value > highest {
		return 0, evalInvalid("invalid_query", "Invalid "+name)
	}
	return value, nil
}

// listResults gives a run's strings, those the candidate lost first: they are what to read.
func (api *evalAPI) listResults(r *http.Request, actor workspaceActor) (any, int, error) {
	runID, err := evalRunID(r)
	if err != nil {
		return nil, 0, err
	}
	limit, err := evalPageParam(r, "limit", evalResultsLimit, 1, evalResultsMaxLimit)
	if err != nil {
		return nil, 0, err
	}
	offset, err := evalPageParam(r, "offset", 0, 0, evals.MaxTestStrings)
	if err != nil {
		return nil, 0, err
	}
	winner := r.URL.Query().Get("winner")
	if winner != "" && !slices.Contains([]string{evals.Baseline, evals.Candidate, evals.Tie, "none"}, winner) {
		return nil, 0, evalInvalid("invalid_query", "Invalid winner")
	}
	if _, err := api.run(r.Context(), actor.organizationID, runID); err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `
        select t.id::text, t.key, t.source_text, t.reference_text, e.baseline, e.candidate, e.winner, e.decided_by, e.failure_code
        from eval_results e join eval_test_strings t on t.id = e.test_string_id
        where e.run_id = $1 and ($2 = '' or coalesce(e.winner, 'none') = $2)
        order by case e.winner when 'baseline' then 0 when 'candidate' then 1 when 'tie' then 2 else 3 end, t.ordinal
        limit $3 offset $4`, runID, winner, limit+1, offset)
	if err != nil {
		return nil, 0, err
	}
	results, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (evalResult, error) {
		var result evalResult
		var baseline, candidate []byte
		err := row.Scan(&result.StringID, &result.Key, &result.SourceText, &result.ReferenceText, &baseline, &candidate,
			&result.Winner, &result.DecidedBy, &result.FailureCode)
		result.Baseline, result.Candidate = baseline, candidate
		return result, err
	})
	if err != nil {
		return nil, 0, err
	}
	var next *int
	if len(results) > limit {
		results = results[:limit]
		end := offset + limit
		next = &end
	}
	return map[string]any{"results": results, "nextOffset": next}, http.StatusOK, nil
}

// evalBaselineFirst says which version a person sees first. It is the same each time that person
// opens the pair, and differs between strings, so that nobody can tell the versions apart by place.
func evalBaselineFirst(runID, stringID, userID string) bool {
	sum := sha256.Sum256([]byte(runID + "\n" + stringID + "\n" + userID))
	return sum[0]&1 == 0
}

type evalBlindPair struct {
	StringID   string `json:"stringId"`
	SourceText string `json:"sourceText"`
	First      string `json:"first"`
	Second     string `json:"second"`
}

// listBlindPairs gives pairs the judge decided and this person has not judged yet, without the
// judge's verdict or which version wrote what.
func (api *evalAPI) listBlindPairs(r *http.Request, actor workspaceActor) (any, int, error) {
	runID, err := evalRunID(r)
	if err != nil {
		return nil, 0, err
	}
	if _, err := api.run(r.Context(), actor.organizationID, runID); err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `
        select t.id::text, t.source_text, e.baseline ->> 'text', e.candidate ->> 'text'
        from eval_results e join eval_test_strings t on t.id = e.test_string_id
        where e.run_id = $1 and e.decided_by = 'judge'
            and not exists (select 1 from eval_human_choices h where h.run_id = e.run_id and h.test_string_id = e.test_string_id and h.user_id = $2)
        order by md5(t.id::text || $1::text)
        limit $3`, runID, actor.userID, evalBlindPairs)
	if err != nil {
		return nil, 0, err
	}
	pairs, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (evalBlindPair, error) {
		var pair evalBlindPair
		err := row.Scan(&pair.StringID, &pair.SourceText, &pair.First, &pair.Second)
		if !evalBaselineFirst(runID, pair.StringID, actor.userID) {
			pair.First, pair.Second = pair.Second, pair.First
		}
		return pair, err
	})
	if err != nil {
		return nil, 0, err
	}
	return map[string]any{"pairs": pairs}, http.StatusOK, nil
}

// saveChoice keeps which translation of a blind pair a person prefers: "first", "second" or "tie".
func (api *evalAPI) saveChoice(r *http.Request, actor workspaceActor) (any, int, error) {
	runID, err := evalRunID(r)
	if err != nil {
		return nil, 0, err
	}
	stringID, err := evalID(r.PathValue("stringId"), "eval_pair_not_found", "Pair not found")
	if err != nil {
		return nil, 0, err
	}
	var body struct {
		Choice string `json:"choice"`
	}
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	var choice string
	switch baselineFirst := evalBaselineFirst(runID, stringID, actor.userID); {
	case body.Choice == "tie":
		choice = evals.Tie
	case body.Choice != "first" && body.Choice != "second":
		return nil, 0, evalInvalid("invalid_choice", "Choose first, second or tie")
	case (body.Choice == "first") == baselineFirst:
		choice = evals.Baseline
	default:
		choice = evals.Candidate
	}
	tag, err := api.pool.Exec(r.Context(), `
        insert into eval_human_choices (run_id, test_string_id, user_id, choice)
        select e.run_id, e.test_string_id, $4, $5
        from eval_results e join eval_runs r on r.id = e.run_id
        where e.run_id = $1 and e.test_string_id = $2 and r.organization_id = $3 and e.decided_by = 'judge'
        on conflict (run_id, test_string_id, user_id) do update set choice = excluded.choice`,
		runID, stringID, actor.organizationID, actor.userID, choice)
	if err != nil {
		return nil, 0, err
	}
	if tag.RowsAffected() == 0 {
		return nil, 0, evalNotFound("eval_pair_not_found", "Pair not found")
	}
	return nil, http.StatusNoContent, nil
}
