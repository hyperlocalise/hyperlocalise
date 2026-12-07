package cmd

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/apps/cli/internal/i18n/evalsvc"
	"github.com/spf13/cobra"
	"gopkg.in/yaml.v3"
)

type evalCorrelateOptions struct {
	referencePath string
	candidatePath string
	labelsPath    string
	outputPath    string
}

func newEvalCorrelateCmd() *cobra.Command {
	o := evalCorrelateOptions{}
	cmd := &cobra.Command{
		Use:   "correlate",
		Short: "compare two judges' scores on the same runs, and with human labels",
		Long: "Compare a candidate judge (for example --eval-judge decision) with a reference judge " +
			"(for example the LLM judge) run on the same eval set and experiments. Reports Pearson and " +
			"Spearman correlation, each judge's correlation with human labels when --labels is given, " +
			"and each judge's call count, wall time and estimated cost.",
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, _ []string) error {
			if strings.TrimSpace(o.referencePath) == "" || strings.TrimSpace(o.candidatePath) == "" {
				return fmt.Errorf("--reference and --candidate are required")
			}
			reference, err := loadEvalReport(o.referencePath)
			if err != nil {
				return err
			}
			candidate, err := loadEvalReport(o.candidatePath)
			if err != nil {
				return err
			}
			var labels []evalsvc.HumanLabel
			if strings.TrimSpace(o.labelsPath) != "" {
				labels, err = loadHumanLabels(o.labelsPath)
				if err != nil {
					return err
				}
			}
			result, err := evalsvc.CorrelateJudges(reference, candidate, labels)
			if err != nil {
				return err
			}
			if err := writeJudgeCorrelation(cmd.OutOrStdout(), result); err != nil {
				return err
			}
			if strings.TrimSpace(o.outputPath) != "" {
				encoded, err := json.MarshalIndent(result, "", "  ")
				if err != nil {
					return fmt.Errorf("marshal correlation report: %w", err)
				}
				if err := os.WriteFile(o.outputPath, append(encoded, '\n'), 0o600); err != nil {
					return fmt.Errorf("write correlation report: %w", err)
				}
			}
			return nil
		},
	}
	cmd.Flags().StringVar(&o.referencePath, "reference", "", "reference eval report JSON path (for example the LLM judge)")
	cmd.Flags().StringVar(&o.candidatePath, "candidate", "", "candidate eval report JSON path (for example the decision judge)")
	cmd.Flags().StringVar(&o.labelsPath, "labels", "", "optional human labels (YAML or JSON list of caseId, locale, experimentId, score 0-1)")
	cmd.Flags().StringVar(&o.outputPath, "output", "", "optional JSON path for the correlation report")
	return cmd
}

func loadHumanLabels(path string) ([]evalsvc.HumanLabel, error) {
	content, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read labels: %w", err)
	}
	var labels []evalsvc.HumanLabel
	if err := yaml.Unmarshal(content, &labels); err != nil {
		return nil, fmt.Errorf("decode labels: %w", err)
	}
	return labels, nil
}

func formatCorrelationValue(value *float64) string {
	if value == nil {
		return "n/a"
	}
	return fmt.Sprintf("%.3f", *value)
}

func writeJudgeCorrelation(w io.Writer, result evalsvc.JudgeCorrelationReport) error {
	lines := []string{
		"judge      mode      model                        calls  failed  total_ms    avg_ms   input_tokens  est_cost_usd",
	}
	for _, row := range []struct {
		name string
		cost evalsvc.JudgeCost
	}{{"reference", result.Reference}, {"candidate", result.Candidate}} {
		mode := row.cost.Mode
		if mode == "" {
			mode = "llm"
		}
		cost := "n/a"
		if row.cost.Mode == "decision" {
			cost = fmt.Sprintf("%.6f", row.cost.EstimatedCostUSD)
		}
		lines = append(lines, fmt.Sprintf("%-10s %-9s %-28s %5d  %6d  %9.0f  %8.0f  %12d  %12s",
			row.name, mode, row.cost.Model, row.cost.JudgeCalls, row.cost.FailedJudges,
			row.cost.TotalJudgeLatencyMS, row.cost.AverageJudgeLatencyMS, row.cost.DecisionInputTokens, cost))
	}
	lines = append(lines, "")
	lines = append(lines, "comparison              pairs  pearson  spearman  mean_abs_diff")
	rows := []struct {
		name string
		c    *evalsvc.Correlation
	}{{"candidate vs reference", &result.CandidateReference}, {"candidate vs human", result.CandidateHuman}, {"reference vs human", result.ReferenceHuman}}
	for _, row := range rows {
		if row.c == nil {
			continue
		}
		lines = append(lines, fmt.Sprintf("%-22s %6d  %7s  %8s  %13s", row.name, row.c.Pairs,
			formatCorrelationValue(row.c.Pearson), formatCorrelationValue(row.c.Spearman), formatCorrelationValue(row.c.MeanAbsoluteDifference)))
	}
	_, err := io.WriteString(w, strings.Join(lines, "\n")+"\n")
	return err
}
