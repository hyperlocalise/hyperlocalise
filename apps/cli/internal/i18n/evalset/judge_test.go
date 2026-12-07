package evalset

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const judgeTestTests = `
tests:
  - id: cta
    vars:
      source: "Save"
    locales:
      - locale: fr-FR
`

func loadJudgeDataset(t *testing.T, judge string) (*Dataset, error) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "evalset.yaml")
	if err := os.WriteFile(path, []byte(judge+judgeTestTests), 0o600); err != nil {
		t.Fatal(err)
	}
	return Load(path)
}

func TestLoadJudgeScalarDecisionMode(t *testing.T) {
	dataset, err := loadJudgeDataset(t, "judge: decision\n")
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if dataset.Judge.NormalizedMode() != JudgeModeDecision {
		t.Errorf("mode = %q", dataset.Judge.Mode)
	}
}

func TestLoadJudgeDecisionMapping(t *testing.T) {
	dataset, err := loadJudgeDataset(t, "judge:\n  mode: decision\n  provider: gateway\n  model: typesafe-ai/jev\n  rationale: true\n")
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if dataset.Judge.Provider != "gateway" || dataset.Judge.Model != "typesafe-ai/jev" || !dataset.Judge.Rationale {
		t.Errorf("judge = %+v", dataset.Judge)
	}
}

func TestLoadJudgeRejectsInvalidDecisionConfig(t *testing.T) {
	cases := map[string]string{
		"unknown key":     "judge:\n  mode: decision\n  temperature: 0\n",
		"unknown mode":    "judge: rubric\n",
		"llm provider":    "judge:\n  mode: decision\n  provider: openai\n",
		"prompt":          "judge:\n  mode: decision\n  prompt: be strict\n",
		"other assertion": "judge:\n  mode: decision\n  assertions: [factuality]\n",
	}
	for name, judge := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := loadJudgeDataset(t, judge); err == nil {
				t.Fatal("expected an error")
			}
		})
	}
	if _, err := loadJudgeDataset(t, "judge:\n  mode: decision\n  assertions: [llm-rubric]\n"); err != nil {
		t.Errorf("llm-rubric assertion: %v", err)
	}
	if _, err := loadJudgeDataset(t, "judge:\n  provider: openai\n  model: gpt-5.2\n"); err != nil {
		t.Errorf("llm judge mapping: %v", err)
	}
	_, err := loadJudgeDataset(t, "judge:\n  mode: decision\n  temperature: 0\n")
	if err == nil || !strings.Contains(err.Error(), "temperature") {
		t.Errorf("unknown key error = %v", err)
	}
}
