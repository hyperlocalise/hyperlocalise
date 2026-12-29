package runsvc

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/segmentvalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
)

const (
	translationAPIMaxAttempts        = 3 // initial + 2 retries
	translationValidationMaxAttempts = 3 // initial output + 2 correction rounds
	translationRetryBaseDelay        = 250 * time.Millisecond
	translationRetryMaxDelay         = 5 * time.Second
	maxSourceContextLen              = 800
)

var sleepWithContext = func(ctx context.Context, delay time.Duration) error {
	t := time.NewTimer(delay)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}

type invariantViolationError struct {
	msg   string
	cause error
}

func (e *invariantViolationError) Error() string {
	if e.cause == nil {
		return e.msg
	}
	return e.msg + ": " + e.cause.Error()
}

func (e *invariantViolationError) Unwrap() error {
	return e.cause
}

// postTranslateValidationError is a non-ICU validation failure (HTML, markdown tokens, etc.).
type postTranslateValidationError struct {
	msg string
}

func (e *postTranslateValidationError) Error() string { return e.msg }

type translateValidator func(source, translated string) error

func (s *Service) translateWithRetry(ctx context.Context, task Task) (string, error) {
	if s.pseudo != nil {
		return s.pseudo.translate(task), nil
	}
	materializeTaskPrompts(&task)
	runtimeContext := buildTranslationRuntimeContext(task.EntryKey, task.SourceContext, task.ContextMemory)
	userPrompt := strings.TrimSpace(task.UserPrompt)

	request := translator.Request{
		Source:         task.SourceText,
		TargetLanguage: task.TargetLocale,
		ModelProvider:  task.Provider,
		Model:          task.Model,
		SystemPrompt:   task.SystemPrompt,
		UserPrompt:     userPrompt,
		RuntimeContext: runtimeContext,
	}

	translated, err := s.translateWithValidationStrategy(ctx, request, func(_, candidate string) error {
		_, verr := acceptTranslatedOutput(task, candidate)
		return verr
	})
	if err != nil {
		return "", err
	}
	return acceptTranslatedOutput(task, translated)
}

func (s *Service) translateRequestWithRetry(ctx context.Context, request translator.Request) (string, error) {
	return s.translateWithValidationStrategy(ctx, request, validateTranslatedInvariant)
}

func (s *Service) translateWithValidationStrategy(ctx context.Context, request translator.Request, validate translateValidator) (string, error) {
	source := request.Source
	baseReq := request
	baseRuntime := strings.TrimSpace(request.RuntimeContext)

	var lastValErr error
	var lastOut string

	for valAttempt := range translationValidationMaxAttempts {
		req := baseReq
		if valAttempt == 0 {
			req.RuntimeContext = baseRuntime
		} else {
			req.RuntimeContext = buildValidationFixRuntimeContext(baseRuntime, lastValErr, lastOut)
		}

		var response translator.ResponseInfo
		translated, err := s.translateWithAPIRetries(translator.WithResponseInfo(ctx, &response), req)
		if err != nil {
			// The same request tends to get another empty answer, so ask with a correction.
			if translator.ClassifyFailure(err).Code != translator.FailureEmptyAnswer {
				return "", err
			}
			if valAttempt+1 >= translationValidationMaxAttempts {
				return "", fmt.Errorf("no translation after %d attempts (%s): %w", translationValidationMaxAttempts, describeAnswer(request.Model, response), err)
			}
			lastValErr, lastOut = &answercheck.Problem{Reason: answercheck.ReasonEmptyAnswer}, ""
			continue
		}

		if problem := answercheck.Check(answercheck.Input{
			Locale: request.TargetLanguage, Source: source, Text: translated,
			Instructions: strings.Join([]string{request.SystemPrompt, request.UserPrompt, baseRuntime}, "\n"),
		}); problem != nil && problem.Reason != answercheck.ReasonEmptyAnswer {
			if valAttempt+1 >= translationValidationMaxAttempts {
				return "", fmt.Errorf("translation validation failed after %d attempt(s) (%s): %w",
					translationValidationMaxAttempts, describeAnswer(request.Model, response), &postTranslateValidationError{msg: problem.Error()})
			}
			// The answer itself is not sent back: the model may repeat what it reads.
			lastValErr, lastOut = problem, ""
			continue
		}

		vErr := validate(source, translated)
		if vErr == nil {
			return translated, nil
		}
		if valAttempt+1 >= translationValidationMaxAttempts {
			return "", fmt.Errorf("translation validation failed after %d attempt(s): %w", translationValidationMaxAttempts, vErr)
		}
		lastValErr, lastOut = vErr, translated
	}
	panic("unreachable")
}

// describeAnswer names the model behind an answer and why it stopped, for an error message.
func describeAnswer(model string, response translator.ResponseInfo) string {
	description := "model " + model
	if response.Model != "" && response.Model != model {
		description += ", answered by " + response.Model
	}
	if response.StopReason != "" {
		description += ", stop reason " + response.StopReason
	}
	return description
}

func buildValidationFixRuntimeContext(baseRuntime string, valErr error, previousOutput string) string {
	var b strings.Builder
	if baseRuntime != "" {
		b.WriteString(baseRuntime)
		b.WriteString("\n\n")
	}
	b.WriteString("Translation validation failed. Return only the corrected translation with no explanations.\n\nError:\n")
	b.WriteString(valErr.Error())
	if previousOutput != "" {
		b.WriteString("\n\nPrevious output:\n")
		b.WriteString(segmentvalidate.ElideDebugString(previousOutput, 400))
	}
	return strings.TrimSpace(b.String())
}

func (s *Service) translateWithAPIRetries(ctx context.Context, request translator.Request) (string, error) {
	for attempt := range translationAPIMaxAttempts {
		translated, err := s.translate(ctx, request)
		if err == nil {
			return translated, nil
		}
		if !isRetryableTranslateError(err) || attempt+1 >= translationAPIMaxAttempts {
			return "", fmt.Errorf("translation failed after %d attempts: %w", attempt+1, err)
		}
		delay := translationRetryDelay(attempt)
		if waitErr := sleepWithContext(ctx, delay); waitErr != nil {
			return "", fmt.Errorf("translation retry wait interrupted: %w", waitErr)
		}
	}
	panic("unreachable")
}

func buildTranslationRuntimeContext(entryKey, sourceContext, sharedMemory string) string {
	parts := make([]string, 0, 3)
	if key := sanitizeScopeIdentifier(entryKey); key != "" {
		parts = append(parts, "Entry key: "+key)
	}
	if sanitizedContext := sanitizePromptContext(sourceContext, maxSourceContextLen); sanitizedContext != "" {
		parts = append(parts, "String description (guidance only; do not translate or use as the translation):\n"+sanitizedContext)
	}
	if memory := strings.TrimSpace(sharedMemory); memory != "" {
		parts = append(parts, "Shared memory:\n"+memory)
	}
	return strings.TrimSpace(strings.Join(parts, "\n\n"))
}

func validateTranslatedInvariant(source, translated string) error {
	return validationErrorFromSegment(segmentvalidate.FirstValidationError("", source, translated))
}

func isRetryableTranslateError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, context.Canceled) {
		return false
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return true
	}

	// An answer from the provider carries its status. The text checks below are for other errors.
	if failure := translator.ClassifyFailure(err); failure.HTTPStatus != 0 {
		return failure.Transient()
	}

	if netErr, ok := errors.AsType[net.Error](err); ok {
		if netErr.Timeout() {
			return true
		}
	}

	msg := strings.ToLower(err.Error())
	if strings.Contains(msg, "429") || strings.Contains(msg, "rate limit") || strings.Contains(msg, "too many requests") {
		return true
	}
	if strings.Contains(msg, "timeout") || strings.Contains(msg, "timed out") {
		return true
	}
	if strings.Contains(msg, "status code 500") || strings.Contains(msg, "status code 502") || strings.Contains(msg, "status code 503") || strings.Contains(msg, "status code 504") {
		return true
	}
	if strings.Contains(msg, "service unavailable") || strings.Contains(msg, "temporarily unavailable") {
		return true
	}

	return false
}

func translationRetryDelay(attempt int) time.Duration {
	factor := math.Pow(2, float64(attempt))
	delay := time.Duration(float64(translationRetryBaseDelay) * factor)
	if delay > translationRetryMaxDelay {
		return translationRetryMaxDelay
	}
	return delay
}

// sanitizePromptContext cleans, normalizes, trims, and truncates prompt context strings.
// It uses a single-pass string builder over line boundaries to eliminate intermediate slice allocations.
func sanitizePromptContext(value string, maxLen int) string {
	if value == "" {
		return ""
	}

	if !strings.ContainsAny(value, "\r\n") {
		trimmed := strings.TrimSpace(value)
		if trimmed == "" {
			return ""
		}
		// BOLT OPTIMIZATION: len(trimmed) <= maxLen guarantees utf8.RuneCountInString(trimmed) <= maxLen
		// since UTF-8 byte length is always >= rune count.
		if maxLen == 0 || len(trimmed) <= maxLen || utf8.RuneCountInString(trimmed) <= maxLen {
			return trimmed
		}
	}

	var b strings.Builder
	b.Grow(len(value))
	first := true
	n := len(value)
	start := 0

	for start < n {
		end := start
		for end < n && value[end] != '\r' && value[end] != '\n' {
			end++
		}
		line := strings.TrimSpace(value[start:end])
		if line != "" {
			if !first {
				b.WriteByte('\n')
			}
			b.WriteString(line)
			first = false
		}
		if end < n {
			if value[end] == '\r' && end+1 < n && value[end+1] == '\n' {
				end++
			}
			end++
		}
		start = end
	}

	if b.Len() == 0 {
		return ""
	}

	joined := b.String()
	// BOLT OPTIMIZATION: len(joined) <= maxLen guarantees rune count <= maxLen.
	if maxLen > 0 && len(joined) > maxLen && utf8.RuneCountInString(joined) > maxLen {
		if maxLen <= 1 {
			return "…"
		}
		targetRunes := maxLen - 1
		runeCount := 0
		byteIdx := 0
		for byteIdx < len(joined) && runeCount < targetRunes {
			_, size := utf8.DecodeRuneInString(joined[byteIdx:])
			byteIdx += size
			runeCount++
		}
		return strings.TrimSpace(joined[:byteIdx]) + "…"
	}

	return joined
}
