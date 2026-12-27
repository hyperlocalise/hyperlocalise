package chunktranslate

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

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
