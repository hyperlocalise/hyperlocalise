package evals

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"maps"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/chunktranslate"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/projecttm"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// saveTimeout is the time to save what models answered, also when the invocation is out of time.
const saveTimeout = 20 * time.Second

// Worker works through runs.
type Worker struct {
	Pool *pgxpool.Pool
	// Translate calls a model of the AI Gateway (translator.Tool.Translate).
	Translate chunktranslate.Func
	// Engine calls a translation engine (WebEngine). Without it, runs with one are refused.
	Engine EngineFunc
	// Autumn and Guidelines get a project's guidelines the way file translation jobs do.
	Autumn     *autumn.Client
	Guidelines promptctx.GuidelineRetriever
	// Concurrency is how many calls a chunk makes at once to each version's model.
	Concurrency int
	// ModelTime is how long a chunk may wait for models.
	ModelTime time.Duration
}

func (w *Worker) store() store { return store{pool: w.Pool} }

// Prepare reads the project's part of the prompt and plans the run's chunks. No chunks and no error
// means that there was nothing to do, or that the run was refused with the returned code.
func (w *Worker) Prepare(ctx context.Context, runID string) (chunkIDs []string, refusedCode string, err error) {
	r, found, err := w.store().loadRun(ctx, runID)
	if err != nil || !found || r.Status != RunPreparing {
		return nil, "", err
	}
	disabledBy, err := aipolicy.Read(ctx, w.Pool, r.OrganizationID, r.ProjectID)
	if err != nil {
		return nil, "", err
	}
	if disabledBy != aipolicy.On {
		return nil, aipolicy.CodeDisabled, w.store().failPreparing(ctx, runID, aipolicy.CodeDisabled)
	}
	if code, err := w.checkEngines(ctx, r); err != nil {
		return nil, "", err
	} else if code != "" {
		return nil, code, w.store().failPreparing(ctx, runID, code)
	}
	if r.Context, err = w.runContext(ctx, r); err != nil {
		return nil, "", err
	}
	chunkIDs, _, err = w.store().commitPlan(ctx, r, promptctx.PromptVersion())
	return chunkIDs, "", err
}

// FailPrepare fails a run that Prepare could not get through.
func (w *Worker) FailPrepare(ctx context.Context, runID string) error {
	return w.store().failPreparing(ctx, runID, CodePrepareFailed)
}

// runContext is what a file translation job with the test set's strings would tell the model.
func (w *Worker) runContext(ctx context.Context, r run) (RunContext, error) {
	var out RunContext
	var translationContext *string
	var patterns []string
	if err := w.Pool.QueryRow(ctx, `
select name, translation_context, placeholder_patterns from projects where id = $1`, r.ProjectID).
		Scan(&out.Prompt.ProjectName, &translationContext, &patterns); err != nil {
		return out, fmt.Errorf("read project: %w", err)
	}
	if translationContext != nil {
		out.Prompt.ProjectTranslationContext = *translationContext
	}
	out.PlaceholderPatterns = patterns

	policy, err := projecttm.LoadPretranslation(ctx, w.Pool, r.OrganizationID, r.ProjectID)
	if err != nil {
		return out, fmt.Errorf("read translation settings: %w", err)
	}
	out.StrictTerminology = policy.StrictTerminology

	rows, err := w.Pool.Query(ctx, `
select source_text from eval_test_strings where test_set_id = $1::uuid order by ordinal`, r.TestSetID)
	if err != nil {
		return out, fmt.Errorf("read test strings: %w", err)
	}
	texts, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return out, fmt.Errorf("read test strings: %w", err)
	}
	sourceText := strings.Join(texts, "\n")
	pairs, err := promptctx.ListGlossaryTermsForProject(ctx, w.Pool, promptctx.ProjectGlossaryQuery{
		OrganizationID: r.OrganizationID, ProjectID: r.ProjectID,
		SourceLocale: r.SourceLocale, TargetLocales: []string{r.TargetLocale},
		MaxPairs: promptctx.FileTranslationGlossaryPairLimit,
	})
	if err != nil {
		return out, fmt.Errorf("read glossary: %w", err)
	}
	out.Prompt.GlossaryTerms = promptctx.FileJobGlossaryTerms(pairs, sourceText)
	out.Prompt.KnowledgeMemory = promptctx.LoadTranslationGuidelines(ctx, w.Guidelines,
		autumn.IsBooleanFeatureEnabled(ctx, w.Autumn, r.OrganizationID, autumn.Guidelines),
		promptctx.GuidelineInput{
			OrganizationID: r.OrganizationID, ProjectID: r.ProjectID, TargetLocales: []string{r.TargetLocale},
			SourceText: promptctx.GuidelineSourceText(sourceText),
		}).Text
	return out, nil
}

// ChunkResult is what one delivery of a chunk did.
type ChunkResult struct {
	// Skipped means that the chunk or its run had already ended.
	Skipped bool
	// Settled is false when strings are left for another delivery.
	Settled bool
	// Strings and Compared count the chunk's strings and those with a verdict.
	Strings, Compared int
	// Usage is this delivery's, without earlier ones'.
	Usage ChunkUsage
	// FailureCodes counts why strings have no verdict.
	FailureCodes map[string]int
	// Summary is set when the chunk ended its run.
	Summary *Summary
}

// Chunk compares a chunk's strings. final is true on the chunk's last delivery, which settles it
// whatever is missing.
func (w *Worker) Chunk(ctx context.Context, runID, chunkID string, final bool) (ChunkResult, error) {
	r, found, err := w.store().loadRun(ctx, runID)
	if err != nil {
		return ChunkResult{}, err
	}
	if !found || r.Status != RunRunning {
		return ChunkResult{Skipped: true}, nil
	}
	items, earlier, found, err := w.store().receiveChunk(ctx, runID, chunkID)
	if err != nil {
		return ChunkResult{}, err
	}
	if !found {
		return ChunkResult{Skipped: true}, nil
	}

	modelCtx, cancel := context.WithTimeout(ctx, w.ModelTime)
	defer cancel()
	c := &comparison{worker: w, run: r, items: items, reasons: make([]string, len(items))}
	if err := c.translate(modelCtx); err != nil {
		return ChunkResult{}, err
	}
	c.judge(modelCtx)

	out := ChunkResult{Settled: true, Strings: len(items), Usage: c.usage, FailureCodes: map[string]int{}}
	for i := range items {
		if !items[i].settled() {
			c.reasons[i] = cmp.Or(c.reasons[i], CodeNoAnswer)
			out.FailureCodes[c.reasons[i]]++
			if final {
				items[i].FailureCode = c.reasons[i]
			} else {
				out.Settled = false
			}
		} else if items[i].FailureCode != "" {
			out.FailureCodes[items[i].FailureCode]++
		}
		if items[i].Winner != "" {
			out.Compared++
		}
	}
	// The models have been paid for: what they answered is saved even when time is up.
	saveCtx, cancelSave := context.WithTimeout(context.WithoutCancel(ctx), saveTimeout)
	defer cancelSave()
	done, err := w.store().saveChunk(saveCtx, runID, chunkID, items, earlier.plus(c.usage), out.Settled)
	if err != nil {
		return out, err
	}
	out.Skipped, out.Summary = !done.Saved, done.Summary
	return out, nil
}

// comparison is one delivery's work on a chunk.
type comparison struct {
	worker *Worker
	run    run
	items  []testString
	// reasons says for each string without a verdict why it has none yet.
	reasons []string
	mu      sync.Mutex
	usage   ChunkUsage
}

// call makes a counted model call and adds what it took to usage.
func (c *comparison) call(usage *Usage) chunktranslate.Func {
	return func(ctx context.Context, request translator.Request) (string, error) {
		if err := c.worker.store().reserveCall(ctx, c.run); err != nil {
			return "", err
		}
		// Collected per call: a string that is asked again would keep only its last call's tokens.
		var tokens translator.Usage
		started := time.Now()
		answer, err := c.worker.Translate(translator.WithUsageCollector(ctx, &tokens), request)
		c.mu.Lock()
		defer c.mu.Unlock()
		usage.Calls++
		usage.InputTokens += tokens.InputTokens
		usage.OutputTokens += tokens.OutputTokens
		usage.Milliseconds += time.Since(started).Milliseconds()
		return answer, err
	}
}

// translate gets both versions' missing answers.
func (c *comparison) translate(ctx context.Context) error {
	texts := make([]string, len(c.items))
	for i, item := range c.items {
		texts[i] = item.SourceText
	}
	examples := make([][]promptctx.TranslationExample, len(c.items))
	if max(c.run.Baseline.ExampleCount, c.run.Candidate.ExampleCount) > 0 {
		var err error
		examples, err = loadExamples(ctx, c.worker.Pool, c.run.ProjectID, c.run.TestSetID, c.run.SourceLocale, c.run.TargetLocale, texts)
		if err != nil {
			return err
		}
	}

	var baseline, candidate map[string]Answer
	var baselineReasons, candidateReasons map[string]string
	var wg sync.WaitGroup
	wg.Go(func() {
		baseline, baselineReasons = c.translateWith(ctx, c.run.Baseline, &c.usage.Baseline, texts, examples, func(r result) bool { return r.Baseline == nil })
	})
	wg.Go(func() {
		candidate, candidateReasons = c.translateWith(ctx, c.run.Candidate, &c.usage.Candidate, texts, examples, func(r result) bool { return r.Candidate == nil })
	})
	wg.Wait()

	for i := range c.items {
		item := &c.items[i]
		if answer, ok := baseline[item.ID]; ok {
			item.Baseline = &answer
		}
		if answer, ok := candidate[item.ID]; ok {
			item.Candidate = &answer
		}
		for _, reasons := range []map[string]string{candidateReasons, baselineReasons} {
			if reason := reasons[item.ID]; reason != "" {
				c.reasons[i] = reason
			}
		}
	}
	return nil
}

// translateWith asks one version for the answers that are missing. reasons says why a string still
// has none.
func (c *comparison) translateWith(
	ctx context.Context, version Version, usage *Usage, texts []string, examples [][]promptctx.TranslationExample, missing func(result) bool,
) (answers map[string]Answer, reasons map[string]string) {
	// A key may appear in several files, so the strings go by their position here.
	var pending []chunktranslate.PendingString
	byKey := map[string]testString{}
	for i, item := range c.items {
		if item.settled() || !missing(item.result) {
			continue
		}
		key := item.ID
		byKey[key] = item
		pending = append(pending, chunktranslate.PendingString{
			Key: key, ContextKey: item.Key, SourceText: item.SourceText, SourceExtension: item.SourceExtension,
			Examples: examples[i][:min(len(examples[i]), version.ExampleCount)],
		})
	}
	if len(pending) == 0 {
		return nil, nil
	}
	answers, reasons = map[string]Answer{}, map[string]string{}
	translate := c.call(usage)
	if IsEngine(version.Model) {
		asked := c.askEngine(ctx, version, usage, pending)
		// What came back is checked the way a model's answer is.
		translate, pending = asked.translate, asked.answered
		maps.Copy(answers, asked.failed)
		maps.Copy(reasons, asked.unanswered)
	}
	translated := chunktranslate.Run(ctx, translate, chunktranslate.Work{
		Locale: c.run.TargetLocale, SourceLocale: c.run.SourceLocale, Model: version.Model,
		StrictTerminology: c.run.Context.StrictTerminology,
		Prompt: promptctx.ChunkPrompt{
			Context: c.run.Context.Prompt, Locale: c.run.TargetLocale, SourceTexts: texts,
			Instructions: version.Instructions, PlaceholderPatterns: c.run.Context.PlaceholderPatterns,
			BaseInstructions: version.BasePrompt,
		},
	}, pending, c.worker.Concurrency)

	for key := range byKey {
		if _, failed := answers[key]; !failed && reasons[key] == "" {
			reasons[key] = CodeNoAnswer
		}
	}
	maps.Copy(reasons, translated.UnansweredCodes)
	for _, decision := range translated.Decisions {
		if decision.Status == promptctx.SegmentPending {
			continue
		}
		delete(reasons, decision.Key)
		answers[decision.Key] = Answer{
			Text: decision.Text, Status: decision.Status, FailureCode: decision.FailureCode,
			Similarity: memoryinterchange.MatchScore(decision.Text, byKey[decision.Key].ReferenceText),
		}
	}
	return answers, reasons
}

// judge decides every pair that has both answers.
func (c *comparison) judge(ctx context.Context) {
	limit := make(chan struct{}, max(1, c.worker.Concurrency))
	var wg sync.WaitGroup
	for i := range c.items {
		item := &c.items[i]
		if item.settled() || item.Baseline == nil || item.Candidate == nil || item.decideByChecks() {
			continue
		}
		wg.Go(func() {
			limit <- struct{}{}
			defer func() { <-limit }()
			c.judgePair(ctx, i)
		})
	}
	wg.Wait()
}

// decideByChecks decides a pair that needs no judge, and reports whether it did.
func (r *result) decideByChecks() bool {
	for _, answer := range []*Answer{r.Baseline, r.Candidate} {
		// Only an answer that broke the format counts against a version. One that never came, for
		// example because the call limit was reached, says nothing about its quality.
		if answer.Status == promptctx.SegmentFailed && answer.FailureCode != validationFailure {
			r.FailureCode = answer.FailureCode
			return true
		}
	}
	switch {
	case r.Baseline.passed() && r.Candidate.passed():
		if r.Baseline.Text != r.Candidate.Text {
			return false
		}
		r.Winner, r.DecidedBy = Tie, ByIdentical
	case r.Baseline.passed():
		r.Winner, r.DecidedBy = Baseline, ByChecks
	case r.Candidate.passed():
		r.Winner, r.DecidedBy = Candidate, ByChecks
	default:
		r.Winner, r.DecidedBy = Tie, ByChecks
	}
	return true
}

// judgePair asks the judge twice, each version shown first once. A version wins only when both
// answers name it, so a judge that prefers what it reads first decides nothing. The reason is the
// first answer's that names the winner.
func (c *comparison) judgePair(ctx context.Context, i int) {
	item := &c.items[i]
	for _, order := range []struct {
		baselineFirst bool
		verdict       *string
	}{{true, &item.JudgeBaselineFirst}, {false, &item.JudgeCandidateFirst}} {
		if *order.verdict != "" {
			continue
		}
		first, second := item.Baseline.Text, item.Candidate.Text
		if !order.baselineFirst {
			first, second = second, first
		}
		approved := item.ReferenceText
		if item.ReferenceFromAI {
			approved = ""
		}
		request, err := judgeRequest(c.run.JudgeModel, judgeInput{
			SourceLocale: c.run.SourceLocale, TargetLocale: c.run.TargetLocale,
			ProjectContext: c.run.Context.Prompt.ProjectTranslationContext,
			Guidelines:     c.run.Context.Prompt.KnowledgeMemory,
			Glossary:       judgeTerms(c.run.Context.Prompt, c.run.TargetLocale, item.SourceText),
			SourceText:     item.SourceText, ApprovedTranslation: approved, First: first, Second: second,
		})
		var answer verdict
		if err == nil {
			answer, err = ask(ctx, c.call(&c.usage.Judge), request)
		}
		if err != nil {
			code, retry := judgeFailure(err)
			if retry {
				c.reasons[i] = code
			} else {
				item.FailureCode = code
			}
			return
		}
		*order.verdict = winnerOf(answer.pick, order.baselineFirst)
		if item.Reason == "" && item.Problem == "" {
			item.Problem, item.Reason = answer.problem, answer.reason
		}
	}
	item.Winner, item.DecidedBy = Tie, ByJudge
	if item.JudgeBaselineFirst == item.JudgeCandidateFirst {
		item.Winner = item.JudgeBaselineFirst
	}
	if item.Winner == Tie {
		item.Problem, item.Reason = "", ""
	}
}

// judgeFailure is the code of a judge's error, and whether another delivery may do better.
func judgeFailure(err error) (code string, retry bool) {
	if stopped, ok := errors.AsType[*chunktranslate.StopError](err); ok {
		return stopped.Code, false
	}
	if errors.Is(err, errJudgeUnreadable) {
		return CodeJudgeUnreadable, false
	}
	failure := translator.ClassifyFailure(err)
	return string(failure.Code), !failure.Permanent()
}

// Swept is what one sweep did.
type Swept struct {
	// Resend are the messages of chunks nothing works on any more, and of runs whose turn has come.
	Resend  []Message
	Failed  int64
	Stalled int
}

// Sweep looks after runs whose messages were lost. Every part runs even when another failed.
func (w *Worker) Sweep(ctx context.Context) (Swept, error) {
	var out Swept
	var unprepared, stalled, lost error
	out.Failed, unprepared = w.store().failUnprepared(ctx)
	out.Stalled, stalled = w.store().failStalled(ctx)
	out.Resend, lost = w.store().lostChunks(ctx)
	// Last, because runs that just ended make room.
	next, waiting := w.StartWaiting(ctx)
	out.Resend = append(out.Resend, next...)
	return out, errors.Join(unprepared, stalled, lost, waiting)
}

// StartWaiting gives the messages that start the runs whose turn has come.
func (w *Worker) StartWaiting(ctx context.Context) ([]Message, error) {
	return claimWaiting(ctx, w.Pool, "")
}
