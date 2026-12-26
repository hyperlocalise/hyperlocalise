package meter

import (
	"testing"

	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"github.com/stretchr/testify/require"
)

func TestSplitTokens(t *testing.T) {
	require.Len(t, SplitTokens(&billingv1.TokenUsage{InputTokens: MaxCombinedPromptTokens}), 1)

	total := &billingv1.TokenUsage{InputTokens: 200_001, CacheReadTokens: 50_000, OutputTokens: 7}
	parts := SplitTokens(total)
	require.Len(t, parts, 3)
	var input, cached, output int64
	for _, part := range parts {
		require.Less(t, part.GetInputTokens()+part.GetCacheReadTokens(), int64(100_000))
		input += part.GetInputTokens()
		cached += part.GetCacheReadTokens()
		output += part.GetOutputTokens()
	}
	require.Equal(t, []int64{200_001, 50_000, 7}, []int64{input, cached, output})
}
