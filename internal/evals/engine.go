package evals

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/chunktranslate"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/hyperlocalise/hyperlocalise/internal/webworkflow"
)

const (
	googleTranslate = "google_translate/google-translate"
	// engineActions is where the web app translates with an engine. It holds the workspaces' keys
	// (src/lib/providers/go-svc-engine-translation.ts).
	engineActions = "/api/internal/iris/ai-engine-action"
	// engineBatch is how many strings go in one request. Lara Think takes some seconds for each.
	engineBatch = 5
)

// engineModels are the machine translation engines, named as jobs name them
// (machineTranslationModelId in the web app). Every other model is the AI Gateway's.
var engineModels = []string{"lara/lara", "lara/lara-think-low", "deepl/deepl", googleTranslate}

// IsEngine reports whether a model is a machine translation engine, which takes the text alone.
func IsEngine(model string) bool { return slices.Contains(engineModels, model) }

// EngineRequest asks an engine for translations. Without texts it only checks that the workspace can
// use the engine for the languages.
type EngineRequest struct {
	OrganizationID, UserID     string
	Model                      string
	SourceLocale, TargetLocale string
	Texts                      []string
}

// EngineAnswer is what an engine made of one text, or why there is nothing.
type EngineAnswer struct {
	Text  string `json:"text"`
	Cause string `json:"cause"`
}

// EngineFunc gives one answer for each text. An *EngineRefusal means that asking again won't help.
type EngineFunc func(ctx context.Context, request EngineRequest) ([]EngineAnswer, error)

// EngineRefusal is why a workspace can't use an engine.
type EngineRefusal struct{ Code string }

func (e *EngineRefusal) Error() string { return "engine refused: " + e.Code }

// WebEngine translates through the web app, so that the keys of workspaces stay there.
func WebEngine(client webworkflow.Client) EngineFunc {
	return func(ctx context.Context, request EngineRequest) ([]EngineAnswer, error) {
		texts := request.Texts
		if texts == nil {
			texts = []string{}
		}
		result, _, err := client.Call(ctx, engineActions, "translate", map[string]any{
			"organizationId": request.OrganizationID, "userId": request.UserID, "model": request.Model,
			"sourceLocale": request.SourceLocale, "targetLocale": request.TargetLocale, "texts": texts,
		})
		if failure, ok := errors.AsType[*webworkflow.Error](err); ok && failure.Rejected {
			if failure.Code == CodeEngineLanguage {
				return nil, &EngineRefusal{Code: CodeEngineLanguage}
			}
			return nil, &EngineRefusal{Code: CodeEngineUnavailable}
		}
		if err != nil {
			return nil, fmt.Errorf("translate with engine: %w", err)
		}
		raw, err := json.Marshal(result)
		if err != nil {
			return nil, fmt.Errorf("read engine answers: %w", err)
		}
		var body struct {
			Translations []EngineAnswer `json:"translations"`
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			return nil, fmt.Errorf("read engine answers: %w", err)
		}
		if len(body.Translations) != len(texts) {
			return nil, fmt.Errorf("engine gave %d answers for %d texts", len(body.Translations), len(texts))
		}
		return body.Translations, nil
	}
}

func engineRequest(r run, model string, texts []string) EngineRequest {
	return EngineRequest{
		OrganizationID: r.OrganizationID, UserID: r.CreatedBy, Model: model,
		SourceLocale: r.SourceLocale, TargetLocale: r.TargetLocale, Texts: texts,
	}
}

// checkEngines gives the code to refuse a run with when the workspace can't use one of its engines.
func (w *Worker) checkEngines(ctx context.Context, r run) (refusedCode string, err error) {
	for _, model := range []string{r.Baseline.Model, r.Candidate.Model} {
		if !IsEngine(model) {
			continue
		}
		if w.Engine == nil {
			return CodeEngineUnavailable, nil
		}
		if _, err := w.Engine(ctx, engineRequest(r, model, nil)); err != nil {
			if refusal, ok := errors.AsType[*EngineRefusal](err); ok {
				return refusal.Code, nil
			}
			return "", err
		}
	}
	return "", nil
}

// engineAnswers is what one delivery got from an engine.
type engineAnswers struct {
	// answered are the strings with a text, which translate gives.
	answered  []chunktranslate.PendingString
	translate chunktranslate.Func
	// failed never get one, and unanswered may at the next delivery, by key.
	failed     map[string]Answer
	unanswered map[string]string
}

// askEngine translates strings with an engine. Each string counts as one call.
func (c *comparison) askEngine(ctx context.Context, version Version, usage *Usage, pending []chunktranslate.PendingString) engineAnswers {
	texts := map[string]string{}
	out := engineAnswers{
		failed: map[string]Answer{}, unanswered: map[string]string{},
		translate: func(_ context.Context, request translator.Request) (string, error) { return texts[request.Source], nil },
	}
	note := func(item chunktranslate.PendingString, code string) {
		if engineMayAnswerLater(code) {
			out.unanswered[item.Key] = code
			return
		}
		out.failed[item.Key] = Answer{Status: promptctx.SegmentFailed, FailureCode: code}
	}
	for batch := range slices.Chunk(pending, engineBatch) {
		var asked []chunktranslate.PendingString
		var sources []string
		for _, item := range batch {
			if err := c.worker.store().reserveCall(ctx, c.run); err != nil {
				note(item, engineFailure(ctx, err))
				continue
			}
			asked, sources = append(asked, item), append(sources, item.SourceText)
		}
		if len(asked) == 0 {
			continue
		}
		started := time.Now()
		answers, err := c.worker.Engine(ctx, engineRequest(c.run, version.Model, sources))
		c.mu.Lock()
		usage.Calls += len(asked)
		usage.Milliseconds += time.Since(started).Milliseconds()
		c.mu.Unlock()
		for i, item := range asked {
			switch {
			case err != nil:
				note(item, engineFailure(ctx, err))
			case answers[i].Cause != "":
				note(item, answers[i].Cause)
			default:
				texts[item.SourceText] = answers[i].Text
				out.answered = append(out.answered, item)
			}
		}
	}
	return out
}

// engineFailure is the code of a request that gave no answers.
func engineFailure(ctx context.Context, err error) string {
	if stopped, ok := errors.AsType[*chunktranslate.StopError](err); ok {
		return stopped.Code
	}
	if refusal, ok := errors.AsType[*EngineRefusal](err); ok {
		return refusal.Code
	}
	if ctx.Err() != nil {
		return string(translator.FailureTimeout)
	}
	return string(translator.FailureUnavailable)
}

// engineMayAnswerLater reports whether another delivery may do better. A key that the
// provider refused, a language it lacks and a stopped run stay as they are.
func engineMayAnswerLater(code string) bool {
	switch code {
	case string(translator.FailureRateLimited), string(translator.FailureTimeout), string(translator.FailureUnavailable), string(translator.FailureEmptyAnswer):
		return true
	case string(translator.FailureUnknown), string(translator.FailureRequestRejected):
		return true
	default:
		return false
	}
}
