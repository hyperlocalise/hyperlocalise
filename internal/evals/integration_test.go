package evals

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/chunktranslate"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/hyperlocalise/hyperlocalise/internal/memorymatch"
	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
)

const (
	baselineModel  = "openai/baseline"
	candidateModel = "openai/candidate"
	judgeModel     = "google/judge"
)

type noGuidelines struct{}

func (noGuidelines) RetrieveGuidelines(context.Context, string, promptctx.GuidelineRetrieveRequest) (promptctx.GuidelineRetrieveResult, error) {
	return promptctx.GuidelineRetrieveResult{}, nil
}

// models stands in for the AI Gateway.
type models struct {
	mu       sync.Mutex
	requests []translator.Request
	// answer translates; judge picks. The defaults let the candidate win.
	answer func(model, source string) (string, error)
	judge  func(prompt string) (string, error)
}

func (m *models) translate(ctx context.Context, request translator.Request) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.requests = append(m.requests, request)
	translator.SetUsage(ctx, translator.Usage{InputTokens: 10, OutputTokens: 2})
	if request.Model == judgeModel {
		return m.judge(request.UserPrompt)
	}
	return m.answer(request.Model, request.Source)
}

func (m *models) to(model string) []translator.Request {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []translator.Request
	for _, request := range m.requests {
		if request.Model == model {
			out = append(out, request)
		}
	}
	return out
}

// preferCandidate is a judge that knows good text wherever it stands.
func preferCandidate(prompt string) (string, error) {
	if strings.Contains(prompt, `"first":"gut`) {
		return `{"winner":"first"}`, nil
	}
	return `{"winner":"second"}`, nil
}

func plainAnswer(model, source string) (string, error) {
	if model == candidateModel {
		return "gut " + source, nil
	}
	return "ok " + source, nil
}

type fixture struct {
	pool                      *pgxpool.Pool
	worker                    *Worker
	models                    *models
	orgID, userID             string
	projectID, memoryID       string
	testSetID, baselineID     string
	candidateID, sourceFileID string
}

func exec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	_, err := pool.Exec(context.Background(), sql, args...)
	require.NoError(t, err, sql)
}

func queryText(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) string {
	t.Helper()
	var value string
	require.NoError(t, pool.QueryRow(context.Background(), sql, args...).Scan(&value), sql)
	return value
}

// seed makes a project with approved translations of strings different source texts, and a test set
// of all of them.
func seed(t *testing.T, strings int) *fixture {
	t.Helper()
	pool := testenv.NewPool(t)
	f := &fixture{pool: pool, projectID: "proj_" + uuid.NewString()[:12]}
	f.orgID = queryText(t, pool, `insert into organizations (workos_organization_id, name) values ('wos_'||gen_random_uuid(), 'Eval test') returning id::text`)
	f.userID = queryText(t, pool, `insert into users (workos_user_id, email) values ('user_'||gen_random_uuid(), gen_random_uuid()||'@example.com') returning id::text`)
	exec(t, pool, `insert into projects (id, organization_id, name, source_locale, target_locales, translation_context) values ($1, $2, 'Shop', 'en-US', '["de-DE"]', 'An online shop')`, f.projectID, f.orgID)
	f.memoryID = queryText(t, pool, `insert into memories (organization_id, name) values ($1, 'Memory') returning id::text`, f.orgID)
	exec(t, pool, `insert into project_memories (organization_id, project_id, memory_id, priority, writable) values ($1, $2, $3, 0, true)`, f.orgID, f.projectID, f.memoryID)
	f.sourceFileID = queryText(t, pool, `insert into repository_source_files (organization_id, project_id, source_path) values ($1, $2, 'locales/en.json') returning id::text`, f.orgID, f.projectID)
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = pool.Exec(ctx, `delete from organizations where id = $1::uuid`, f.orgID)
		_, _ = pool.Exec(ctx, `delete from users where id = $1::uuid`, f.userID)
	})
	for i := range strings {
		f.approve(t, fmt.Sprintf("key.%d", i), fmt.Sprintf("Order number %d", i), "Bestellnummer", "approved", true)
	}
	f.baselineID = f.version(t, baselineModel, "", 0)
	f.candidateID = f.version(t, candidateModel, "", 0)
	f.models = &models{answer: plainAnswer, judge: preferCandidate}
	f.worker = &Worker{
		Pool: pool, Translate: f.models.translate, Guidelines: noGuidelines{}, Concurrency: 4, ModelTime: time.Minute,
	}
	if strings >= MinTestStrings {
		id, count, err := CreateTestSet(t.Context(), pool, f.setInput(MaxTestStrings))
		require.NoError(t, err)
		require.Equal(t, strings, count)
		f.testSetID = id
	}
	return f
}

func (f *fixture) setInput(size int) TestSetInput {
	return TestSetInput{OrganizationID: f.orgID, ProjectID: f.projectID, Name: "Set", SourceLocale: "en-US", TargetLocale: "de-DE", Size: size, UserID: f.userID}
}

func (f *fixture) approve(t *testing.T, key, source, target, status string, byPerson bool) {
	t.Helper()
	keyID := queryText(t, f.pool, `insert into project_translation_keys (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text) values ($1, $2, $3, $4, $5, $6) returning id::text`,
		f.orgID, f.projectID, f.sourceFileID, key, source, memorymatch.NormalizeSourceText(source))
	var reviewer *string
	if byPerson {
		reviewer = &f.userID
	}
	exec(t, f.pool, `insert into project_translations (organization_id, project_id, translation_key_id, target_locale, text, status, reviewed_by_user_id, reviewed_at) values ($1, $2, $3, 'de-DE', $4, $5::project_translation_status, $6, now())`,
		f.orgID, f.projectID, keyID, target, status, reviewer)
}

func (f *fixture) version(t *testing.T, model, basePrompt string, examples int) string {
	t.Helper()
	return queryText(t, f.pool, `insert into eval_versions (organization_id, name, model, base_prompt, example_count) values ($1, 'v', $2, nullif($3, ''), $4) returning id::text`, f.orgID, model, basePrompt, examples)
}

func (f *fixture) run(t *testing.T, callLimit int) string {
	t.Helper()
	return queryText(t, f.pool, `insert into eval_runs (organization_id, project_id, test_set_id, baseline_version_id, candidate_version_id, judge_model, call_limit) values ($1, $2, $3, $4, $5, $6, $7) returning id::text`,
		f.orgID, f.projectID, f.testSetID, f.baselineID, f.candidateID, judgeModel, callLimit)
}

func (f *fixture) prepare(t *testing.T, runID string) []string {
	t.Helper()
	chunks, refused, err := f.worker.Prepare(t.Context(), runID)
	require.NoError(t, err)
	require.Empty(t, refused)
	return chunks
}

func (f *fixture) runColumn(t *testing.T, runID, column string) string {
	t.Helper()
	return queryText(t, f.pool, `select coalesce(`+column+`::text, '') from eval_runs where id = $1::uuid`, runID)
}

func withoutWaits(t *testing.T) {
	t.Helper()
	previous := chunktranslate.Sleep
	chunktranslate.Sleep = func(context.Context, time.Duration) error { return nil }
	t.Cleanup(func() { chunktranslate.Sleep = previous })
}

func TestCreateTestSetTakesOnlyWhatPeopleApproved(t *testing.T) {
	f := seed(t, 0)
	for i := range MinTestStrings - 1 {
		f.approve(t, fmt.Sprintf("key.%d", i), fmt.Sprintf("Text %d", i), "Text", "approved", true)
	}
	f.approve(t, "draft", "A draft", "Entwurf", "needs_review", true)
	f.approve(t, "machine", "Approved by nobody", "Niemand", "approved", false)
	f.approve(t, "again", "Text 1", "Text", "approved", true)

	_, _, err := CreateTestSet(t.Context(), f.pool, f.setInput(300))
	require.ErrorIs(t, err, ErrTooFewStrings)
	require.Equal(t, "0", queryText(t, f.pool, `select count(*)::text from eval_test_sets where organization_id = $1`, f.orgID))

	f.approve(t, "more", "One more", "Noch einer", "approved", true)
	f.approve(t, "most", "And another", "Und noch einer", "approved", true)
	id, count, err := CreateTestSet(t.Context(), f.pool, f.setInput(MinTestStrings))
	require.NoError(t, err)
	require.Equal(t, MinTestStrings, count)
	require.Equal(t, "0-29 .json", queryText(t, f.pool, `select min(ordinal)||'-'||max(ordinal)||' '||max(source_extension) from eval_test_strings where test_set_id = $1::uuid`, id))
}

func TestRunComparesEveryStringAndEndsWithTheLastChunk(t *testing.T) {
	f := seed(t, 45)
	runID := f.run(t, 1000)
	chunks := f.prepare(t, runID)
	require.Len(t, chunks, 3)
	require.Equal(t, RunRunning, f.runColumn(t, runID, "status"))
	require.NotEmpty(t, f.runColumn(t, runID, "prompt_version"))
	again, _, err := f.worker.Prepare(t.Context(), runID)
	require.NoError(t, err)
	require.Empty(t, again)

	var wg sync.WaitGroup
	summaries := make([]*Summary, len(chunks))
	for i, chunk := range chunks {
		wg.Go(func() {
			result, err := f.worker.Chunk(t.Context(), runID, chunk, false)
			if err != nil || !result.Settled {
				t.Errorf("chunk: %+v %v", result, err)
			}
			summaries[i] = result.Summary
		})
	}
	wg.Wait()
	var summary *Summary
	for _, s := range summaries {
		if s != nil {
			require.Nil(t, summary, "only one chunk ends the run")
			summary = s
		}
	}
	require.NotNil(t, summary)
	require.Equal(t, OutcomeBetter, summary.Outcome)
	require.Equal(t, 45, summary.Compared)
	require.Equal(t, 45, summary.Candidate.Wins)
	require.Equal(t, Usage{Calls: 45, InputTokens: 450, OutputTokens: 90, Milliseconds: summary.Baseline.Usage.Milliseconds}, summary.Baseline.Usage)
	require.Equal(t, 90, summary.Judge.Calls)
	require.Equal(t, RunDone, f.runColumn(t, runID, "status"))
	require.Equal(t, "180", f.runColumn(t, runID, "calls_used"))
	require.Equal(t, "3", f.runColumn(t, runID, "chunks_settled"))

	// A late copy of a message does nothing.
	late, err := f.worker.Chunk(t.Context(), runID, chunks[0], false)
	require.NoError(t, err)
	require.True(t, late.Skipped)

	// Both versions got the project's context and the file's key.
	request := f.models.to(baselineModel)[0]
	require.Contains(t, request.SystemPrompt, "An online shop")
	require.Contains(t, request.RuntimeContext, "Entry key: key.")
}

// The drafts of the model in use would otherwise look like what the customer prefers.
func TestApprovedAIDraftsAreHiddenFromTheJudge(t *testing.T) {
	f := seed(t, 30)
	exec(t, f.pool, `
update project_translations t set origin = o.origin::project_translation_origin
from project_translation_keys k, (values ('key.0', 'machine'), ('key.1', 'machine_post_edited'), ('key.2', 'human')) o(key, origin)
where k.id = t.translation_key_id and k.key = o.key and t.project_id = $1`, f.projectID)
	id, _, err := CreateTestSet(t.Context(), f.pool, f.setInput(MaxTestStrings))
	require.NoError(t, err)
	f.testSetID = id
	runID := f.run(t, 1000)
	for _, chunk := range f.prepare(t, runID) {
		_, err := f.worker.Chunk(t.Context(), runID, chunk, false)
		require.NoError(t, err)
	}
	hidden := 0
	for _, request := range f.models.to(judgeModel) {
		fromAI := strings.Contains(request.UserPrompt, `"sourceText":"Order number 0"`)
		require.Equal(t, fromAI, !strings.Contains(request.UserPrompt, "approvedTranslation"), request.UserPrompt)
		if fromAI {
			hidden++
		}
	}
	require.Equal(t, 2, hidden)
	require.Equal(t, "29", queryText(t, f.pool, `select summary ->> 'references' from eval_runs where id = $1::uuid`, runID))
}

func TestJudgeFollowsTheProjectsRulesAndSaysWhy(t *testing.T) {
	f := seed(t, 30)
	f.models.judge = func(prompt string) (string, error) {
		answer, err := preferCandidate(prompt)
		if strings.Contains(prompt, `"sourceText":"Order number 1"`) {
			answer = `{"winner":"first"}`
		}
		return strings.Replace(answer, "{", `{"problem":"terminology","reason":"Uses \"ok\" for \"order\"",`, 1), err
	}
	runID := f.run(t, 1000)
	chunks := f.prepare(t, runID)
	exec(t, f.pool, `
update eval_runs set context = jsonb_set(jsonb_set(context, '{prompt,knowledgeMemory}', '"Say du"'), '{prompt,glossaryTerms}',
  '[{"sourceTerm":"number 7","targetTerm":"Nummer 7","targetLocale":"de-DE","forbidden":null}]')
where id = $1::uuid`, runID)
	for _, chunk := range chunks {
		_, err := f.worker.Chunk(t.Context(), runID, chunk, false)
		require.NoError(t, err)
	}
	for _, request := range f.models.to(judgeModel) {
		require.Contains(t, request.UserPrompt, `"guidelines":"Say du"`)
		require.Equal(t, strings.Contains(request.UserPrompt, `"sourceText":"Order number 7"`), strings.Contains(request.UserPrompt, "Nummer 7"))
	}
	// The pair the judge contradicted itself on is a tie, without a reason.
	require.Equal(t, `{"terminology": 29}`, queryText(t, f.pool, `select (summary #> '{baseline,problems}')::text from eval_runs where id = $1::uuid`, runID))
	require.Equal(t, `{}`, queryText(t, f.pool, `select (summary #> '{candidate,problems}')::text from eval_runs where id = $1::uuid`, runID))
	service := &Service{DB: f.pool}
	lost, _, err := service.Results(t.Context(), f.orgID, runID, ResultFilter{Winner: Candidate, Limit: 1})
	require.NoError(t, err)
	require.Equal(t, `Uses "ok" for "order"`, *lost[0].Reason)
	require.Equal(t, ProblemTerminology, *lost[0].Problem)
	ties, _, err := service.Results(t.Context(), f.orgID, runID, ResultFilter{Winner: Tie, Limit: 1})
	require.NoError(t, err)
	require.Nil(t, ties[0].Reason)
	require.Nil(t, ties[0].Problem)
}

func TestCostsComeFromTheWorkspacesPastJobs(t *testing.T) {
	f := seed(t, 30)
	service := &Service{DB: f.pool}
	runID := f.run(t, 1000)
	costs := func() *Costs {
		t.Helper()
		run, err := service.Run(t.Context(), f.orgID, runID)
		require.NoError(t, err)
		versions, _, err := service.RunParts(t.Context(), f.orgID, []Run{run})
		require.NoError(t, err)
		costs, err := service.LoadCosts(t.Context(), f.orgID, run, versions)
		require.NoError(t, err)
		return costs
	}
	require.Nil(t, costs(), "not before the run is done")
	exec(t, f.pool, `update eval_runs set status = 'done' where id = $1::uuid`, runID)
	require.Equal(t, &Costs{}, costs())

	// One job wrote key.0, 14 characters, for $0.0014. Another, with a second model, tells nothing.
	exec(t, f.pool, `
with job as (
  insert into jobs (id, organization_id, project_id, kind, input_payload)
  select id, $1::uuid, $2, 'translation', '{}' from (values ('one_' || $2), ('mixed_' || $2)) j(id) returning id
), written as (
  insert into project_translation_revisions (organization_id, project_id, translation_id, translation_key_id, target_locale, text, status, provenance, source_job_id, actor_kind, origin)
  select $1::uuid, $2, t.id, k.id, 'de-DE', 'x', 'draft', p.provenance, job.id, 'system', 'machine'
  from job, project_translation_keys k join project_translations t on t.translation_key_id = k.id,
    (select provenance from project_translation_revisions union all select (enum_range(null::project_translation_provenance))[1] limit 1) p
  where k.project_id = $2 and k.key = 'key.0'
)
insert into usage_events (organization_id, feature_id, status, operation_key, source, credential_source, amount_usd, job_id, model_id)
select $1::uuid, 'ai_tokens', 'tracking_succeeded', gen_random_uuid()::text, 'translation_job_complete', 'gateway', c.amount, c.job || $2, c.model
from (values ('one_', 'openai/baseline', 0.0014), ('mixed_', 'openai/baseline', 5), ('mixed_', 'openai/candidate', 5)) c(job, model, amount), (select count(*) from job) made`,
		f.orgID, f.projectID)
	got := costs()
	require.Nil(t, got.Candidate)
	// The set has 90 words of 440 characters.
	require.InDelta(t, 0.0001*440/90*1000, *got.Baseline, 1e-9)
}

func TestExportHoldsEveryString(t *testing.T) {
	f := seed(t, 30)
	exec(t, f.pool, `update eval_test_strings set reference_text = '=1+1' where test_set_id = $1::uuid and key = 'key.3'`, f.testSetID)
	f.models.judge = func(prompt string) (string, error) {
		answer, err := preferCandidate(prompt)
		return strings.Replace(answer, "{", `{"problem":"style","reason":"Too long, \"ok\" is enough",`, 1), err
	}
	runID := f.run(t, 1000)
	for _, chunk := range f.prepare(t, runID) {
		_, err := f.worker.Chunk(t.Context(), runID, chunk, false)
		require.NoError(t, err)
	}
	body, filename, err := (&Service{DB: f.pool}).ExportCSV(t.Context(), f.orgID, runID)
	require.NoError(t, err)
	require.Regexp(t, `^eval-de-DE-\d{4}-\d\d-\d\d\.csv$`, filename)
	text, marked := strings.CutPrefix(string(body), "\ufeff")
	require.True(t, marked)
	rows, err := csv.NewReader(strings.NewReader(text)).ReadAll()
	require.NoError(t, err)
	require.Len(t, rows, 31)
	for _, row := range rows {
		if row[0] == "key.3" {
			require.Equal(t, []string{"key.3", "Order number 3", "'=1+1", "No", "ok Order number 3", "gut Order number 3", "New", "AI judge", "Style", `Too long, "ok" is enough`}, row)
			return
		}
	}
	t.Fatal("key.3 is missing")
}

func TestJudgeThatPrefersThePlaceDecidesNothing(t *testing.T) {
	f := seed(t, 30)
	f.models.judge = func(string) (string, error) { return `{"winner":"first"}`, nil }
	runID := f.run(t, 1000)
	for _, chunk := range f.prepare(t, runID) {
		_, err := f.worker.Chunk(t.Context(), runID, chunk, false)
		require.NoError(t, err)
	}
	require.Equal(t, "30", queryText(t, f.pool, `select summary ->> 'ties' from eval_runs where id = $1::uuid`, runID))
	require.Equal(t, OutcomeTooFew, queryText(t, f.pool, `select summary ->> 'outcome' from eval_runs where id = $1::uuid`, runID))
}

func TestNextDeliveryAsksOnlyForWhatIsMissing(t *testing.T) {
	withoutWaits(t)
	f := seed(t, 30)
	down := true
	f.models.answer = func(model, source string) (string, error) {
		if down && model == candidateModel && source == "Order number 3" {
			return "", context.DeadlineExceeded
		}
		return plainAnswer(model, source)
	}
	f.models.judge = func(prompt string) (string, error) {
		if down && strings.Contains(prompt, `"sourceText":"Order number 4"`) {
			return "", context.DeadlineExceeded
		}
		return preferCandidate(prompt)
	}
	runID := f.run(t, 1000)
	var missing []string
	chunks := f.prepare(t, runID)
	for _, chunk := range chunks {
		result, err := f.worker.Chunk(t.Context(), runID, chunk, false)
		require.NoError(t, err)
		if !result.Settled {
			missing = append(missing, chunk)
		}
	}
	require.NotEmpty(t, missing)
	require.Equal(t, RunRunning, f.runColumn(t, runID, "status"))

	down = false
	before := len(f.models.requests)
	for _, chunk := range missing {
		result, err := f.worker.Chunk(t.Context(), runID, chunk, false)
		require.NoError(t, err)
		require.True(t, result.Settled)
	}
	// One translation and its two judgements, and two judgements of the other string.
	require.Equal(t, before+5, len(f.models.requests))
	require.Equal(t, RunDone, f.runColumn(t, runID, "status"))
	require.Equal(t, "30", queryText(t, f.pool, `select summary ->> 'compared' from eval_runs where id = $1::uuid`, runID))
	// The usage of both deliveries counts.
	require.Equal(t, f.runColumn(t, runID, "calls_used"),
		queryText(t, f.pool, `select ((summary #>> '{baseline,usage,calls}')::int + (summary #>> '{candidate,usage,calls}')::int + (summary #>> '{judge,calls}')::int)::text from eval_runs where id = $1::uuid`, runID))
}

func TestLastDeliverySettlesWithTheReason(t *testing.T) {
	withoutWaits(t)
	f := seed(t, 30)
	f.models.answer = func(string, string) (string, error) { return "", context.DeadlineExceeded }
	runID := f.run(t, 1000)
	for _, chunk := range f.prepare(t, runID) {
		result, err := f.worker.Chunk(t.Context(), runID, chunk, true)
		require.NoError(t, err)
		require.True(t, result.Settled)
	}
	require.Equal(t, RunDone, f.runColumn(t, runID, "status"))
	require.Equal(t, `{"model_timeout": 30}`, queryText(t, f.pool, `select (summary -> 'failureCodes')::text from eval_runs where id = $1::uuid`, runID))
}

func TestCallLimitStopsTheRunBeforeItIsPassed(t *testing.T) {
	f := seed(t, 40)
	runID := f.run(t, 50)
	for _, chunk := range f.prepare(t, runID) {
		result, err := f.worker.Chunk(t.Context(), runID, chunk, false)
		require.NoError(t, err)
		require.True(t, result.Settled)
	}
	require.Len(t, f.models.requests, 50)
	require.Equal(t, "50", f.runColumn(t, runID, "calls_used"))
	require.Equal(t, RunDone, f.runColumn(t, runID, "status"))
	require.Equal(t, OutcomeTooFew, queryText(t, f.pool, `select summary ->> 'outcome' from eval_runs where id = $1::uuid`, runID))
}

func TestCancelledRunMakesNoMoreCalls(t *testing.T) {
	f := seed(t, 30)
	runID := f.run(t, 1000)
	chunks := f.prepare(t, runID)
	f.worker.Concurrency = 1
	f.models.answer = func(model, source string) (string, error) {
		_, err := f.pool.Exec(context.Background(), `update eval_runs set status = 'cancelled' where id = $1::uuid`, runID)
		return "x", err
	}
	result, err := f.worker.Chunk(t.Context(), runID, chunks[0], false)
	require.NoError(t, err)
	require.True(t, result.Skipped)
	// At most the calls that were under way: one per version.
	require.LessOrEqual(t, len(f.models.requests), 2)
	require.Equal(t, RunCancelled, f.runColumn(t, runID, "status"))
}

func TestAISwitchedOffRefusesTheRunAndItsCalls(t *testing.T) {
	f := seed(t, 30)
	running := f.run(t, 1000)
	chunks := f.prepare(t, running)
	exec(t, f.pool, `update projects set ai_disabled = true where id = $1`, f.projectID)

	result, err := f.worker.Chunk(t.Context(), running, chunks[0], false)
	require.NoError(t, err)
	require.Equal(t, map[string]int{aipolicy.CodeDisabled: result.Strings}, result.FailureCodes)
	require.Empty(t, f.models.requests)

	refused := f.run(t, 1000)
	none, code, err := f.worker.Prepare(t.Context(), refused)
	require.NoError(t, err)
	require.Empty(t, none)
	require.Equal(t, aipolicy.CodeDisabled, code)
	require.Equal(t, RunFailed, f.runColumn(t, refused, "status"))
}

func TestExamplesNeverHoldTheAnswers(t *testing.T) {
	f := seed(t, 30)
	for source, target := range map[string]string{
		"Order number 7":      "SECRET",
		"order  number 8":     "SECRET",
		"Order number is new": "Neue Bestellnummer",
		"Unrelated greeting":  "Hallo",
	} {
		exec(t, f.pool, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text) values ($1, 'en-US', 'de-DE', $2, $3, $4)`,
			f.memoryID, source, memorymatch.NormalizeSourceText(source), target)
	}
	exec(t, f.pool, `insert into memory_entries (memory_id, source_locale, target_locale, source_text, normalized_source_text, target_text, review_status) values ($1, 'en-US', 'de-DE', 'Order number draft', 'order number draft', 'UNREVIEWED', 'draft')`, f.memoryID)
	f.candidateID = f.version(t, candidateModel, "Translate like a poet.", 3)
	runID := f.run(t, 1000)
	for _, chunk := range f.prepare(t, runID) {
		_, err := f.worker.Chunk(t.Context(), runID, chunk, false)
		require.NoError(t, err)
	}
	for _, request := range f.models.to(candidateModel) {
		require.Contains(t, request.RuntimeContext, `"Order number is new" -> "Neue Bestellnummer"`)
		require.NotContains(t, request.RuntimeContext, "SECRET")
		require.NotContains(t, request.RuntimeContext, "UNREVIEWED")
		require.NotContains(t, request.RuntimeContext, "Hallo")
		require.Contains(t, request.SystemPrompt, "Translate like a poet.")
		require.Contains(t, request.SystemPrompt, "An online shop")
	}
	for _, request := range f.models.to(baselineModel) {
		require.NotContains(t, request.RuntimeContext, "Neue Bestellnummer")
		require.NotContains(t, request.SystemPrompt, "poet")
	}
}

func TestSweepFindsWhatWasLost(t *testing.T) {
	f := seed(t, 45)
	fresh, lost, unprepared, stalled := f.run(t, 1000), f.run(t, 1000), f.run(t, 1000), f.run(t, 1000)
	f.prepare(t, fresh)
	lostChunks := f.prepare(t, lost)
	stalledChunks := f.prepare(t, stalled)
	_, err := f.worker.Chunk(t.Context(), stalled, stalledChunks[0], false)
	require.NoError(t, err)
	exec(t, f.pool, `update eval_runs set last_progress_at = now() - interval '46 minutes' where id = $1::uuid`, lost)
	exec(t, f.pool, `update eval_runs set last_progress_at = now() - interval '3 hours' where id = $1::uuid`, unprepared)
	exec(t, f.pool, `update eval_runs set started_at = now() - interval '25 hours' where id = $1::uuid`, stalled)

	swept, err := f.worker.Sweep(t.Context())
	require.NoError(t, err)
	var resent []string
	for _, message := range swept.Resend {
		if message.RunID == lost {
			require.Equal(t, KindChunk, message.Kind)
			resent = append(resent, message.ChunkID)
		}
		require.NotEqual(t, fresh, message.RunID)
	}
	require.ElementsMatch(t, lostChunks, resent)
	require.Equal(t, CodePrepareTimedOut, f.runColumn(t, unprepared, "failure_code"))
	require.Equal(t, CodeStalled, f.runColumn(t, stalled, "failure_code"))
	require.Equal(t, "20", queryText(t, f.pool, `select summary ->> 'compared' from eval_runs where id = $1::uuid`, stalled))

	// The next sweep leaves the chunks it just sent alone.
	swept, err = f.worker.Sweep(t.Context())
	require.NoError(t, err)
	for _, message := range swept.Resend {
		require.NotEqual(t, lost, message.RunID)
	}
}

func TestRunsOverTheLimitWaitForTheirTurn(t *testing.T) {
	f := seed(t, 30)
	working := []string{f.run(t, 1000), f.run(t, 1000)}
	var waiting []string
	for i := range 3 {
		id := f.run(t, 1000)
		// Waiting for days is no reason to fail a run.
		exec(t, f.pool, `
update eval_runs set started_at = null, last_progress_at = now() - interval '3 days', created_at = now() - interval '3 days' + $2 * interval '1 minute'
where id = $1::uuid`, id, i)
		waiting = append(waiting, id)
	}
	claimed := func() []string {
		t.Helper()
		messages, err := f.worker.StartWaiting(t.Context())
		require.NoError(t, err)
		var ids []string
		for _, message := range messages {
			require.Equal(t, KindPrepare, message.Kind)
			ids = append(ids, message.RunID)
		}
		return ids
	}
	require.Equal(t, waiting[:1], claimed())
	require.Empty(t, claimed())
	exec(t, f.pool, `update eval_runs set status = 'done' where id = $1::uuid`, working[0])
	swept, err := f.worker.Sweep(t.Context())
	require.NoError(t, err)
	require.Contains(t, swept.Resend, Message{Kind: KindPrepare, RunID: waiting[1]})
	require.Equal(t, RunPreparing, f.runColumn(t, waiting[2], "status"))
	require.Empty(t, claimed())
}

func TestPrepareFailureEndsTheRun(t *testing.T) {
	f := seed(t, 30)
	runID := f.run(t, 1000)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, _, err := f.worker.Prepare(ctx, runID)
	require.True(t, errors.Is(err, context.Canceled), "%v", err)
	require.Equal(t, RunPreparing, f.runColumn(t, runID, "status"))
	require.NoError(t, f.worker.FailPrepare(t.Context(), runID))
	require.Equal(t, CodePrepareFailed, f.runColumn(t, runID, "failure_code"))
}

func TestEnginesTranslateTheTextAlone(t *testing.T) {
	f := seed(t, 30)
	f.candidateID = f.version(t, "deepl/deepl", "", 0)
	exec(t, f.pool, `update eval_test_strings set source_text = 'Order {number}' where test_set_id = $1::uuid and key = 'key.0'`, f.testSetID)
	var requests []EngineRequest
	busy := true
	f.worker.Engine = func(_ context.Context, request EngineRequest) ([]EngineAnswer, error) {
		requests = append(requests, request)
		answers := make([]EngineAnswer, len(request.Texts))
		for i, text := range request.Texts {
			switch {
			case text == "Order number 1":
				answers[i].Cause = "provider_quota_exhausted"
			case text == "Order number 2" && busy:
				answers[i].Cause = "model_rate_limited"
				busy = false
			case text == "Order {number}":
				answers[i].Text = "gut Order"
			default:
				answers[i].Text = "gut " + text
			}
		}
		return answers, nil
	}
	runID := f.run(t, 1000)
	chunks := f.prepare(t, runID)
	require.Len(t, requests, 1)
	require.Empty(t, requests[0].Texts, "only asks whether the engine can be used")

	var summary *Summary
	for _, chunk := range chunks {
		for settled := false; !settled; {
			result, err := f.worker.Chunk(t.Context(), runID, chunk, false)
			require.NoError(t, err)
			settled = result.Settled
			if result.Summary != nil {
				summary = result.Summary
			}
		}
	}
	require.NotNil(t, summary)
	require.Equal(t, 29, summary.Compared, "all but the one that the key's limit refused")
	require.Equal(t, 1, summary.FailureCodes["provider_quota_exhausted"])
	require.Equal(t, 28, summary.Candidate.Wins)
	require.Equal(t, 1, summary.Candidate.Broken, "it lost a placeholder, as our checks say")
	require.Equal(t, 31, summary.Candidate.Usage.Calls, "30 strings, and one again")
	require.Zero(t, summary.Candidate.Usage.InputTokens)
	require.Empty(t, f.models.to("deepl/deepl"))
}

func TestRunWithAnEngineThatCannotBeUsedIsRefused(t *testing.T) {
	f := seed(t, 30)
	f.candidateID = f.version(t, "lara/lara", "", 0)
	for name, test := range map[string]struct {
		engine EngineFunc
		code   string
	}{
		"not set up": {nil, CodeEngineUnavailable},
		"language": {func(context.Context, EngineRequest) ([]EngineAnswer, error) {
			return nil, &EngineRefusal{Code: CodeEngineLanguage}
		}, CodeEngineLanguage},
	} {
		t.Run(name, func(t *testing.T) {
			f.worker.Engine = test.engine
			runID := f.run(t, 1000)
			_, code, err := f.worker.Prepare(t.Context(), runID)
			require.NoError(t, err)
			require.Equal(t, test.code, code)
			require.Equal(t, RunFailed, f.runColumn(t, runID, "status"))
		})
	}
}
