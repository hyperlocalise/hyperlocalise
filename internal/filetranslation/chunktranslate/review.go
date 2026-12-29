package chunktranslate

import (
	"context"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/joblifecycle"
	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
)

// Result is what translating and checking a chunk's pending strings produced.
type Result struct {
	Decisions []Decision
	// Feedback is the chunk's retry feedback when strings were sent back; nil when unchanged.
	Feedback []string
	// Unanswered strings are still pending: another delivery may answer them.
	Unanswered int
	// UnansweredCodes is why, for each string that got a model error or ran out of time.
	UnansweredCodes map[string]string
	// Failure is the model error to log for the chunk; its Code is "" when there was none.
	Failure translator.Failure
	// Asked counts the strings' asks: one each, and one more for a string sent back over a
	// placeholder or a glossary term. It leaves out corrections and retries within an ask.
	Asked int
	// Answers is how many answers the model gave, the unusable ones included.
	Answers      int
	InputTokens  int
	OutputTokens int
}

// Run asks the model for a chunk's pending strings and checks each answer against
// the chunk's glossary terms and the custom placeholders, as the web app's review round did.
// An answer that breaks one goes back to the model once with feedback; its second answer is
// final. Strings already sent back once (attempts > 0) go straight to that second ask.
func Run(ctx context.Context, translate Func, work Work, items []PendingString, concurrency int) Result {
	var result Result
	decisions := map[string]Decision{}
	order := make([]string, 0, len(items))
	sources := map[string]PendingString{}
	var first, retry []PendingString
	for _, item := range items {
		order = append(order, item.Key)
		sources[item.Key] = item
		if item.Attempts > 0 {
			retry = append(retry, item)
		} else {
			first = append(first, item)
		}
	}

	feedback := append([]string(nil), work.RetryFeedback...)
	if len(first) > 0 {
		answers := translateChunk(ctx, translate, work, promptctx.BuildChunkPrompt(work.Prompt), first, concurrency)
		result.Answers += answers.Received
		result.InputTokens += answers.InputTokens
		result.OutputTokens += answers.OutputTokens
		review := reviewAnswers(work, answers.Translated, sources, false)
		result.noteFailures(answers)
		for key, code := range answers.Rejected {
			decisions[key] = Decision{Key: key, Status: promptctx.SegmentFailed, FailureCode: code, Asked: 1}
		}
		for _, decision := range review.decisions {
			decision.Asked = 1
			decisions[decision.Key] = decision
			if decision.Status == promptctx.SegmentPending {
				item := sources[decision.Key]
				item.GlossaryRetried = decision.GlossaryRetried
				retry = append(retry, item)
			}
		}
		if lines := review.feedback; len(lines) > 0 {
			feedback = promptctx.CapFeedback(append(feedback, lines...))
			result.Feedback = feedback
		}
	}

	if len(retry) > 0 && ctx.Err() != nil {
		answers := chunkAnswers{Unanswered: map[string]string{}}
		for _, item := range retry {
			answers.Unanswered[item.Key] = string(translator.FailureTimeout)
		}
		result.noteFailures(answers)
	} else if len(retry) > 0 {
		prompt := work.Prompt
		prompt.Feedback = feedback
		answers := translateChunk(ctx, translate, work, promptctx.BuildChunkPrompt(prompt), retry, concurrency)
		result.Answers += answers.Received
		result.InputTokens += answers.InputTokens
		result.OutputTokens += answers.OutputTokens
		for _, item := range retry {
			sources[item.Key] = item
		}
		review := reviewAnswers(work, answers.Translated, sources, true)
		result.noteFailures(answers)
		for key, code := range answers.Rejected {
			previous := decisions[key]
			decisions[key] = Decision{
				Key: key, Status: promptctx.SegmentFailed, FailureCode: code, Asked: previous.Asked + 1,
				GlossaryRetried: sources[key].GlossaryRetried,
			}
		}
		for _, decision := range review.decisions {
			decision.Asked = decisions[decision.Key].Asked + 1
			decisions[decision.Key] = decision
		}
	}

	for _, key := range order {
		decision, ok := decisions[key]
		if !ok || decision.Status == promptctx.SegmentPending {
			result.Unanswered++
		}
		if ok {
			result.Asked += decision.Asked
			result.Decisions = append(result.Decisions, decision)
		}
	}
	return result
}

// noteFailures keeps why strings went unanswered. The second ask's reason replaces the first's.
func (r *Result) noteFailures(answers chunkAnswers) {
	for key, code := range answers.Unanswered {
		if r.UnansweredCodes == nil {
			r.UnansweredCodes = map[string]string{}
		}
		r.UnansweredCodes[key] = code
	}
	r.Failure = firstFailure(r.Failure, answers.Failure)
}

type reviewed struct {
	decisions []Decision
	feedback  []string
}

func reviewAnswers(work Work, translated map[string]string, sources map[string]PendingString, final bool) reviewed {
	rows := make([]promptctx.AnswerRow, 0, len(translated))
	for key, text := range translated {
		item := sources[key]
		rows = append(rows, promptctx.AnswerRow{
			Locale: work.Locale, Key: key, SourceText: item.SourceText, Text: text,
			GlossaryRetried: item.GlossaryRetried,
		})
	}
	review := promptctx.ReviewAnswers(rows, final, work.Prompt.Context.GlossaryTerms, work.Prompt.PlaceholderPatterns, work.StrictTerminology)
	out := reviewed{feedback: review.FeedbackByLocale[work.Locale]}
	for _, outcome := range review.Outcomes {
		decision := Decision{Key: outcome.Key, Status: outcome.Status, GlossaryRetried: outcome.GlossaryRetried}
		switch {
		case outcome.Text != nil:
			decision.Text, decision.FromSource = *outcome.Text, true
		case outcome.Status == promptctx.SegmentAccepted || outcome.Status == promptctx.SegmentReview:
			decision.Text = translated[outcome.Key]
		case outcome.Status == promptctx.SegmentFailed:
			// The answer arrived but still dropped a custom placeholder after it was sent back.
			decision.FailureCode = joblifecycle.CauseValidationFailed
		}
		out.decisions = append(out.decisions, decision)
	}
	return out
}
