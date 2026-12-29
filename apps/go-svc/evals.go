package main

import (
	"crypto/sha256"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/evals"
	"github.com/jackc/pgx/v5"
)

const (
	evalResultsLimit = 50
	evalBlindPairs   = 20
)

// evalAPI serves evals to the web app: it compares models and prompts on a project's own approved
// translations. The rules are internal/evals', shared with the public API, and the work itself is
// apps/eval-lambda's.
type evalAPI struct {
	pool  dictionaryPool
	evals *evals.Service
}

func newEvalAPI(pool dictionaryPool, queue evals.Publisher) *evalAPI {
	return &evalAPI{pool: pool, evals: &evals.Service{DB: pool, Queue: queue}}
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
				value, status, err := fn(r, actor)
				if refusal, ok := errors.AsType[*evals.Refusal](err); ok {
					err = workspaceFailure(refusal.Status, refusal.Code, refusal.Message)
				}
				return value, status, err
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

func (api *evalAPI) listTestSets(r *http.Request, actor workspaceActor) (any, int, error) {
	sets, err := api.evals.TestSets(r.Context(), actor.organizationID)
	return map[string]any{"testSets": sets}, http.StatusOK, err
}

func (api *evalAPI) createTestSet(r *http.Request, actor workspaceActor) (any, int, error) {
	var body evals.NewTestSet
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	set, err := api.evals.CreateTestSet(r.Context(), actor.organizationID, actor.userID, body)
	return map[string]any{"testSet": set}, http.StatusCreated, err
}

func (api *evalAPI) listVersions(r *http.Request, actor workspaceActor) (any, int, error) {
	versions, err := api.evals.Versions(r.Context(), actor.organizationID)
	return map[string]any{"versions": versions}, http.StatusOK, err
}

func (api *evalAPI) createVersion(r *http.Request, actor workspaceActor) (any, int, error) {
	var body evals.NewVersion
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	version, err := api.evals.CreateVersion(r.Context(), actor.organizationID, actor.userID, body)
	return map[string]any{"version": version}, http.StatusCreated, err
}

func (api *evalAPI) listRuns(r *http.Request, actor workspaceActor) (any, int, error) {
	runs, _, err := api.evals.Runs(r.Context(), actor.organizationID, evals.RunFilter{Limit: evals.ListLimit})
	if err != nil {
		return nil, 0, err
	}
	ids := make([]string, len(runs))
	for i, run := range runs {
		ids[i] = run.ID
	}
	checks, err := evals.LoadJudgeChecks(r.Context(), api.pool, ids)
	if err != nil {
		return nil, 0, err
	}
	versions, sets, err := api.evals.RunParts(r.Context(), actor.organizationID, runs)
	return map[string]any{"runs": runs, "judgeChecks": checks, "versions": versions, "testSets": sets}, http.StatusOK, err
}

func (api *evalAPI) createRun(r *http.Request, actor workspaceActor) (any, int, error) {
	var body evals.NewRun
	if err := decodeWorkspaceBody(r, &body); err != nil {
		return nil, 0, err
	}
	run, err := api.evals.CreateRun(r.Context(), actor.organizationID, actor.userID, body)
	return map[string]any{"run": run}, http.StatusAccepted, err
}

func (api *evalAPI) getRun(r *http.Request, actor workspaceActor) (any, int, error) {
	run, err := api.evals.Run(r.Context(), actor.organizationID, r.PathValue("runId"))
	if err != nil {
		return nil, 0, err
	}
	check, err := evals.LoadJudgeCheck(r.Context(), api.pool, run.ID)
	if err != nil {
		return nil, 0, err
	}
	versions, sets, err := api.evals.RunParts(r.Context(), actor.organizationID, []evals.Run{run})
	return map[string]any{"run": run, "judgeCheck": check, "versions": versions, "testSets": sets}, http.StatusOK, err
}

func (api *evalAPI) cancelRun(r *http.Request, actor workspaceActor) (any, int, error) {
	run, err := api.evals.CancelRun(r.Context(), actor.organizationID, r.PathValue("runId"))
	return map[string]any{"run": run}, http.StatusOK, err
}

func evalPageParam(r *http.Request, name string, fallback, lowest, highest int) (int, error) {
	raw := r.URL.Query().Get(name)
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < lowest || value > highest {
		return 0, workspaceFailure(400, "invalid_query", "Invalid "+name)
	}
	return value, nil
}

func (api *evalAPI) listResults(r *http.Request, actor workspaceActor) (any, int, error) {
	limit, err := evalPageParam(r, "limit", evalResultsLimit, 1, evals.ResultsMaxLimit)
	if err != nil {
		return nil, 0, err
	}
	offset, err := evalPageParam(r, "offset", 0, 0, evals.MaxTestStrings)
	if err != nil {
		return nil, 0, err
	}
	results, total, err := api.evals.Results(r.Context(), actor.organizationID, r.PathValue("runId"),
		evals.ResultFilter{Winner: r.URL.Query().Get("winner"), Limit: limit, Offset: offset})
	if err != nil {
		return nil, 0, err
	}
	var next *int
	if end := offset + limit; end < total {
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
	run, err := api.evals.Run(r.Context(), actor.organizationID, r.PathValue("runId"))
	if err != nil {
		return nil, 0, err
	}
	runID := run.ID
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
	run, err := api.evals.Run(r.Context(), actor.organizationID, r.PathValue("runId"))
	if err != nil {
		return nil, 0, err
	}
	parsed, err := uuid.Parse(r.PathValue("stringId"))
	if err != nil {
		return nil, 0, workspaceFailure(404, "eval_pair_not_found", "Pair not found")
	}
	runID, stringID := run.ID, parsed.String()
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
		return nil, 0, workspaceFailure(400, "invalid_choice", "Choose first, second or tie")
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
		return nil, 0, workspaceFailure(404, "eval_pair_not_found", "Pair not found")
	}
	return nil, http.StatusNoContent, nil
}
