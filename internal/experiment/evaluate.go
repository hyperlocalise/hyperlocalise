package experiment

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
)

type OtaMetadata struct {
	Hash   string `json:"hash"`
	Branch string `json:"branch"`
	Format string `json:"format"`
	// BaseURL is set only when the pack is on a customer's own CDN.
	BaseURL string `json:"baseUrl,omitempty"`
}

type Resolution struct {
	Key          string
	Value        any
	Reason       string
	Variant      string
	Error        string
	ErrorDetails string
	Ota          *OtaMetadata
	// variantID finds the pack: variant keys repeat across experiments.
	variantID string
}

func evaluateFlags(ctx context.Context, store Store, organizationID string, flags []FlagRecord, targetingKey string, attributes map[string]any) ([]Resolution, error) {
	flagIDs := make([]string, 0, len(flags))
	for _, flag := range flags {
		if flag.Kind != "config" {
			flagIDs = append(flagIDs, flag.ID)
		}
	}

	rows, err := store.LoadEvalRows(ctx, organizationID, flagIDs)
	if err != nil {
		return nil, err
	}
	rowsByFlag := make(map[string][]EvalRow, len(flagIDs))
	for _, row := range rows {
		rowsByFlag[row.FlagID] = append(rowsByFlag[row.FlagID], row)
	}

	resolutions := make([]Resolution, 0, len(flags))
	for _, flag := range flags {
		if flag.Kind == "config" {
			resolutions = append(resolutions, resolveConfig(flag))
			continue
		}
		resolutions = append(resolutions, resolveExperiment(flag, rowsByFlag[flag.ID], targetingKey, attributes))
	}
	if err := attachOta(ctx, store, organizationID, resolutions); err != nil {
		return nil, err
	}
	return resolutions, nil
}

func attachOta(ctx context.Context, store Store, organizationID string, resolutions []Resolution) error {
	var variantIDs []string
	for _, resolution := range resolutions {
		if resolution.variantID != "" && !slices.Contains(variantIDs, resolution.variantID) {
			variantIDs = append(variantIDs, resolution.variantID)
		}
	}
	if len(variantIDs) == 0 {
		return nil
	}
	bindings, err := store.LoadOtaBindings(ctx, organizationID, variantIDs)
	if err != nil {
		return err
	}
	byVariant := make(map[string]OtaBinding, len(bindings))
	for _, binding := range bindings {
		byVariant[binding.VariantID] = binding
	}
	for i, resolution := range resolutions {
		binding, ok := byVariant[resolution.variantID]
		if !ok {
			continue
		}
		resolutions[i].Ota = &OtaMetadata{
			Hash:    binding.Hash,
			Branch:  binding.Branch,
			Format:  publicOtaFormat(binding.Format),
			BaseURL: binding.BaseURL,
		}
	}
	return nil
}

func publicOtaFormat(format string) string {
	switch strings.ReplaceAll(format, "_", "-") {
	case "android-xml":
		return "android-xml"
	case "ios-strings":
		return "ios-strings"
	default:
		return "json"
	}
}

func resolveConfig(flag FlagRecord) Resolution {
	if len(flag.ConfigValue) == 0 {
		return Resolution{
			Key:          flag.Key,
			Reason:       "ERROR",
			Error:        "GENERAL",
			ErrorDetails: "Config flag has no value",
		}
	}
	var value any
	if err := json.Unmarshal(flag.ConfigValue, &value); err != nil {
		return Resolution{
			Key:          flag.Key,
			Reason:       "ERROR",
			Error:        "PARSE_ERROR",
			ErrorDetails: "Config flag value is not valid JSON",
		}
	}
	return Resolution{Key: flag.Key, Value: value, Reason: "STATIC"}
}

// MatchVisitor returns the first row whose traffic and audience include the visitor. inTraffic
// tells a visitor the audience turned away from one the traffic share never reached.
func MatchVisitor(rows []EvalRow, targetingKey string, attributes map[string]any) (match *EvalRow, inTraffic bool) {
	for i := range rows {
		row := &rows[i]
		bucket := calculateBucket(row.ExperimentID, targetingKey, row.Seed)
		if bucket < row.AllocStart || bucket > row.AllocEnd {
			continue
		}
		inTraffic = true
		if ok, err := evaluateCriterion(row.Criterion, attributes); err == nil && ok {
			return row, true
		}
	}
	return nil, inTraffic
}

// AssignmentValue is what an app reads for a flag on a matched variant.
func AssignmentValue(enabled bool, payload json.RawMessage) any {
	if !enabled {
		return false
	}
	if len(payload) > 0 {
		var value any
		if err := json.Unmarshal(payload, &value); err == nil {
			return value
		}
	}
	return true
}

func resolveExperiment(flag FlagRecord, rows []EvalRow, targetingKey string, attributes map[string]any) Resolution {
	row, _ := MatchVisitor(rows, targetingKey, attributes)
	if row == nil {
		return Resolution{Key: flag.Key, Value: false, Reason: "STATIC"}
	}
	resolution := Resolution{
		Key:     flag.Key,
		Value:   AssignmentValue(row.Enabled, row.Payload),
		Variant: row.VariantKey,
	}
	switch {
	case !row.Enabled:
		// No pack either: a variant whose flag is off keeps what the app ships with.
		resolution.Reason = "DISABLED"
		return resolution
	case len(row.Criterion) > 0 && string(row.Criterion) != "null":
		resolution.Reason = "TARGETING_MATCH"
	default:
		resolution.Reason = "SPLIT"
	}
	resolution.variantID = row.VariantID
	return resolution
}
