package evals

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/filetranslation/promptctx"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translator"
	"github.com/stretchr/testify/require"
)

func TestMessagesRoundTripAndRejectBadInput(t *testing.T) {
	body, err := Message{Kind: KindChunk, RunID: "r", ChunkID: "c"}.Encode()
	require.NoError(t, err)
	message, err := Decode(body)
	require.NoError(t, err)
	require.Equal(t, Message{Version: 1, Kind: KindChunk, RunID: "r", ChunkID: "c"}, message)
	for _, body := range []string{"", "{}", `{"version":2,"kind":"prepare","runId":"r"}`, `{"version":1,"kind":"chunk","runId":"r"}`, `{"version":1,"kind":"other","runId":"r"}`} {
		_, err := Decode(body)
		require.ErrorIs(t, err, ErrInvalidMessage, body)
	}
}

func accepted(text string) *Answer {
	return &Answer{Text: text, Status: promptctx.SegmentAccepted, Similarity: 50}
}

func TestDecideByChecks(t *testing.T) {
	broken := &Answer{Status: promptctx.SegmentFailed, FailureCode: validationFailure}
	glossary := &Answer{Text: "x", Status: promptctx.SegmentReview}
	limited := &Answer{Status: promptctx.SegmentFailed, FailureCode: CodeCallLimit}
	for name, c := range map[string]struct {
		baseline, candidate *Answer
		decided             bool
		winner, by, code    string
	}{
		"both pass":              {accepted("a"), accepted("b"), false, "", "", ""},
		"same text":              {accepted("a"), accepted("a"), true, Tie, ByIdentical, ""},
		"candidate breaks":       {accepted("a"), broken, true, Baseline, ByChecks, ""},
		"baseline misses a term": {glossary, accepted("a"), true, Candidate, ByChecks, ""},
		"both break":             {broken, glossary, true, Tie, ByChecks, ""},
		"never answered":         {accepted("a"), limited, true, "", "", CodeCallLimit},
	} {
		t.Run(name, func(t *testing.T) {
			r := result{Baseline: c.baseline, Candidate: c.candidate}
			require.Equal(t, c.decided, r.decideByChecks())
			require.Equal(t, []string{c.winner, c.by, c.code}, []string{r.Winner, r.DecidedBy, r.FailureCode})
		})
	}
}

// results gives a run's results: wins of each version, then ties.
func results(baseline, candidate, ties int) []result {
	var out []result
	for winner, count := range map[string]int{Baseline: baseline, Candidate: candidate, Tie: ties} {
		for range count {
			out = append(out, result{Baseline: accepted("a"), Candidate: accepted("b"), Winner: winner, DecidedBy: ByJudge})
		}
	}
	return out
}

func TestSummarize(t *testing.T) {
	require.InDelta(t, 0.5566, PassMark(300), 0.0001)
	require.Equal(t, 1.0, PassMark(0))

	for name, c := range map[string]struct {
		total                      int
		baseline, candidate, equal int
		outcome                    string
	}{
		"clear win":          {300, 80, 180, 40, OutcomeBetter},
		"small lead":         {300, 125, 135, 40, OutcomeNoDifference},
		"clear loss":         {300, 180, 80, 40, OutcomeWorse},
		"too few winners":    {300, 2, 20, 278, OutcomeTooFew},
		"too few compared":   {300, 40, 160, 0, OutcomeTooFew},
		"nothing compared":   {300, 0, 0, 0, OutcomeTooFew},
		"small set can pass": {40, 5, 35, 0, OutcomeBetter},
	} {
		t.Run(name, func(t *testing.T) {
			require.Equal(t, c.outcome, summarize(c.total, results(c.baseline, c.candidate, c.equal), ChunkUsage{}).Outcome)
		})
	}

	t.Run("a winner that breaks more checks is not better", func(t *testing.T) {
		all := results(80, 180, 40)
		for i := range all {
			if all[i].Winner == Tie {
				all[i].Candidate = &Answer{Status: promptctx.SegmentReview}
				break
			}
		}
		summary := summarize(300, all, ChunkUsage{})
		require.Equal(t, 1, summary.Candidate.Broken)
		require.Equal(t, OutcomeNoDifference, summary.Outcome)
	})

	t.Run("closeness rests on what people wrote", func(t *testing.T) {
		all := results(0, 2, 0)
		all[0].Candidate.Similarity = 90
		all[1].ReferenceFromAI = true
		summary := summarize(2, all, ChunkUsage{})
		require.Equal(t, 1, summary.References)
		require.Equal(t, []float64{50, 90}, []float64{summary.Baseline.Similarity, summary.Candidate.Similarity})
		all[0].ReferenceFromAI = true
		summary = summarize(2, all, ChunkUsage{})
		require.Zero(t, summary.References)
		require.Zero(t, summary.Candidate.Similarity)
	})

	t.Run("strings that were not compared are counted by reason", func(t *testing.T) {
		summary := summarize(2, []result{{FailureCode: CodeCallLimit}, {FailureCode: CodeCallLimit}}, ChunkUsage{})
		require.Zero(t, summary.Compared)
		require.Equal(t, map[string]int{CodeCallLimit: 2}, summary.FailureCodes)
	})
}

func TestEditEffortCountsLongStringsForMore(t *testing.T) {
	answer := func(text string, similarity int) *Answer {
		return &Answer{Text: text, Status: promptctx.SegmentAccepted, Similarity: similarity}
	}
	summary := summarize(3, []result{
		{Baseline: answer("ab", 0), Candidate: answer("abc", 100), Winner: Candidate, ReferenceLength: 10},
		{Baseline: answer(strings.Repeat("é", 90), 90), Candidate: answer("a", 100), Winner: Candidate, ReferenceLength: 80},
		{Baseline: answer("a", 0), Candidate: answer("a", 0), Winner: Tie, ReferenceLength: 500, ReferenceFromAI: true},
	}, ChunkUsage{})
	require.InDelta(t, 19, summary.Baseline.EditEffort, 0.001)
	require.InDelta(t, 45, summary.Baseline.Similarity, 0.001)
	require.Equal(t, []any{0, 2, 0.0, 2}, []any{summary.Baseline.Unedited, summary.Candidate.Unedited, summary.Candidate.EditEffort, summary.References})
	require.Zero(t, summarize(1, nil, ChunkUsage{}).Baseline.EditEffort)
}

func TestCheckJudge(t *testing.T) {
	require.Equal(t, JudgeUnchecked, checkJudge(200, 49, 49).Status)
	require.Equal(t, JudgeTrusted, checkJudge(200, 50, 35).Status)
	require.Equal(t, JudgeNotTrusted, checkJudge(200, 50, 34).Status)
	require.Zero(t, checkJudge(0, 0, 0).Agreement)

	// A small eval can be checked too, but not one with hardly any winners.
	require.Equal(t, JudgeCheck{Status: JudgeUnchecked, ChoicesNeeded: 32, Possible: true}, checkJudge(40, 0, 0))
	require.Equal(t, JudgeTrusted, checkJudge(40, 32, 30).Status)
	require.True(t, checkJudge(20, 0, 0).Possible)
	require.False(t, checkJudge(19, 0, 0).Possible)
}

func TestParseVerdict(t *testing.T) {
	for raw, want := range map[string]string{
		`{"winner":"first"}`:                     pickFirst,
		"```json\n{\"winner\": \"Second\"}\n```": pickSecond,
		`I think {"winner":"tie"}.`:              Tie,
	} {
		answer, err := parseVerdict(raw)
		require.NoError(t, err, raw)
		require.Equal(t, verdict{pick: want}, answer)
	}
	for raw, want := range map[string]verdict{
		`{"problem":"Terminology","reason":" \"Konto\" is {not} the term. ","winner":"first"}`: {pickFirst, ProblemTerminology, `"Konto" is {not} the term.`},
		`{"problem":"tone","reason":"Too casual","winner":"second"}`:                           {pickSecond, "", "Too casual"},
		`{"problem":["meaning"],"reason":null,"winner":"second"}`:                              {pickSecond, "", ""},
		`{"problem":"style","reason":"Equal","winner":"tie"}`:                                  {Tie, "", ""},
		`{"reason":"` + strings.Repeat("é", 400) + `","winner":"first"}`:                       {pickFirst, "", strings.Repeat("é", reasonMaxLength) + "…"},
	} {
		answer, err := parseVerdict(raw)
		require.NoError(t, err, raw)
		require.Equal(t, want, answer)
	}
	for _, raw := range []string{"", "first", `{"winner":"baseline"}`, `}{`, `{"winner":1}`} {
		_, err := parseVerdict(raw)
		require.ErrorIs(t, err, errJudgeUnreadable, raw)
	}
	require.Equal(t, Baseline, winnerOf(pickFirst, true))
	require.Equal(t, Candidate, winnerOf(pickFirst, false))
	require.Equal(t, Baseline, winnerOf(pickSecond, false))
	require.Equal(t, Tie, winnerOf(Tie, false))
}

func TestAskTriesAgainOnlyWhenItMayHelp(t *testing.T) {
	calls := 0
	answer, err := ask(t.Context(), func(context.Context, translator.Request) (string, error) {
		if calls++; calls == 1 {
			return "no idea", nil
		}
		return `{"winner":"first"}`, nil
	}, translator.Request{})
	require.NoError(t, err)
	require.Equal(t, pickFirst, answer.pick)
	require.Equal(t, 2, calls)

	calls = 0
	_, err = ask(t.Context(), func(context.Context, translator.Request) (string, error) {
		calls++
		return "", errors.New("bad request")
	}, translator.Request{})
	require.Error(t, err)
	require.Equal(t, 1, calls)
}

func TestJudgeRequestDoesNotNameTheVersions(t *testing.T) {
	request, err := judgeRequest("google/judge", judgeInput{SourceText: "Save <b>", First: "A", Second: "B"})
	require.NoError(t, err)
	require.Contains(t, request.UserPrompt, "Save <b>")
	sent := strings.ToLower(request.SystemPrompt + request.UserPrompt)
	require.NotContains(t, sent, "baseline")
	require.NotContains(t, sent, "candidate")
}

func TestJudgeSeesOnlyTheStringsTerms(t *testing.T) {
	yes, no := true, false
	prompt := promptctx.SandboxContext{GlossaryTerms: []promptctx.GlossaryTerm{
		{SourceTerm: "account", TargetTerm: "Kundenkonto", TargetLocale: "de", Forbidden: &no, AcceptedTargetTerms: []string{"Konto"}},
		{SourceTerm: "account", TargetTerm: "Account", TargetLocale: "de", Forbidden: &yes, Description: "Not German"},
		{SourceTerm: "order", TargetTerm: "Bestellung", TargetLocale: "de", Forbidden: &no},
	}}
	require.Equal(t, []judgeTerm{
		{Source: "account", Translation: "Kundenkonto", Accepted: []string{"Konto"}},
		{Source: "account", Translation: "Account", Forbidden: true, Note: "Not German"},
	}, judgeTerms(prompt, "de-DE", "Open an account"))
	require.Empty(t, judgeTerms(promptctx.SandboxContext{}, "de-DE", "Open an account"))
}

func TestDefaultJudgeComesFromAnotherProvider(t *testing.T) {
	require.Equal(t, "google/gemini-3.8-flash", DefaultJudge("openai/a", "anthropic/b"))
	require.Equal(t, "anthropic/claude-sonnet-5", DefaultJudge("openai/a", "google/b"))
	require.Equal(t, "openai/gpt-6-luna", DefaultJudge("google/a", "anthropic/b"))
	require.Equal(t, "anthropic/claude-sonnet-5", DefaultJudge("openai/a", googleTranslate))
	require.Equal(t, "google/gemini-3.8-flash", DefaultJudge("openai/a", "deepl/deepl"))
	_, err := chooseJudge("deepl/deepl", "openai/a", "google/b")
	require.ErrorContains(t, err, "engine_cannot_judge")
}
