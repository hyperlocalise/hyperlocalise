package meter

import billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"

// MaxCombinedPromptTokens is the longest prompt one record may hold when it adds up several model
// calls. Some models cost more once a single prompt passes a limit, which is 100k tokens or higher
// for the models we use, and the billing service prices a record as if it were one call.
const MaxCombinedPromptTokens = 90_000

// SplitTokens splits usage that adds up many model calls with short prompts, such as a whole
// translation job, so that together they are not priced as one long prompt. Do not use it for a
// single call. The web app does the same in splitTokenUsage.
func SplitTokens(total *billingv1.TokenUsage) []*billingv1.TokenUsage {
	prompt := total.GetInputTokens() + total.GetCacheReadTokens() + total.GetCacheWriteTokens() + total.GetAudioInputTokens()
	parts := max(1, (prompt+MaxCombinedPromptTokens-1)/MaxCombinedPromptTokens)
	split := make([]*billingv1.TokenUsage, 0, parts)
	for part := range parts {
		share := func(count int64) int64 { return count*(part+1)/parts - count*part/parts }
		split = append(split, &billingv1.TokenUsage{
			InputTokens:       share(total.GetInputTokens()),
			OutputTokens:      share(total.GetOutputTokens()),
			CacheReadTokens:   share(total.GetCacheReadTokens()),
			CacheWriteTokens:  share(total.GetCacheWriteTokens()),
			ReasoningTokens:   share(total.GetReasoningTokens()),
			AudioInputTokens:  share(total.GetAudioInputTokens()),
			AudioOutputTokens: share(total.GetAudioOutputTokens()),
		})
	}
	return split
}
