package chunktranslate

import (
	"context"
	"fmt"
	"testing"
	"testing/synctest"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/answercheck"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/stretchr/testify/require"
)

func TestRetryDelayDoublesUpToItsLimit(t *testing.T) {
	for attempt, longest := range []time.Duration{time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second, 8 * time.Second} {
		for range 100 {
			delay := retryDelay(attempt)
			require.LessOrEqual(t, delay, longest)
			require.Greater(t, delay, longest*3/4)
		}
	}
}

func TestRunWaitsOutAProviderThatIsBusyForAFewSeconds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		started := time.Now()
		busy := func(context.Context, translator.Request) (string, error) {
			if time.Since(started) < 10*time.Second {
				return "", &translator.ResponseError{Code: translator.FailureRateLimited, StatusCode: 429}
			}
			return "Bonjour", nil
		}
		result := Run(t.Context(), busy, Work{Locale: "fr-FR", SourceLocale: "en-US", SourceExtension: ".json"},
			[]PendingString{{Key: "a", SourceText: "Hello"}}, 1)
		require.Zero(t, result.Unanswered)
		require.Equal(t, "Bonjour", result.Decisions[0].Text)
		require.Less(t, time.Since(started), 20*time.Second)
	})
}

// Strings that never got their turn have the reason of the ones that did.
func TestRunNamesTheOutageForStringsStillInLine(t *testing.T) {
	for name, tc := range map[string]struct {
		code, waiting translator.FailureCode
	}{
		"the provider is down":    {translator.FailureUnavailable, translator.FailureUnavailable},
		"one string was rejected": {translator.FailureRequestRejected, translator.FailureTimeout},
	} {
		t.Run(name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
				defer cancel()
				first := true
				failing := func(ctx context.Context, _ translator.Request) (string, error) {
					if tc.code == tc.waiting || first {
						first = false
						return "", &translator.ResponseError{Code: tc.code}
					}
					<-ctx.Done()
					return "", ctx.Err()
				}
				result := Run(ctx, failing, Work{Locale: "fr-FR", SourceLocale: "en-US", SourceExtension: ".json"},
					[]PendingString{{Key: "a", SourceText: "One"}, {Key: "b", SourceText: "Two"}, {Key: "c", SourceText: "Three"}}, 1)
				require.Equal(t, 3, result.Unanswered)
				counts := map[string]int{}
				for _, code := range result.UnansweredCodes {
					counts[code]++
				}
				if tc.code == tc.waiting {
					require.Equal(t, map[string]int{string(tc.code): 3}, counts)
				} else {
					require.Equal(t, map[string]int{string(tc.code): 1, string(tc.waiting): 2}, counts)
				}
			})
		})
	}
}

// An answer that is not a translation is asked for again with a correction, and never kept.
func TestRunCorrectsAnswersThatAreNotATranslation(t *testing.T) {
	empty := &translator.ResponseError{Code: translator.FailureEmptyAnswer}
	for name, tc := range map[string]struct {
		text       string
		err        error
		correction string
		reason     answercheck.Reason
		code       string
	}{
		"empty":          {"", empty, "The answer was empty", answercheck.ReasonEmptyAnswer, "empty_answer"},
		"another script": {"Bonjour 加载", nil, "Han characters", answercheck.ReasonWrongScript, "validation_failed"},
		"the model's notes": {
			"Bonjour? Wait, final only French.", nil, "notes about the translation", answercheck.ReasonModelNotes, "validation_failed",
		},
	} {
		for _, recovers := range []bool{true, false} {
			t.Run(fmt.Sprintf("%s, recovers %t", name, recovers), func(t *testing.T) {
				var contexts []string
				var rejections []Rejection
				work := Work{Locale: "fr-FR", SourceLocale: "en-US", SourceExtension: ".json", Rejected: func(_ context.Context, r Rejection) {
					rejections = append(rejections, r)
				}}
				result := Run(t.Context(), func(_ context.Context, req translator.Request) (string, error) {
					contexts = append(contexts, req.RuntimeContext)
					if recovers && len(contexts) == 2 {
						return "Bonjour", nil
					}
					return tc.text, tc.err
				}, work, []PendingString{{Key: "a", SourceText: "Hello"}}, 1)

				require.Zero(t, result.Unanswered, "another delivery would get the same answer")
				require.Equal(t, 1, result.Asked)
				require.Equal(t, len(contexts), result.Answers)
				require.NotContains(t, contexts[0], tc.correction)
				require.Contains(t, contexts[1], tc.correction)
				require.NotContains(t, contexts[1], "加载", "the model may repeat what it reads")
				first := Rejection{Key: "a", Reason: tc.reason, Attempt: 1}
				if recovers {
					require.Equal(t, "Bonjour", result.Decisions[0].Text)
					require.Equal(t, []Rejection{first}, rejections)
					return
				}
				require.Len(t, contexts, MaxValidationAttempts)
				require.Equal(t, Decision{Key: "a", Status: promptctx.SegmentFailed, FailureCode: tc.code, Asked: 1}, result.Decisions[0])
				require.Len(t, rejections, MaxValidationAttempts)
				require.Equal(t, Rejection{Key: "a", Reason: tc.reason, Attempt: 3, Final: true}, rejections[2])
			})
		}
	}
}

// Every answer costs tokens, the ones that are thrown away too.
func TestRunCountsTheTokensOfEveryAnswer(t *testing.T) {
	for name, tc := range map[string]struct {
		answers []string
		text    string
	}{
		"corrected in the end": {answers: []string{"Salut 夜", "Salut 夜", "Salut"}, text: "Salut"},
		"never usable":         {answers: []string{"", "", ""}},
	} {
		t.Run(name, func(t *testing.T) {
			calls := 0
			translate := func(ctx context.Context, _ translator.Request) (string, error) {
				translator.SetUsage(ctx, translator.Usage{InputTokens: 100, OutputTokens: 10})
				answer := tc.answers[calls]
				calls++
				if answer == "" {
					return "", &translator.ResponseError{Code: translator.FailureEmptyAnswer}
				}
				return answer, nil
			}
			result := Run(t.Context(), translate, Work{Locale: "fr-FR", SourceLocale: "en-US", SourceExtension: ".json"},
				[]PendingString{{Key: "a", SourceText: "Hi"}}, 1)
			require.Equal(t, 3, calls)
			require.Equal(t, tc.text, result.Decisions[0].Text)
			require.Equal(t, 300, result.InputTokens)
			require.Equal(t, 30, result.OutputTokens)
		})
	}
}
