package joblifecycle

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/aipolicy"
	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
)

// AI feature gate codes and messages, as ai-features.ts names them.
const (
	CodeAIFeaturesRequired    = "ai_features_required"
	CodeAIFeaturesCheckFailed = "ai_features_check_failed"
	CodeAICreditExhausted     = "ai_credit_exhausted"
	CodeAIDisabled            = aipolicy.CodeDisabled
	MessageAIFeaturesRequired = "AI features are not included in your current plan."
	MessageAICreditExhausted  = "Your workspace has used all of its AI credit. Change your plan on the Billing page, or wait for your AI credit to renew."
	// minAICreditUSD is the smallest AI credit balance that still allows a call. Without it Autumn
	// asks for a whole unit ($1) and refuses any smaller balance.
	minAICreditUSD = 0.01
)

// AIFeaturesError is why the gate refused. Cause is set when a check failed.
type AIFeaturesError struct {
	Code    string
	Message string
	Cause   error
}

func (e *AIFeaturesError) Error() string { return e.Code + ": " + e.Message }

// ErrorCode is the refusal's code.
func (e *AIFeaturesError) ErrorCode() string { return e.Code }

func (e *AIFeaturesError) Unwrap() error { return e.Cause }

// Model sources a translation job can pin in its metadata, as model-preferences.ts names them.
const (
	ModelSourceBYOK    = "byok"
	ModelSourceManaged = "managed"
)

// ModelSourceFromMetadata ports readTranslationModelChoice: the model source a job pinned in its
// input metadata, or "" when it pinned no model and runs on the workspace preference. Jobs made
// before modelSource existed stored only modelProvider and modelId, and always used a workspace
// key. Any other modelSource value is treated as managed, so the credit check is not skipped.
// A job whose languages use different models lists them in languageModels: it is managed as soon as
// one of them is, or when the list cannot be read.
func ModelSourceFromMetadata(metadata map[string]string) string {
	if stored, ok := metadata["languageModels"]; ok {
		return languageModelsSource(stored)
	}
	if source, ok := metadata["modelSource"]; ok {
		if source == ModelSourceBYOK {
			return ModelSourceBYOK
		}
		return ModelSourceManaged
	}
	if metadata["modelProvider"] != "" && metadata["modelId"] != "" {
		return ModelSourceBYOK
	}
	return ""
}

func languageModelsSource(stored string) string {
	var groups []struct {
		Model struct {
			Source string `json:"source"`
		} `json:"model"`
	}
	if err := json.Unmarshal([]byte(stored), &groups); err != nil || len(groups) == 0 {
		return ModelSourceManaged
	}
	for _, group := range groups {
		if group.Model.Source != ModelSourceBYOK {
			return ModelSourceManaged
		}
	}
	return ModelSourceBYOK
}

// CheckAIFeatures ports ensureAiFeaturesAllowed for translation: Autumn ai_features must be on the
// plan, and the workspace must have AI credit left unless the translation runs on its own model
// key. modelSource is the job's pinned source (see ModelSourceFromMetadata); when it is empty the
// workspace's translation preference decides, and a workspace with no saved preferences uses its
// own key when it has one, as organizationHasOwnModelKey does. It fails closed: no Autumn key
// refuses. It returns nil or an *AIFeaturesError. AI that is switched off for the workspace, the
// project's team or the project is refused first, whatever the plan or the model key. projectID is
// empty for work on no project. targetLocales are the languages to translate into: without a pinned
// source, a language with a model of its own follows that one.
func CheckAIFeatures(ctx context.Context, db DB, client *autumn.Client, organizationID, projectID, modelSource string, targetLocales []string) error {
	if err := CheckAIPolicy(ctx, db, organizationID, projectID); err != nil {
		return err
	}
	notIncluded := &AIFeaturesError{Code: CodeAIFeaturesRequired, Message: MessageAIFeaturesRequired}
	if !client.HasSecretKey() {
		return notIncluded
	}
	features, err := client.Check(ctx, autumn.CheckRequest{CustomerID: organizationID, FeatureID: autumn.AIFeatures})
	if err != nil {
		return &AIFeaturesError{Code: CodeAIFeaturesCheckFailed, Message: "Unable to verify AI feature access.", Cause: err}
	}
	if !features.Allowed {
		return notIncluded
	}
	ownModelKey, err := usesOwnModelKey(ctx, db, organizationID, modelSource, targetLocales)
	if err != nil {
		return &AIFeaturesError{Code: CodeAIFeaturesCheckFailed, Message: "Unable to verify AI credit.", Cause: err}
	}
	if ownModelKey {
		return nil
	}
	required := minAICreditUSD
	credit, err := client.Check(ctx, autumn.CheckRequest{CustomerID: organizationID, FeatureID: autumn.AITokens, RequiredBalance: &required})
	if err != nil {
		return &AIFeaturesError{Code: CodeAIFeaturesCheckFailed, Message: "Unable to verify AI credit.", Cause: err}
	}
	if !credit.Allowed {
		return &AIFeaturesError{Code: CodeAICreditExhausted, Message: MessageAICreditExhausted}
	}
	return nil
}

// usesOwnModelKey reports whether a translation runs on the workspace's own model key, so the
// workspace pays its provider. A connected key alone is not enough: a workspace can keep
// translation on the managed model after connecting one. One language on a managed model is enough
// to spend AI credit, as in ensureTranslationAiFeaturesAllowed.
func usesOwnModelKey(ctx context.Context, db DB, organizationID, modelSource string, targetLocales []string) (bool, error) {
	if modelSource != "" {
		return modelSource == ModelSourceBYOK, nil
	}
	var hasKey bool
	var stored []byte
	err := db.QueryRow(ctx, `select
        exists (select 1 from organization_llm_provider_credentials where organization_id = $1),
        (select preferences from organization_model_preferences where organization_id = $1)`,
		organizationID).Scan(&hasKey, &stored)
	if err != nil {
		return false, err
	}
	if stored == nil {
		return hasKey, nil
	}
	var preferences translationPreferences
	if err := json.Unmarshal(stored, &preferences); err != nil {
		return false, fmt.Errorf("read model preferences: %w", err)
	}
	return preferences.useOwnKey(targetLocales), nil
}

type modelChoice struct {
	Source string `json:"source"`
}

// translationPreferences is the part of ModelPreferences in model-preferences.ts that says who pays
// for a translation.
type translationPreferences struct {
	Translation         modelChoice            `json:"translation"`
	TranslationByLocale map[string]modelChoice `json:"translationByLocale"`
}

// useOwnKey reports whether every language runs on the workspace's own key. With no languages, the
// translation model decides.
func (p translationPreferences) useOwnKey(targetLocales []string) bool {
	if len(targetLocales) == 0 {
		return p.Translation.Source == ModelSourceBYOK
	}
	byLocale := make(map[string]modelChoice, len(p.TranslationByLocale))
	for locale, model := range p.TranslationByLocale {
		byLocale[localeKey(locale)] = model
	}
	for _, locale := range targetLocales {
		if modelForLocale(byLocale, p.Translation, locale).Source != ModelSourceBYOK {
			return false
		}
	}
	return true
}

// modelForLocale ports translationModelFor: a language without a model of its own uses that of its
// base language, so fr covers fr-CA, or else the translation model.
func modelForLocale(byLocale map[string]modelChoice, fallback modelChoice, locale string) modelChoice {
	for key := localeKey(locale); key != ""; {
		if model, ok := byLocale[key]; ok {
			return model
		}
		key = key[:max(strings.LastIndexByte(key, '-'), 0)]
	}
	return fallback
}

func localeKey(locale string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(locale), "_", "-"))
}

// CheckAIPolicy refuses when AI is switched off for the workspace, the project's team or the
// project. It returns nil or an *AIFeaturesError.
func CheckAIPolicy(ctx context.Context, db aipolicy.DB, organizationID, projectID string) error {
	disabledBy, err := aipolicy.Read(ctx, db, organizationID, projectID)
	if err != nil {
		return &AIFeaturesError{Code: CodeAIFeaturesCheckFailed, Message: "Unable to verify AI feature access.", Cause: err}
	}
	if disabledBy != aipolicy.On {
		return &AIFeaturesError{Code: CodeAIDisabled, Message: disabledBy.Message()}
	}
	return nil
}
