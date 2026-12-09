package evalsvc

import (
	"encoding/json"
	"math"
	"testing"
)

// judgeParsers lists every parser that reads a judge model's reply. The reply is untrusted
// model output, so each one must either fail or return a finite score in [0,1].
var judgeParsers = map[string]judgeParseFunc{
	"llm_judge":            parseJudgeResult,
	"factuality":           parseFactualityJudgeResult,
	"g_eval":               parseGEvalJudgeResult,
	"closed_qa":            parseClosedQAJudgeResult,
	"answer_relevance":     parseAnswerRelevanceJudgeResult,
	"context_faithfulness": parseContextFaithfulnessJudgeResult,
	"context_recall":       parseContextRecallJudgeResult,
}

func assertJudgeResultUsable(t testing.TB, name string, raw string, got JudgeResult) {
	t.Helper()
	if got.Score == nil {
		t.Fatalf("%s(%q): nil score without an error", name, raw)
	}
	score := *got.Score
	if math.IsNaN(score) || math.IsInf(score, 0) || score < 0 || score > 1 {
		t.Fatalf("%s(%q): score %v outside [0,1]", name, raw, score)
	}
	if _, err := json.Marshal(got); err != nil {
		t.Fatalf("%s(%q): result does not encode as JSON: %v", name, raw, err)
	}
}

func TestJudgeParsersRejectNonFiniteScores(t *testing.T) {
	values := []string{`"NaN"`, `"nan"`, `" NaN "`, `"Inf"`, `"+Inf"`, `"-Infinity"`, `"1e400"`}
	for _, value := range values {
		cases := map[string]string{
			"llm_judge score":             `{"score":` + value + `,"rationale":"r"}`,
			"llm_judge rubric":            `{"rubric":{"accuracy":` + value + `,"terminology":4,"fluency":4,"localeFit":3,"formattingSafety":5,"policyTone":4}}`,
			"factuality score":            `{"score":` + value + `,"rationale":"r","grounded":true,"hallucinations":[]}`,
			"g_eval dimension":            `{"rationale":"r","dimensions":{"coherence":` + value + `,"adequacy":1,"toneControl":1,"styleConformance":1}}`,
			"closed_qa coverage":          `{"rationale":"r","verdict":"correct","coverage":` + value + `}`,
			"answer_relevance focus":      `{"rationale":"r","focus":` + value + `,"intentAlignment":1}`,
			"context_faithfulness score":  `{"rationale":"r","faithful":true,"unsupportedClaims":[],"score":` + value + `}`,
			"context_recall expectedFact": `{"rationale":"r","coveredFacts":1,"expectedFacts":` + value + `}`,
		}
		parsers := map[string]judgeParseFunc{
			"llm_judge score":             parseJudgeResult,
			"llm_judge rubric":            parseJudgeResult,
			"factuality score":            parseFactualityJudgeResult,
			"g_eval dimension":            parseGEvalJudgeResult,
			"closed_qa coverage":          parseClosedQAJudgeResult,
			"answer_relevance focus":      parseAnswerRelevanceJudgeResult,
			"context_faithfulness score":  parseContextFaithfulnessJudgeResult,
			"context_recall expectedFact": parseContextRecallJudgeResult,
		}
		for name, raw := range cases {
			t.Run(name+"/"+value, func(t *testing.T) {
				if got, err := parsers[name](raw); err == nil {
					t.Fatalf("expected an error, got score %v", got.Score)
				}
			})
		}
	}
}

func TestParseJudgeResultBareNumber(t *testing.T) {
	cases := []struct {
		raw     string
		want    float64
		wantErr bool
	}{
		{raw: "0.8", want: 0.8},
		{raw: "```\n0.12345\n```", want: 0.123},
		{raw: "1", want: 1},
		{raw: "0", want: 0},
		{raw: "NaN", wantErr: true},
		{raw: "Inf", wantErr: true},
		{raw: "1.01", wantErr: true},
		{raw: "-0.1", wantErr: true},
		{raw: "", wantErr: true},
		{raw: "great", wantErr: true},
	}
	for _, tc := range cases {
		got, err := parseJudgeResult(tc.raw)
		if tc.wantErr {
			if err == nil {
				t.Fatalf("parseJudgeResult(%q): expected error, got %v", tc.raw, *got.Score)
			}
			continue
		}
		if err != nil {
			t.Fatalf("parseJudgeResult(%q): %v", tc.raw, err)
		}
		if *got.Score != tc.want {
			t.Fatalf("parseJudgeResult(%q) = %v, want %v", tc.raw, *got.Score, tc.want)
		}
	}
}

func TestParseClosedQAJudgeResult(t *testing.T) {
	cases := []struct {
		name    string
		raw     string
		want    float64
		wantErr bool
	}{
		{name: "correct keeps coverage", raw: `{"rationale":"r","verdict":"correct","coverage":0.9}`, want: 0.9},
		{name: "verdict is case and space insensitive", raw: `{"rationale":"r","verdict":"  Correct ","coverage":"0.9"}`, want: 0.9},
		{name: "partially correct halves coverage", raw: `{"rationale":"r","verdict":"partially_correct","coverage":0.8}`, want: 0.4},
		{name: "incorrect scores zero", raw: `{"rationale":"r","verdict":"incorrect","coverage":1}`, want: 0},
		{name: "unknown verdict scores zero", raw: `{"rationale":"r","verdict":"maybe","coverage":1}`, want: 0},
		{name: "explicit score wins", raw: `{"rationale":"r","verdict":"incorrect","coverage":1,"score":0.3}`, want: 0.3},
		{name: "missing coverage", raw: `{"rationale":"r","verdict":"correct"}`, wantErr: true},
		{name: "coverage out of range", raw: `{"rationale":"r","verdict":"correct","coverage":2}`, wantErr: true},
		{name: "missing verdict", raw: `{"rationale":"r","coverage":1}`, wantErr: true},
		{name: "missing rationale", raw: `{"verdict":"correct","coverage":1}`, wantErr: true},
		{name: "explicit score out of range", raw: `{"rationale":"r","verdict":"correct","coverage":1,"score":7}`, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseClosedQAJudgeResult(tc.raw)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %v", *got.Score)
				}
				return
			}
			if err != nil {
				t.Fatalf("parse: %v", err)
			}
			assertJudgeResultUsable(t, "closed_qa", tc.raw, got)
			if *got.Score != tc.want {
				t.Fatalf("score = %v, want %v", *got.Score, tc.want)
			}
		})
	}
}

func TestParseAnswerRelevanceJudgeResult(t *testing.T) {
	cases := []struct {
		name    string
		raw     string
		want    float64
		wantErr bool
	}{
		{name: "averages focus and intent", raw: `{"rationale":"r","focus":1,"intentAlignment":0.5}`, want: 0.75},
		{name: "accepts string numbers", raw: `{"rationale":"r","focus":"0.2","intentAlignment":"0.4"}`, want: 0.3},
		{name: "explicit score wins", raw: `{"rationale":"r","focus":1,"intentAlignment":1,"score":0.1}`, want: 0.1},
		{name: "missing intent", raw: `{"rationale":"r","focus":1}`, wantErr: true},
		{name: "negative focus", raw: `{"rationale":"r","focus":-0.5,"intentAlignment":1}`, wantErr: true},
		{name: "focus is a bool", raw: `{"rationale":"r","focus":true,"intentAlignment":1}`, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseAnswerRelevanceJudgeResult(tc.raw)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %v", *got.Score)
				}
				return
			}
			if err != nil {
				t.Fatalf("parse: %v", err)
			}
			assertJudgeResultUsable(t, "answer_relevance", tc.raw, got)
			if *got.Score != tc.want {
				t.Fatalf("score = %v, want %v", *got.Score, tc.want)
			}
		})
	}
}

func TestParseContextRecallJudgeResult(t *testing.T) {
	cases := []struct {
		name    string
		raw     string
		want    float64
		wantErr bool
	}{
		{name: "ratio of facts", raw: `{"rationale":"r","coveredFacts":2,"expectedFacts":3}`, want: 0.667},
		{name: "string counts", raw: `{"rationale":"r","coveredFacts":"1","expectedFacts":" 4 "}`, want: 0.25},
		{name: "more covered than expected caps at one", raw: `{"rationale":"r","coveredFacts":5,"expectedFacts":3}`, want: 1},
		{name: "no expected facts scores zero", raw: `{"rationale":"r","coveredFacts":0,"expectedFacts":0}`, want: 0},
		{name: "whole float counts are fine", raw: `{"rationale":"r","coveredFacts":2.0,"expectedFacts":4.0}`, want: 0.5},
		{name: "explicit score wins", raw: `{"rationale":"r","coveredFacts":0,"expectedFacts":3,"score":0.9}`, want: 0.9},
		{name: "negative covered count", raw: `{"rationale":"r","coveredFacts":-1,"expectedFacts":2}`, wantErr: true},
		{name: "negative expected count", raw: `{"rationale":"r","coveredFacts":1,"expectedFacts":-2}`, wantErr: true},
		{name: "fractional count", raw: `{"rationale":"r","coveredFacts":2.7,"expectedFacts":3}`, wantErr: true},
		{name: "fractional string count", raw: `{"rationale":"r","coveredFacts":"2.5","expectedFacts":3}`, wantErr: true},
		{name: "huge count", raw: `{"rationale":"r","coveredFacts":1,"expectedFacts":1e30}`, wantErr: true},
		{name: "missing covered count", raw: `{"rationale":"r","expectedFacts":3}`, wantErr: true},
		{name: "count is a bool", raw: `{"rationale":"r","coveredFacts":true,"expectedFacts":3}`, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseContextRecallJudgeResult(tc.raw)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %v", *got.Score)
				}
				return
			}
			if err != nil {
				t.Fatalf("parse: %v", err)
			}
			assertJudgeResultUsable(t, "context_recall", tc.raw, got)
			if *got.Score != tc.want {
				t.Fatalf("score = %v, want %v", *got.Score, tc.want)
			}
		})
	}
}

func TestParseRubricDimension(t *testing.T) {
	cases := []struct {
		value   any
		want    float64
		wantErr bool
	}{
		{value: 1.0, want: 1},
		{value: 5.0, want: 5},
		{value: " 3 ", want: 3},
		{value: 0.0, wantErr: true},
		{value: 5.5, wantErr: true},
		{value: math.NaN(), wantErr: true},
		{value: "NaN", wantErr: true},
		{value: "six", wantErr: true},
		{value: nil, wantErr: true},
		{value: true, wantErr: true},
	}
	for _, tc := range cases {
		got, err := parseRubricDimension(tc.value)
		if tc.wantErr {
			if err == nil {
				t.Fatalf("parseRubricDimension(%#v): expected error, got %v", tc.value, got)
			}
			continue
		}
		if err != nil {
			t.Fatalf("parseRubricDimension(%#v): %v", tc.value, err)
		}
		if got != tc.want {
			t.Fatalf("parseRubricDimension(%#v) = %v, want %v", tc.value, got, tc.want)
		}
	}
}

func FuzzJudgeParsers(f *testing.F) {
	seeds := []string{
		`0.5`,
		`NaN`,
		"```json\n{\"score\":0.4,\"rationale\":\"ok\"}\n```",
		`{"score":"NaN","rationale":"r"}`,
		`{"rubric":{"accuracy":5,"terminology":4,"fluency":4,"localeFit":3,"formattingSafety":5,"policyTone":4}}`,
		`{"score":0.9,"rationale":"r","grounded":true,"hallucinations":["x"]}`,
		`{"rationale":"r","dimensions":{"coherence":1,"adequacy":0.5,"toneControl":"0.5","styleConformance":0}}`,
		`{"rationale":"r","verdict":"partially_correct","coverage":"0.6"}`,
		`{"rationale":"r","focus":0.1,"intentAlignment":0.9}`,
		`{"rationale":"r","faithful":false,"unsupportedClaims":[]}`,
		`{"rationale":"r","coveredFacts":"3","expectedFacts":2}`,
		`{"rationale":"r","coveredFacts":-3,"expectedFacts":-2}`,
	}
	for _, seed := range seeds {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, raw string) {
		for name, parse := range judgeParsers {
			got, err := parse(raw)
			if err != nil {
				continue
			}
			assertJudgeResultUsable(t, name, raw, got)
		}
	})
}
