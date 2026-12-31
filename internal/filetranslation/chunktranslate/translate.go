// Package chunktranslate translates a chunk's strings with a model and checks the answers: the
// format's checks, the chunk's glossary terms and the custom placeholders. File translation jobs
// and evals both use it, so an eval measures what a job would do.
package chunktranslate

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
)

const (
	// translationAPIMaxAttempts and the delays below wait out a provider that is busy or down for a
	// few seconds: 1, 2, 4 and 8 seconds between five calls, each with some jitter. No other job
	// takes over the strings that fail, so this waits longer than `hl run` does.
	translationAPIMaxAttempts = 5
	translationRetryBaseDelay = time.Second
	translationRetryMaxDelay  = 8 * time.Second
	// MaxValidationAttempts is how many answers a string may get that cannot be used: empty, not in
	// the target language, or breaking the format's checks. It follows `hl run`, so an answer is
	// corrected the same way as in the sandbox.
	MaxValidationAttempts = 3
	maxEntryKeyLength     = 200
)

// Func calls the model, as translator.Tool.Translate does; tests replace it.
type Func func(ctx context.Context, req translator.Request) (string, error)

// StopError is what a Func returns when no more calls may be made. The string fails with Code and
// is not asked again.
type StopError struct{ Code string }

func (e *StopError) Error() string { return "no more model calls: " + e.Code }

// ErrAIDisabled means that AI was switched off while the chunk was being translated.
var ErrAIDisabled error = &StopError{Code: aipolicy.CodeDisabled}

// Work is what the strings of one chunk have in common.
type Work struct {
	Locale       string
	SourceLocale string
	// SourceExtension is the source file's, such as ".json".
	SourceExtension string
	// Model is the AI Gateway's name for it.
	Model  string
	Prompt promptctx.ChunkPrompt
	// RetryFeedback is what earlier deliveries of the chunk learned.
	RetryFeedback     []string
	StrictTerminology bool
	// Rejected, when set, is told about every answer that is not a translation. Strings are
	// translated at the same time, so it must be safe for concurrent use.
	Rejected func(context.Context, Rejection)
}

// Rejection is a model answer that was thrown away because it is not a translation.
type Rejection struct {
	Key    string
	Reason answercheck.Reason
	// Attempt counts the answers to this ask of the string, from 1.
	Attempt int
	// Final is whether the string is left untranslated.
	Final    bool
	Response translator.ResponseInfo
}

// PendingString is one string of a chunk that still needs an answer. A string with attempts was
// sent back once with feedback; its next answer is final.
type PendingString struct {
	Key             string
	SourceText      string
	Attempts        int
	GlossaryRetried bool
	// ContextKey replaces Key in what the model is told, for a caller whose keys are not the file's.
	ContextKey string
	// SourceExtension replaces the chunk's for a string from another kind of file.
	SourceExtension string
	// Examples are approved translations of similar strings to show the model.
	Examples []promptctx.TranslationExample
}

// Decision is the new state of one string of the chunk.
type Decision struct {
	Key    string
	Status string
	// Text is the model's answer, or the source text for a string held for people.
	Text            string
	FromSource      bool
	GlossaryRetried bool
	// FailureCode is why a failed string has no usable answer.
	FailureCode string
	// Asked is how many times the model was asked for this string in this invocation.
	Asked int
}

// chunkAnswers is what the model returned for a chunk's strings.
type chunkAnswers struct {
	Translated map[string]string
	// Rejected strings got no usable answer after every correction, or were refused for a
	// reason that asking again does not change: they fail with this code.
	Rejected map[string]string
	// Unanswered strings hit an API error or the deadline: another delivery may still answer
	// them. The code is why this one did not.
	Unanswered map[string]string
	// Failure is the first model error the provider answered with a status, or else the first one.
	Failure translator.Failure
	// Received is how many answers came back, the unusable ones included.
	Received     int
	InputTokens  int
	OutputTokens int
}

// Sleep waits between two calls after a model error; tests replace it.
var Sleep = func(ctx context.Context, delay time.Duration) error {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func translateChunk(ctx context.Context, translate Func, work Work, systemPrompt string, items []PendingString, concurrency int) chunkAnswers {
	answers := chunkAnswers{Translated: map[string]string{}, Rejected: map[string]string{}, Unanswered: map[string]string{}}
	if concurrency < 1 {
		concurrency = 1
	}
	var mu sync.Mutex
	var notAsked []string
	allowed := answercheck.Input{
		Locale: work.Locale, AllowedTerms: promptctx.TargetTerms(work.Prompt.Context.GlossaryTerms), Instructions: work.Prompt.WrittenByPeople(),
	}
	sem := make(chan struct{}, concurrency)
	var wg sync.WaitGroup
	for _, item := range items {
		wg.Add(1)
		go func(item PendingString) {
			defer wg.Done()
			select {
			case sem <- struct{}{}:
			case <-ctx.Done():
				mu.Lock()
				notAsked = append(notAsked, item.Key)
				mu.Unlock()
				return
			}
			defer func() { <-sem }()

			usage := translator.Usage{}
			var rejection func(Rejection)
			if work.Rejected != nil {
				rejection = func(r Rejection) {
					r.Key = item.Key
					work.Rejected(ctx, r)
				}
			}
			translated, received, err := translateString(translator.WithUsageCollector(ctx, &usage), translate, translator.Request{
				Source:         item.SourceText,
				TargetLanguage: work.Locale,
				ModelProvider:  translator.ProviderAIGateway,
				Model:          work.Model,
				SystemPrompt:   systemPrompt,
				UserPrompt:     renderUserPrompt(work.SourceLocale, work.Locale, item.SourceText),
				RuntimeContext: runtimeContext(item),
			}, "source"+cmp.Or(item.SourceExtension, work.SourceExtension), allowed, rejection)

			mu.Lock()
			defer mu.Unlock()
			answers.Received += received
			answers.InputTokens += usage.InputTokens
			answers.OutputTokens += usage.OutputTokens
			var rejected *validationError
			var stopped *StopError
			switch {
			case err == nil:
				answers.Translated[item.Key] = translated
			case errors.As(err, &rejected):
				answers.Rejected[item.Key] = rejected.code()
			case errors.As(err, &stopped):
				answers.Rejected[item.Key] = stopped.Code
			default:
				failure := translator.ClassifyFailure(err)
				answers.Failure = firstFailure(answers.Failure, failure)
				if failure.Permanent() {
					answers.Rejected[item.Key] = string(failure.Code)
				} else {
					answers.Unanswered[item.Key] = string(failure.Code)
				}
			}
		}(item)
	}
	wg.Wait()
	// Strings still in line when time ran out are waiting for the same provider: when it is busy or
	// down, that is why they have no answer.
	code := translator.FailureTimeout
	if answers.Failure.Transient() {
		code = answers.Failure.Code
	}
	for _, key := range notAsked {
		answers.Unanswered[key] = string(code)
	}
	return answers
}

// firstFailure keeps the failure worth logging: one with a status names the provider's answer.
func firstFailure(current, next translator.Failure) translator.Failure {
	if current.Code == "" || (current.HTTPStatus == 0 && next.HTTPStatus != 0) {
		return next
	}
	return current
}

// renderUserPrompt matches the user prompt the web app writes into the sandbox's i18n.yml.
func renderUserPrompt(sourceLocale, targetLocale, source string) string {
	return "Translate from " + sourceLocale + " to " + targetLocale + ".\n\n" + source
}

// runtimeContext is what a call says about its own string only.
func runtimeContext(item PendingString) string {
	return promptctx.JoinInstructions(EntryKeyContext(cmp.Or(item.ContextKey, item.Key)), promptctx.ExampleInstructions(item.Examples))
}

// EntryKeyContext is the runtime context `hl run` sends: the entry key, as guidance only.
func EntryKeyContext(key string) string {
	cleaned := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, strings.TrimSpace(key))
	if cleaned == "" {
		return ""
	}
	if runes := []rune(cleaned); len(runes) > maxEntryKeyLength {
		cleaned = string(runes[:maxEntryKeyLength])
	}
	return "Entry key: " + cleaned
}

type validationError struct{ cause error }

func (e *validationError) Error() string { return "translation validation failed: " + e.cause.Error() }
func (e *validationError) Unwrap() error { return e.cause }

// code is the cause to record for the string.
func (e *validationError) code() string {
	var problem *answercheck.Problem
	if errors.As(e.cause, &problem) && problem.Reason == answercheck.ReasonEmptyAnswer {
		return string(translator.FailureEmptyAnswer)
	}
	return joblifecycle.CauseValidationFailed
}

// translateString asks until an answer can be used, telling the model what was wrong with the one
// before. check has the parts of the answer check that the chunk's strings share. received is how
// many answers came back.
func translateString(
	ctx context.Context, translate Func, request translator.Request, sourcePath string, check answercheck.Input, rejection func(Rejection),
) (translated string, received int, err error) {
	baseRuntime := strings.TrimSpace(request.RuntimeContext)
	var lastErr error
	var lastOut string
	for attempt := range MaxValidationAttempts {
		req := request
		if attempt > 0 {
			req.RuntimeContext = validationFixContext(baseRuntime, lastErr, lastOut)
		}
		var response translator.ResponseInfo
		translated, err := translateWithAPIRetries(translator.WithResponseInfo(ctx, &response), translate, req)
		if err != nil {
			// An empty answer is not an outage. The same request tends to get another one, so it is
			// corrected like any other answer that cannot be used.
			if translator.ClassifyFailure(err).Code != translator.FailureEmptyAnswer {
				return "", received, err
			}
			translated = ""
		}
		received++
		check.Source, check.Text = request.Source, translated
		if problem := answercheck.Check(check); problem != nil {
			if rejection != nil {
				rejection(Rejection{
					Reason: problem.Reason, Attempt: attempt + 1, Final: attempt+1 == MaxValidationAttempts, Response: response,
				})
			}
			// The answer itself is not sent back: the model may repeat what it reads.
			lastErr, lastOut = problem, ""
			continue
		}
		if verr := segmentvalidate.FirstValidationError(sourcePath, request.Source, translated); verr != nil {
			lastErr, lastOut = verr, translated
			continue
		}
		return translated, received, nil
	}
	return "", received, &validationError{cause: lastErr}
}

func validationFixContext(baseRuntime string, validationErr error, previous string) string {
	var b strings.Builder
	if baseRuntime != "" {
		b.WriteString(baseRuntime)
		b.WriteString("\n\n")
	}
	b.WriteString("Translation validation failed. Return only the corrected translation with no explanations.\n\nError:\n")
	b.WriteString(validationErr.Error())
	if previous != "" {
		b.WriteString("\n\nPrevious output:\n")
		b.WriteString(segmentvalidate.ElideDebugString(previous, 400))
	}
	return strings.TrimSpace(b.String())
}

// retryDelay is the wait after a failed attempt, counted from 0: it doubles each time, and up to a
// quarter is taken off so that strings that failed together do not ask again together.
func retryDelay(attempt int) time.Duration {
	delay := min(translationRetryBaseDelay<<attempt, translationRetryMaxDelay)
	return delay - rand.N(delay/4)
}

func translateWithAPIRetries(ctx context.Context, translate Func, request translator.Request) (string, error) {
	var lastErr error
	for attempt := range translationAPIMaxAttempts {
		translated, err := translate(ctx, request)
		if err == nil {
			return translated, nil
		}
		lastErr = err
		if !translator.ClassifyFailure(err).Transient() || attempt+1 >= translationAPIMaxAttempts {
			break
		}
		if Sleep(ctx, retryDelay(attempt)) != nil {
			// Out of time while waiting: the model's last error says why, not the deadline.
			break
		}
	}
	return "", fmt.Errorf("translate: %w", lastErr)
}
