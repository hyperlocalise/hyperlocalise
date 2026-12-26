package promptctx

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestServiceTokenMatchesWebApp(t *testing.T) {
	// createHmac("sha256", "secret").update("go-svc-research").digest("hex") in Node.
	require.Equal(t, "ee90c0ed28000c56e94d955c33739e24944767014edced2c9a0af627d90f4cb1", ServiceToken("secret"))
}

func TestLoadTranslationGuidelinesThroughGoSvc(t *testing.T) {
	var got map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/internal/guidelines/retrieve", r.URL.Path)
		require.Equal(t, http.MethodPost, r.Method)
		require.Equal(t, ServiceToken("pw"), r.Header.Get(ServiceTokenHeader))
		require.NoError(t, json.NewDecoder(r.Body).Decode(&got))
		_ = json.NewEncoder(w).Encode(GuidelineRetrieveResult{
			Documents: []GuidelineDocument{
				{ID: "m1", RevisionID: "r1", Version: 2, Title: " Style ", Mandatory: true, Content: "Be brief."},
				{ID: "p1", RevisionID: "r2", Version: 1, Title: "", Locale: "de-DE", Locales: []string{"de-DE"}},
			},
			Passages:        []GuidelinePassage{{ID: "x", DocumentID: "p1", Text: "Use du."}},
			SearchAvailable: true,
		})
	}))
	defer server.Close()

	client := &GuidelineClient{BaseURL: server.URL + "/", ServiceToken: ServiceToken("pw")}
	loaded := LoadTranslationGuidelines(context.Background(), client, true, GuidelineInput{
		OrganizationID: "org", ProjectID: "proj", TargetLocales: []string{"de-DE"}, SourceText: "Hello",
	})
	require.Equal(t, map[string]any{
		"organizationId": "org", "projectId": "proj", "locales": []any{"de-DE"}, "query": "Hello", "limit": float64(8),
	}, got)
	require.Equal(t, "### Style\nBe brief.\n\n### Untitled guideline (de-DE only)\nUse du.", loaded.Text)
	require.Equal(t, []GuidelineUse{
		{DocumentID: "m1", RevisionID: "r1", Version: 2, Title: " Style ", Mandatory: true},
		{DocumentID: "p1", RevisionID: "r2", Version: 1, Title: "", Locale: "de-DE"},
	}, loaded.Documents)
	require.Equal(t, &GuidelineTrace{
		LocaleCount: 1, Result: GuidelineResultOK, MandatoryIncludedCount: 1, PassageCount: 1, PassageDocumentCount: 1,
		SearchAvailable: true, IncludedTitles: []string{"Style", "Untitled guideline"},
	}, loaded.Trace)
}

func TestLoadTranslationGuidelinesFailures(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":"project_not_found"}`))
	}))
	defer server.Close()
	client := &GuidelineClient{BaseURL: server.URL, ServiceToken: "t"}
	many := []string{"a", "b", "c", "d", "e", "f", "g", "h", "i"}
	loaded := LoadTranslationGuidelines(context.Background(), client, true, GuidelineInput{OrganizationID: "o", TargetLocales: many})
	require.Empty(t, loaded.Text)
	require.Equal(t, GuidelineResultFailed, loaded.Trace.Result)
	require.Equal(t, "project_not_found", *loaded.Trace.ErrorCode)
	require.Zero(t, loaded.Trace.LocaleCount, "over 8 locales asks for locale-independent documents only")

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	loaded = LoadTranslationGuidelines(ctx, client, true, GuidelineInput{OrganizationID: "o"})
	require.Equal(t, GuidelineResultTimeout, loaded.Trace.Result)

	disabled := LoadTranslationGuidelines(context.Background(), client, false, GuidelineInput{OrganizationID: "o"})
	require.Nil(t, disabled.Trace)
	require.Empty(t, disabled.Text)
}

func TestUTF16Helpers(t *testing.T) {
	require.Equal(t, 3, utf16Len("a😀"))
	require.Equal(t, "a", utf16Prefix("a😀", 2))
	require.Equal(t, "a😀", utf16Prefix("a😀b", 3))
	require.Equal(t, "x", jsTrim("\ufeff x \u00a0"))
	require.Equal(t, "\u0085x\u0085", jsTrim("\u0085x\u0085"))
	require.Equal(t, 1, compareUTF16("\uffff", "😀"), "a surrogate sorts below U+FFFF in UTF-16")
}
