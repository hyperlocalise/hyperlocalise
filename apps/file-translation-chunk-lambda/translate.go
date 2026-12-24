package main

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
)

// These follow `hl run`, so an answer here is checked and corrected the same way as in the
// sandbox: up to three calls per answer, and up to two corrections after a failed check.
const (
	translationAPIMaxAttempts        = 3
	translationValidationMaxAttempts = 3
	translationRetryBaseDelay        = 250 * time.Millisecond
	translationRetryMaxDelay         = 5 * time.Second
	maxEntryKeyLength                = 200
)

// translateFunc is translator.Tool.Translate; tests replace it.
type translateFunc func(ctx context.Context, req translator.Request) (string, error)

// chunkAnswers is what the model returned for a chunk's strings.
type chunkAnswers struct {
	Translated map[string]string
	// Rejected strings broke the format's checks after every correction, or were refused for a
	// reason that asking again does not change: they fail with this code.
	Rejected map[string]string
	// Unanswered strings hit an API error or the deadline: another delivery may still answer
	// them. The code is why this one did not.
	Unanswered map[string]string
	// Failure is the first model error the provider answered with a status, or else the first one.
	Failure      translator.Failure
	InputTokens  int
	OutputTokens int
}

var sleepWithContext = func(ctx context.Context, delay time.Duration) error {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func translateChunk(ctx context.Context, translate translateFunc, work chunkWork, systemPrompt string, items []pendingString, concurrency int) chunkAnswers {
	answers := chunkAnswers{Translated: map[string]string{}, Rejected: map[string]string{}, Unanswered: map[string]string{}}
	if concurrency < 1 {
		concurrency = 1
	}
	var mu sync.Mutex
	sem := make(chan struct{}, concurrency)
	var wg sync.WaitGroup
	sourcePath := "source" + work.SourceExtension
	for _, item := range items {
		wg.Add(1)
		go func(item pendingString) {
			defer wg.Done()
			select {
			case sem <- struct{}{}:
			case <-ctx.Done():
				mu.Lock()
				answers.Unanswered[item.Key] = string(translator.FailureTimeout)
				mu.Unlock()
				return
			}
			defer func() { <-sem }()

			usage := translator.Usage{}
			translated, err := translateString(translator.WithUsageCollector(ctx, &usage), translate, translator.Request{
				Source:         item.SourceText,
				TargetLanguage: work.Locale,
				ModelProvider:  translator.ProviderAIGateway,
				Model:          work.Model,
				SystemPrompt:   systemPrompt,
				UserPrompt:     renderUserPrompt(work.SourceLocale, work.Locale, item.SourceText),
				RuntimeContext: entryKeyContext(item.Key),
			}, sourcePath)

			mu.Lock()
			defer mu.Unlock()
			answers.InputTokens += usage.InputTokens
			answers.OutputTokens += usage.OutputTokens
			var rejected *validationError
			switch {
			case err == nil:
				answers.Translated[item.Key] = translated
			case errors.As(err, &rejected):
				answers.Rejected[item.Key] = joblifecycle.CauseValidationFailed
			case errors.Is(err, errAIDisabled):
				answers.Rejected[item.Key] = aipolicy.CodeDisabled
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

// entryKeyContext is the runtime context `hl run` sends: the entry key, as guidance only.
func entryKeyContext(key string) string {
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

func translateString(ctx context.Context, translate translateFunc, request translator.Request, sourcePath string) (string, error) {
	baseRuntime := strings.TrimSpace(request.RuntimeContext)
	var lastErr error
	var lastOut string
	for attempt := 0; attempt < translationValidationMaxAttempts; attempt++ {
		req := request
		if attempt > 0 {
			req.RuntimeContext = validationFixContext(baseRuntime, lastErr, lastOut)
		}
		translated, err := translateWithAPIRetries(ctx, translate, req)
		if err != nil {
			return "", err
		}
		if verr := segmentvalidate.FirstValidationError(sourcePath, request.Source, translated); verr != nil {
			lastErr, lastOut = verr, translated
			continue
		}
		return translated, nil
	}
	return "", &validationError{cause: lastErr}
}

func validationFixContext(baseRuntime string, validationErr error, previous string) string {
	var b strings.Builder
	if baseRuntime != "" {
		b.WriteString(baseRuntime)
		b.WriteString("\n\n")
	}
	b.WriteString("Translation validation failed. Return only the corrected translation with no explanations.\n\nError:\n")
	b.WriteString(validationErr.Error())
	b.WriteString("\n\nPrevious output:\n")
	b.WriteString(segmentvalidate.ElideDebugString(previous, 400))
	return strings.TrimSpace(b.String())
}

func translateWithAPIRetries(ctx context.Context, translate translateFunc, request translator.Request) (string, error) {
	var lastErr error
	for attempt := 0; attempt < translationAPIMaxAttempts; attempt++ {
		translated, err := translate(ctx, request)
		if err == nil {
			return translated, nil
		}
		lastErr = err
		if !translator.ClassifyFailure(err).Transient() || attempt+1 >= translationAPIMaxAttempts {
			break
		}
		delay := translationRetryBaseDelay << attempt
		if delay > translationRetryMaxDelay {
			delay = translationRetryMaxDelay
		}
		if sleepWithContext(ctx, delay) != nil {
			// Out of time while waiting: the model's last error says why, not the deadline.
			break
		}
	}
	return "", fmt.Errorf("translate: %w", lastErr)
}
