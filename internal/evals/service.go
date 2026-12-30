package evals

import (
	"context"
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
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	nameMaxLength = 120
	// promptMaxLength is the most characters of a base prompt or of instructions.
	promptMaxLength = 20_000
	modelMaxLength  = 120
	// ListLimit is how many of the newest runs, versions and test sets a list gives at most.
	ListLimit = 100
	// ResultsMaxLimit is how many strings one page of results gives at most.
	ResultsMaxLimit = 200
	// MaxWorkingRuns is how many runs a workspace may have at once.
	MaxWorkingRuns = 3
	// MaxOpenRuns counts those that wait for their turn too.
	MaxOpenRuns    = 20
	publishTimeout = 10 * time.Second
)

// modelPattern is an AI Gateway model name, such as "openai/gpt-6-luna", or an engine's (IsEngine).
var modelPattern = regexp.MustCompile(`^[a-z0-9_-]+/[a-z0-9][a-z0-9._-]*$`)

// Codes of a Refusal that callers tell apart.
const (
	CodeRunNotFound     = "eval_run_not_found"
	CodeRunEnded        = "eval_run_ended"
	CodeTooManyRuns     = "too_many_eval_runs"
	CodeTestSetNotFound = "eval_test_set_not_found"
	CodeVersionNotFound = "eval_version_not_found"
)

// Refusal is a request that can't be done, with the answer to give. Every other error is a failure
// of ours.
type Refusal struct {
	Status        int
	Code, Message string
}

func (e *Refusal) Error() string { return e.Code }

func refuse(status int, code, message string) error {
	return &Refusal{Status: status, Code: code, Message: message}
}

func invalid(code, message string) error { return refuse(http.StatusBadRequest, code, message) }

func notFound(code, message string) error { return refuse(http.StatusNotFound, code, message) }

// Database is what a pgx pool offers.
type Database interface {
	Begin(ctx context.Context) (pgx.Tx, error)
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Service creates and reads a workspace's test sets, versions and runs, for the web app (go-svc) and
// the public API. Callers check first that the person may use evals: test sets hold any project's
// text, so only those who may see every project do.
type Service struct {
	DB Database
	// Queue is nil when it is not configured. No run starts then.
	Queue Publisher
}

// parseID reads an id from a path or body; one that is no id names nothing.
func parseID(value, code, message string) (string, error) {
	id, err := uuid.Parse(value)
	if err != nil {
		return "", notFound(code, message)
	}
	return id.String(), nil
}

func parseRunID(value string) (string, error) {
	return parseID(value, CodeRunNotFound, "Eval not found")
}

func cleanName(value string) (string, error) {
	name := strings.TrimSpace(value)
	if name == "" || utf8.RuneCountInString(name) > nameMaxLength {
		return "", invalid("invalid_name", "Give a name of at most "+strconv.Itoa(nameMaxLength)+" characters")
	}
	return name, nil
}

func cleanModel(value string) (string, error) {
	model := strings.TrimSpace(value)
	if len(model) > modelMaxLength || !modelPattern.MatchString(model) {
		return "", invalid("invalid_model", "Name the model as provider/model, such as openai/gpt-6-luna")
	}
	return model, nil
}

// TestSet is a saved sample of a project's approved translations.
type TestSet struct {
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

// TestSets gives the newest test sets, or those with the ids.
func (s *Service) TestSets(ctx context.Context, organizationID string, ids ...string) ([]TestSet, error) {
	rows, err := s.DB.Query(ctx, `
        select t.id::text, t.project_id, p.name, t.name, t.source_locale, t.target_locale, t.string_count, t.created_at
        from eval_test_sets t join projects p on p.id = t.project_id
        where t.organization_id = $1 and ($2::text[] is null or t.id = any($2::text[]::uuid[]))
        order by t.created_at desc, t.id limit $3`, organizationID, ids, ListLimit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (TestSet, error) {
		var set TestSet
		err := row.Scan(&set.ID, &set.ProjectID, &set.ProjectName, &set.Name, &set.SourceLocale, &set.TargetLocale, &set.StringCount, &set.CreatedAt)
		set.EstimatedCalls = EstimateCalls(set.StringCount)
		return set, err
	})
}

// NewTestSet is what a caller asks for. Size is DefaultTestStrings when it is nil.
type NewTestSet struct {
	ProjectID    string `json:"projectId"`
	Name         string `json:"name"`
	TargetLocale string `json:"targetLocale"`
	Size         *int   `json:"size"`
}

// checkTestSet gives the input to create the set with.
func (s *Service) checkTestSet(ctx context.Context, organizationID, userID string, in NewTestSet) (TestSetInput, error) {
	name, err := cleanName(in.Name)
	if err != nil {
		return TestSetInput{}, err
	}
	size := DefaultTestStrings
	if in.Size != nil {
		size = *in.Size
	}
	if size < MinTestStrings || size > MaxTestStrings {
		return TestSetInput{}, invalid("invalid_size", "A test set has between "+strconv.Itoa(MinTestStrings)+" and "+strconv.Itoa(MaxTestStrings)+" strings")
	}
	var sourceLocale *string
	var targetLocales []string
	err = s.DB.QueryRow(ctx, `
        select source_locale, target_locales from projects
        where id = $1 and organization_id = $2 and source = 'native'`, in.ProjectID, organizationID).Scan(&sourceLocale, &targetLocales)
	if errors.Is(err, pgx.ErrNoRows) {
		return TestSetInput{}, notFound("project_not_found", "Project not found")
	}
	if err != nil {
		return TestSetInput{}, err
	}
	if sourceLocale == nil || !slices.Contains(targetLocales, in.TargetLocale) {
		return TestSetInput{}, invalid("invalid_target_locale", "Choose one of the project's target languages")
	}
	return TestSetInput{
		OrganizationID: organizationID, ProjectID: in.ProjectID, Name: name,
		SourceLocale: *sourceLocale, TargetLocale: in.TargetLocale, Size: size, UserID: userID,
	}, nil
}

// CreateTestSet samples a project's approved translations.
func (s *Service) CreateTestSet(ctx context.Context, organizationID, userID string, in NewTestSet) (TestSet, error) {
	input, err := s.checkTestSet(ctx, organizationID, userID, in)
	if err != nil {
		return TestSet{}, err
	}
	return s.sampleTestSet(ctx, input)
}

func (s *Service) sampleTestSet(ctx context.Context, input TestSetInput) (TestSet, error) {
	id, _, err := CreateTestSet(ctx, s.DB, input)
	if errors.Is(err, ErrTooFewStrings) {
		return TestSet{}, refuse(http.StatusConflict, "too_few_approved_translations",
			"People must have approved at least "+strconv.Itoa(MinTestStrings)+" different strings in this language")
	}
	if err != nil {
		return TestSet{}, err
	}
	return s.testSet(ctx, input.OrganizationID, id)
}

func (s *Service) testSet(ctx context.Context, organizationID, id string) (TestSet, error) {
	sets, err := s.TestSets(ctx, organizationID, id)
	if err != nil {
		return TestSet{}, err
	}
	if len(sets) == 0 {
		return TestSet{}, notFound(CodeTestSetNotFound, "Test set not found")
	}
	return sets[0], nil
}

// SavedVersion is a version with its name.
type SavedVersion struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Model string `json:"model"`
	// BasePrompt is null when the version uses the prompt of file translation jobs.
	BasePrompt   *string   `json:"basePrompt"`
	Instructions string    `json:"instructions"`
	ExampleCount int       `json:"exampleCount"`
	CreatedAt    time.Time `json:"createdAt"`
}

const versionColumns = `id::text, name, model, base_prompt, instructions, example_count, created_at`

func scanVersion(row pgx.CollectableRow) (SavedVersion, error) {
	var version SavedVersion
	err := row.Scan(&version.ID, &version.Name, &version.Model, &version.BasePrompt, &version.Instructions, &version.ExampleCount, &version.CreatedAt)
	return version, err
}

// Versions gives the newest versions, or those with the ids.
func (s *Service) Versions(ctx context.Context, organizationID string, ids ...string) ([]SavedVersion, error) {
	limit := max(ListLimit, len(ids))
	rows, err := s.DB.Query(ctx, `
        select `+versionColumns+` from eval_versions
        where organization_id = $1 and ($2::text[] is null or id = any($2::text[]::uuid[]))
        order by created_at desc, id limit $3`, organizationID, ids, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanVersion)
}

// NewVersion is what a caller asks for. An empty BasePrompt means the prompt of file translation jobs.
type NewVersion struct {
	Name         string `json:"name"`
	Model        string `json:"model"`
	BasePrompt   string `json:"basePrompt"`
	Instructions string `json:"instructions"`
	ExampleCount int    `json:"exampleCount"`
}

func (v NewVersion) clean() (NewVersion, error) {
	var err error
	if v.Name, err = cleanName(v.Name); err != nil {
		return v, err
	}
	if v.Model, err = cleanModel(v.Model); err != nil {
		return v, err
	}
	v.BasePrompt, v.Instructions = strings.TrimSpace(v.BasePrompt), strings.TrimSpace(v.Instructions)
	if utf8.RuneCountInString(v.BasePrompt) > promptMaxLength || utf8.RuneCountInString(v.Instructions) > promptMaxLength {
		return v, invalid("prompt_too_long", "A prompt has at most "+strconv.Itoa(promptMaxLength)+" characters")
	}
	if IsEngine(v.Model) && (v.BasePrompt != "" || v.Instructions != "" || v.ExampleCount != 0) {
		return v, invalid("engine_takes_no_prompt", "A translation engine takes no prompt, instructions or examples")
	}
	if v.ExampleCount < 0 || v.ExampleCount > MaxExamples {
		return v, invalid("invalid_example_count", "Send between 0 and "+strconv.Itoa(MaxExamples)+" examples with a string")
	}
	return v, nil
}

// CreateVersion saves a version. Versions never change, so that a run's result keeps its meaning.
func (s *Service) CreateVersion(ctx context.Context, organizationID, userID string, in NewVersion) (SavedVersion, error) {
	in, err := in.clean()
	if err != nil {
		return SavedVersion{}, err
	}
	rows, err := s.DB.Query(ctx, `
        insert into eval_versions (organization_id, name, model, base_prompt, instructions, example_count, created_by_user_id)
        values ($1, $2, $3, nullif($4, ''), $5, $6, $7) returning `+versionColumns,
		organizationID, in.Name, in.Model, in.BasePrompt, in.Instructions, in.ExampleCount, userID)
	if err != nil {
		return SavedVersion{}, err
	}
	return pgx.CollectExactlyOneRow(rows, scanVersion)
}

// findOrCreateVersion uses a version again that has the same name and settings.
func (s *Service) findOrCreateVersion(ctx context.Context, organizationID, userID string, in NewVersion) (string, error) {
	var id string
	err := s.DB.QueryRow(ctx, `
        select id::text from eval_versions
        where organization_id = $1 and name = $2 and model = $3 and coalesce(base_prompt, '') = $4 and instructions = $5 and example_count = $6
        order by created_at, id limit 1`,
		organizationID, in.Name, in.Model, in.BasePrompt, in.Instructions, in.ExampleCount).Scan(&id)
	if !errors.Is(err, pgx.ErrNoRows) {
		return id, err
	}
	version, err := s.CreateVersion(ctx, organizationID, userID, in)
	return version.ID, err
}

// Run is one comparison of two versions on a test set.
type Run struct {
	ID                 string `json:"id"`
	ProjectID          string `json:"projectId"`
	TestSetID          string `json:"testSetId"`
	BaselineVersionID  string `json:"baselineVersionId"`
	CandidateVersionID string `json:"candidateVersionId"`
	JudgeModel         string `json:"judgeModel"`
	Status             string `json:"status"`
	// Waiting is a RunPreparing whose turn hasn't come.
	Waiting bool `json:"waiting"`
	// BatchID is set for a run that was started together with others.
	BatchID       *string         `json:"batchId"`
	FailureCode   *string         `json:"failureCode"`
	CallLimit     int             `json:"callLimit"`
	CallsUsed     int             `json:"callsUsed"`
	PromptVersion string          `json:"promptVersion"`
	ChunksTotal   int             `json:"chunksTotal"`
	ChunksSettled int             `json:"chunksSettled"`
	Summary       json.RawMessage `json:"summary"`
	CreatedAt     time.Time       `json:"createdAt"`
	CompletedAt   *time.Time      `json:"completedAt"`
}

// RunFilter picks runs. An empty ProjectID means every project.
type RunFilter struct {
	ProjectID     string
	Limit, Offset int
}

const runColumns = `id::text, project_id, test_set_id::text, baseline_version_id::text, candidate_version_id::text, judge_model,
    status, (status = 'preparing' and started_at is null), batch_id::text, failure_code, call_limit, calls_used, prompt_version, chunks_total, chunks_settled, summary, created_at, completed_at`

func scanRun(row pgx.CollectableRow) (Run, error) {
	var run Run
	var summary []byte
	err := row.Scan(&run.ID, &run.ProjectID, &run.TestSetID, &run.BaselineVersionID, &run.CandidateVersionID, &run.JudgeModel,
		&run.Status, &run.Waiting, &run.BatchID, &run.FailureCode, &run.CallLimit, &run.CallsUsed, &run.PromptVersion, &run.ChunksTotal, &run.ChunksSettled,
		&summary, &run.CreatedAt, &run.CompletedAt)
	run.Summary = summary
	return run, err
}

// Runs gives a page of runs, newest first, and how many there are.
func (s *Service) Runs(ctx context.Context, organizationID string, filter RunFilter) ([]Run, int, error) {
	var total int
	if err := s.DB.QueryRow(ctx, `
        select count(*) from eval_runs where organization_id = $1 and ($2 = '' or project_id = $2)`,
		organizationID, filter.ProjectID).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.DB.Query(ctx, `
        select `+runColumns+` from eval_runs
        where organization_id = $1 and ($2 = '' or project_id = $2)
        order by created_at desc, id limit $3 offset $4`, organizationID, filter.ProjectID, filter.Limit, filter.Offset)
	if err != nil {
		return nil, 0, err
	}
	runs, err := pgx.CollectRows(rows, scanRun)
	return runs, total, err
}

// Run gives one run of the workspace.
func (s *Service) Run(ctx context.Context, organizationID, id string) (Run, error) {
	id, err := parseRunID(id)
	if err != nil {
		return Run{}, err
	}
	rows, err := s.DB.Query(ctx, `select `+runColumns+` from eval_runs where organization_id = $1 and id = $2`, organizationID, id)
	if err != nil {
		return Run{}, err
	}
	run, err := pgx.CollectExactlyOneRow(rows, scanRun)
	if errors.Is(err, pgx.ErrNoRows) {
		return Run{}, notFound(CodeRunNotFound, "Eval not found")
	}
	return run, err
}

// RunParts gives the versions and test sets that runs are about, however old they are, so that
// callers can name them.
func (s *Service) RunParts(ctx context.Context, organizationID string, runs []Run) ([]SavedVersion, []TestSet, error) {
	if len(runs) == 0 {
		return []SavedVersion{}, []TestSet{}, nil
	}
	versionIDs, setIDs := make([]string, 0, 2*len(runs)), make([]string, 0, len(runs))
	for _, run := range runs {
		versionIDs = append(versionIDs, run.BaselineVersionID, run.CandidateVersionID)
		setIDs = append(setIDs, run.TestSetID)
	}
	versions, err := s.Versions(ctx, organizationID, versionIDs...)
	if err != nil {
		return nil, nil, err
	}
	sets, err := s.TestSets(ctx, organizationID, setIDs...)
	return versions, sets, err
}

// NewRun is what a caller asks for. An empty JudgeModel means DefaultJudge, and a nil CallLimit
// means DefaultCallLimit.
type NewRun struct {
	TestSetID          string `json:"testSetId"`
	BaselineVersionID  string `json:"baselineVersionId"`
	CandidateVersionID string `json:"candidateVersionId"`
	JudgeModel         string `json:"judgeModel"`
	CallLimit          *int   `json:"callLimit"`
}

func (s *Service) requireQueue() error {
	if s.Queue == nil {
		return refuse(http.StatusServiceUnavailable, "evals_unavailable", "Evals are not available right now")
	}
	return nil
}

func chooseJudge(judge, baselineModel, candidateModel string) (string, error) {
	if strings.TrimSpace(judge) == "" {
		return DefaultJudge(baselineModel, candidateModel), nil
	}
	judge, err := cleanModel(judge)
	if err != nil {
		return "", err
	}
	if IsEngine(judge) {
		return "", invalid("engine_cannot_judge", "Choose an AI model as the judge, not a translation engine")
	}
	if !IndependentJudge(judge, baselineModel, candidateModel) {
		return "", invalid("judge_not_independent", "Choose a judge from another provider than both versions' models")
	}
	return judge, nil
}

func (s *Service) requireAI(ctx context.Context, organizationID, projectID string) error {
	disabledBy, err := aipolicy.Read(ctx, s.DB, organizationID, projectID)
	if err != nil {
		return err
	}
	if disabledBy != aipolicy.On {
		return refuse(http.StatusForbidden, aipolicy.CodeDisabled, disabledBy.Message())
	}
	return nil
}

var errTooManyRuns = refuse(http.StatusConflict, CodeTooManyRuns, "Wait for a running eval to finish, or cancel it")

// CreateRun starts a run of two saved versions.
func (s *Service) CreateRun(ctx context.Context, organizationID, userID string, in NewRun) (Run, error) {
	if err := s.requireQueue(); err != nil {
		return Run{}, err
	}
	testSetID, err := parseID(in.TestSetID, CodeTestSetNotFound, "Test set not found")
	if err != nil {
		return Run{}, err
	}
	versions, err := s.runVersions(ctx, organizationID, in.BaselineVersionID, in.CandidateVersionID)
	if err != nil {
		return Run{}, err
	}
	set, err := s.testSet(ctx, organizationID, testSetID)
	if err != nil {
		return Run{}, err
	}
	judge, err := chooseJudge(in.JudgeModel, versions[0].Model, versions[1].Model)
	if err != nil {
		return Run{}, err
	}
	// Twice the default leaves room for a version whose answers are often sent back.
	callLimit, highestLimit := DefaultCallLimit(set.StringCount), 2*DefaultCallLimit(set.StringCount)
	if in.CallLimit != nil {
		callLimit = *in.CallLimit
	}
	if callLimit < 1 || callLimit > highestLimit {
		return Run{}, invalid("invalid_call_limit", "The call limit for this test set is between 1 and "+strconv.Itoa(highestLimit))
	}
	if err := s.requireAI(ctx, organizationID, set.ProjectID); err != nil {
		return Run{}, err
	}

	var runID string
	err = s.DB.QueryRow(ctx, `
        insert into eval_runs (organization_id, project_id, test_set_id, baseline_version_id, candidate_version_id, judge_model, call_limit, created_by_user_id)
        select $1, $2, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8
        where (select count(*) from eval_runs where organization_id = $1 and status in ('preparing', 'running') and started_at is not null) < $9
        returning id::text`,
		organizationID, set.ProjectID, testSetID, versions[0].ID, versions[1].ID, judge, callLimit, userID, MaxWorkingRuns).Scan(&runID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Run{}, errTooManyRuns
	}
	if err != nil {
		return Run{}, err
	}
	if err := s.publishRun(ctx, runID); err != nil {
		return Run{}, err
	}
	return s.Run(ctx, organizationID, runID)
}

// Comparison describes a run whole, for callers that don't save test sets and versions first.
type Comparison struct {
	// TestSetID uses an earlier test set. Otherwise TestSet describes a new one.
	TestSetID           string
	TestSet             NewTestSet
	Baseline, Candidate NewVersion
	JudgeModel          string
}

// Compare starts a run of two versions that need not exist yet. Everything is checked before
// anything is saved, so that a refused request leaves nothing behind.
func (s *Service) Compare(ctx context.Context, organizationID, userID string, in Comparison) (Run, error) {
	if err := s.requireQueue(); err != nil {
		return Run{}, err
	}
	baseline, err := in.Baseline.clean()
	if err != nil {
		return Run{}, err
	}
	candidate, err := in.Candidate.clean()
	if err != nil {
		return Run{}, err
	}
	unnamed := candidate
	unnamed.Name = baseline.Name
	if unnamed == baseline {
		return Run{}, invalid("same_version", "Both versions are the same. Change the model, prompt, instructions or examples of one")
	}
	judge, err := chooseJudge(in.JudgeModel, baseline.Model, candidate.Model)
	if err != nil {
		return Run{}, err
	}

	var newSet TestSetInput
	var set TestSet
	projectID := in.TestSet.ProjectID
	if in.TestSetID == "" {
		newSet, err = s.checkTestSet(ctx, organizationID, userID, in.TestSet)
	} else {
		var id string
		if id, err = parseID(in.TestSetID, CodeTestSetNotFound, "Test set not found"); err == nil {
			set, err = s.testSet(ctx, organizationID, id)
			projectID = set.ProjectID
		}
	}
	if err != nil {
		return Run{}, err
	}
	if err := s.requireAI(ctx, organizationID, projectID); err != nil {
		return Run{}, err
	}
	// CreateRun checks this again, for requests that arrive together.
	var working int
	if err := s.DB.QueryRow(ctx, `
        select count(*) from eval_runs where organization_id = $1 and status in ('preparing', 'running') and started_at is not null`, organizationID).Scan(&working); err != nil {
		return Run{}, err
	}
	if working >= MaxWorkingRuns {
		return Run{}, errTooManyRuns
	}

	if in.TestSetID == "" {
		if set, err = s.sampleTestSet(ctx, newSet); err != nil {
			return Run{}, err
		}
	}
	baselineID, err := s.findOrCreateVersion(ctx, organizationID, userID, baseline)
	if err != nil {
		return Run{}, err
	}
	candidateID, err := s.findOrCreateVersion(ctx, organizationID, userID, candidate)
	if err != nil {
		return Run{}, err
	}
	return s.CreateRun(ctx, organizationID, userID, NewRun{
		TestSetID: set.ID, BaselineVersionID: baselineID, CandidateVersionID: candidateID, JudgeModel: judge,
	})
}

func (s *Service) publishRun(ctx context.Context, runID string) error {
	// A client that leaves must not leave a run behind that nobody works on.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), publishTimeout)
	defer cancel()
	err := s.Queue.Publish(ctx, Message{Kind: KindPrepare, RunID: runID})
	if err == nil {
		return nil
	}
	slog.WarnContext(ctx, "eval_run_start_failed", "run_id", runID, "error", err)
	if _, updateErr := s.DB.Exec(context.WithoutCancel(ctx), `
        update eval_runs set status = 'failed', failure_code = $2, completed_at = now()
        where id = $1 and status = 'preparing'`, runID, CodeQueueUnavailable); updateErr != nil {
		return updateErr
	}
	return refuse(http.StatusServiceUnavailable, "eval_start_failed", "The eval could not be started. Try again.")
}

// CancelRun ends a run. Its next model call is refused; what was compared so far stays readable.
func (s *Service) CancelRun(ctx context.Context, organizationID, id string) (Run, error) {
	id, err := parseRunID(id)
	if err != nil {
		return Run{}, err
	}
	tag, err := s.DB.Exec(ctx, `
        update eval_runs set status = 'cancelled', completed_at = now()
        where id = $1 and organization_id = $2 and status in ('preparing', 'running')`, id, organizationID)
	if err != nil {
		return Run{}, err
	}
	run, err := s.Run(ctx, organizationID, id)
	if err != nil {
		return Run{}, err
	}
	if tag.RowsAffected() == 0 {
		return Run{}, refuse(http.StatusConflict, CodeRunEnded, "This eval has already ended")
	}
	s.startWaiting(ctx, organizationID)
	return run, nil
}

// StringResult is what became of one string of a run.
type StringResult struct {
	StringID      string `json:"stringId"`
	Key           string `json:"key"`
	SourceText    string `json:"sourceText"`
	ReferenceText string `json:"referenceText"`
	// ReferenceFromAI means that the approved text is an AI draft nobody changed.
	ReferenceFromAI bool            `json:"referenceFromAI"`
	Baseline        json.RawMessage `json:"baseline"`
	Candidate       json.RawMessage `json:"candidate"`
	Winner          *string         `json:"winner"`
	DecidedBy       *string         `json:"decidedBy"`
	// Problem and Reason say what the judge found wrong with the losing translation.
	Problem     *string `json:"problem"`
	Reason      *string `json:"reason"`
	FailureCode *string `json:"failureCode"`
}

// ResultFilter picks a run's strings. Winner is Baseline, Candidate, Tie, "none" for those that
// couldn't be compared, or empty for all.
type ResultFilter struct {
	Winner        string
	Limit, Offset int
}

// Results gives a page of a run's strings, those the candidate lost first, because they are what to
// read, and how many there are.
func (s *Service) Results(ctx context.Context, organizationID, runID string, filter ResultFilter) ([]StringResult, int, error) {
	if filter.Winner != "" && !slices.Contains([]string{Baseline, Candidate, Tie, "none"}, filter.Winner) {
		return nil, 0, invalid("invalid_query", "winner must be baseline, candidate, tie or none")
	}
	run, err := s.Run(ctx, organizationID, runID)
	if err != nil {
		return nil, 0, err
	}
	var total int
	if err := s.DB.QueryRow(ctx, `
        select count(*) from eval_results where run_id = $1 and ($2 = '' or coalesce(winner, 'none') = $2)`,
		run.ID, filter.Winner).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.DB.Query(ctx, `
        select t.id::text, t.key, t.source_text, t.reference_text, coalesce(t.reference_origin = 'machine', false), e.baseline, e.candidate, e.winner, e.decided_by,
          case when e.winner is not null then e.problem end, case when e.winner is not null then e.reason end, e.failure_code
        from eval_results e join eval_test_strings t on t.id = e.test_string_id
        where e.run_id = $1 and ($2 = '' or coalesce(e.winner, 'none') = $2)
        order by case e.winner when 'baseline' then 0 when 'candidate' then 1 when 'tie' then 2 else 3 end, t.ordinal
        limit $3 offset $4`, run.ID, filter.Winner, filter.Limit, filter.Offset)
	if err != nil {
		return nil, 0, err
	}
	results, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (StringResult, error) {
		var result StringResult
		var baseline, candidate []byte
		err := row.Scan(&result.StringID, &result.Key, &result.SourceText, &result.ReferenceText, &result.ReferenceFromAI, &baseline, &candidate,
			&result.Winner, &result.DecidedBy, &result.Problem, &result.Reason, &result.FailureCode)
		result.Baseline, result.Candidate = baseline, candidate
		return result, err
	})
	return results, total, err
}
