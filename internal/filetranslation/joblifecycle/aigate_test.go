package joblifecycle

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	"github.com/stretchr/testify/require"
)

func TestModelSourceFromMetadata(t *testing.T) {
	for name, tc := range map[string]struct {
		metadata map[string]string
		want     string
	}{
		"no metadata":          {nil, ""},
		"no model":             {map[string]string{"instructions": "be brief"}, ""},
		"pinned byok":          {map[string]string{"modelSource": "byok", "modelProvider": "openai", "modelId": "gpt-5"}, ModelSourceBYOK},
		"pinned managed":       {map[string]string{"modelSource": "managed", "modelProvider": "openai", "modelId": "gpt-5"}, ModelSourceManaged},
		"pinned Lara":          {map[string]string{"modelSource": "managed", "modelProvider": "lara", "modelId": "lara"}, ModelSourceManaged},
		"legacy model is byok": {map[string]string{"modelProvider": "openai", "modelId": "gpt-5"}, ModelSourceBYOK},
		"half a legacy model":  {map[string]string{"modelProvider": "openai"}, ""},
		"mixed models, one managed": {map[string]string{
			"modelSource":    "byok",
			"modelProvider":  "openai",
			"modelId":        "gpt-5",
			"languageModels": `[{"model":{"source":"byok"},"locales":["de"]},{"model":{"source":"managed"},"locales":["ja"]}]`,
		}, ModelSourceManaged},
		"mixed models, all byok": {map[string]string{
			"modelSource":    "managed",
			"languageModels": `[{"model":{"source":"byok"},"locales":["de"]},{"model":{"source":"byok"},"locales":["ja"]}]`,
		}, ModelSourceBYOK},
		"unreadable mixed models": {map[string]string{"modelSource": "byok", "languageModels": "[]"}, ModelSourceManaged},
		"unknown source":          {map[string]string{"modelSource": "free"}, ModelSourceManaged},
	} {
		t.Run(name, func(t *testing.T) {
			require.Equal(t, tc.want, ModelSourceFromMetadata(tc.metadata))
		})
	}
}

// creditAutumn allows ai_features and refuses ai_tokens, as for a workspace with no AI credit left.
func creditAutumn(t *testing.T) *autumn.Client {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			FeatureID string `json:"feature_id"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		w.Header().Set("Content-Type", "application/json")
		if body.FeatureID == autumn.AITokens {
			_, _ = w.Write([]byte(`{"allowed":false}`))
			return
		}
		_, _ = w.Write([]byte(`{"allowed":true}`))
	}))
	t.Cleanup(server.Close)
	client, err := autumn.NewClient(autumn.Config{SecretKey: "am_sk_test", BaseURL: server.URL})
	require.NoError(t, err)
	return client
}

func TestCheckAIFeaturesCreditFollowsTranslationModel(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	client := creditAutumn(t)

	type setup struct {
		key         bool
		preferences string
		lara        bool
		byLocale    map[string]string
	}
	ownWithManagedJapanese := setup{key: true, preferences: "byok", byLocale: map[string]string{"ja": "managed"}}
	managedWithOwnFrench := setup{key: true, preferences: "managed", byLocale: map[string]string{"fr_CA": "byok"}}
	for name, tc := range map[string]struct {
		setup       setup
		modelSource string
		locales     []string
		wantRefused bool
	}{
		"no key, no preferences":                {setup{}, "", nil, true},
		"key, no preferences":                   {setup{key: true}, "", nil, false},
		"key, translation on managed model":     {setup{key: true, preferences: "managed"}, "", nil, true},
		"key, translation on Lara":              {setup{key: true, preferences: "managed", lara: true}, "", nil, true},
		"key, translation on own key":           {setup{key: true, preferences: "byok"}, "", nil, false},
		"job pins managed over byok preference": {setup{key: true, preferences: "byok"}, ModelSourceManaged, nil, true},
		"job pins byok over managed preference": {setup{key: true, preferences: "managed"}, ModelSourceBYOK, nil, false},
		"one language on a managed model":       {ownWithManagedJapanese, "", []string{"de-DE", "ja-JP"}, true},
		"only languages on own key":             {ownWithManagedJapanese, "", []string{"de-DE"}, false},
		"no languages follow the default":       {ownWithManagedJapanese, "", nil, false},
		"language on own key":                   {managedWithOwnFrench, "", []string{"fr-CA"}, false},
		"region does not cover its language":    {managedWithOwnFrench, "", []string{"fr"}, true},
		"pin wins over the language":            {ownWithManagedJapanese, ModelSourceBYOK, []string{"ja-JP"}, false},
	} {
		t.Run(name, func(t *testing.T) {
			f := seed(t, pool)
			if tc.setup.key {
				_, err := pool.Exec(ctx, `insert into organization_llm_provider_credentials (organization_id, provider, default_model,
                        masked_api_key_suffix, encryption_algorithm, ciphertext, iv, auth_tag, last_validated_at)
                    values ($1, 'openai', 'gpt-5', '1234', 'aes-256-gcm', 'c', 'i', 't', now())`, f.orgID)
				require.NoError(t, err)
			}
			if tc.setup.preferences != "" {
				choice := map[string]string{"source": tc.setup.preferences, "provider": "openai", "id": "gpt-5"}
				translation := choice
				if tc.setup.lara {
					translation = map[string]string{"source": tc.setup.preferences, "provider": "lara", "id": "lara"}
				}
				byLocale := map[string]any{}
				for locale, source := range tc.setup.byLocale {
					byLocale[locale] = map[string]string{"source": source, "provider": "openai", "id": "gpt-5"}
				}
				preferences, err := json.Marshal(map[string]any{
					"translation": translation, "ask": choice, "coding": choice, "proofreading": choice, "translationByLocale": byLocale,
				})
				require.NoError(t, err)
				_, err = pool.Exec(ctx, `insert into organization_model_preferences (organization_id, preferences) values ($1, $2::jsonb)`,
					f.orgID, string(preferences))
				require.NoError(t, err)
			}
			t.Cleanup(func() {
				_, _ = pool.Exec(context.Background(), `delete from organization_llm_provider_credentials where organization_id = $1`, f.orgID)
				_, _ = pool.Exec(context.Background(), `delete from organization_model_preferences where organization_id = $1`, f.orgID)
			})

			err := CheckAIFeatures(ctx, pool, client, f.orgID, "", tc.modelSource, tc.locales)
			if !tc.wantRefused {
				require.NoError(t, err)
				return
			}
			var refused *AIFeaturesError
			require.True(t, errors.As(err, &refused), "got %v", err)
			require.Equal(t, CodeAICreditExhausted, refused.Code)
		})
	}
}

// A follow-up job runs on the queued pipeline, which always uses Hyperlocalise's AI Gateway, so its
// credit is checked even when the workspace has since moved translation to its own key.
func TestCreateFileTranslationJobChecksCreditWithOwnKeyPreference(t *testing.T) {
	pool := integrationPool(t)
	ctx := context.Background()
	f := seed(t, pool)
	_, err := pool.Exec(ctx, `insert into organization_llm_provider_credentials (organization_id, provider, default_model,
            masked_api_key_suffix, encryption_algorithm, ciphertext, iv, auth_tag, last_validated_at)
        values ($1, 'openai', 'gpt-5', '1234', 'aes-256-gcm', 'c', 'i', 't', now())`, f.orgID)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `insert into organization_model_preferences (organization_id, preferences)
        values ($1, '{"translation":{"source":"byok","provider":"openai","id":"gpt-5"}}'::jsonb)`, f.orgID)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `delete from organization_llm_provider_credentials where organization_id = $1`, f.orgID)
		_, _ = pool.Exec(context.Background(), `delete from organization_model_preferences where organization_id = $1`, f.orgID)
	})

	store := &Store{Pool: pool, Autumn: creditAutumn(t)}
	_, err = store.CreateFileTranslationJob(ctx, CreateFileJobInput{
		OrganizationID: f.orgID, ProjectID: f.projectID, CreatedByUserID: f.userID, SourceFileID: f.fileID,
		SourceLocale: "en-US", TargetLocales: []string{"fr-FR"}, FileFormat: "json",
	})
	var refused *CreateJobError
	require.True(t, errors.As(err, &refused), "got %v", err)
	require.Equal(t, CodeAICreditExhausted, refused.Code)
}
