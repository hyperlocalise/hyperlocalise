package main

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
)

// dictationWAV is a silent recording, with a chunk of an odd size before the sound as some
// encoders write.
func dictationWAV(sampleRate uint32, channels uint16, soundBytes int) []byte {
	chunk := func(id string, content []byte) []byte {
		out := binary.LittleEndian.AppendUint32([]byte(id), uint32(len(content)))
		out = append(out, content...)
		if len(content)%2 == 1 {
			out = append(out, 0)
		}
		return out
	}
	format := binary.LittleEndian.AppendUint16(nil, 1)
	format = binary.LittleEndian.AppendUint16(format, channels)
	format = binary.LittleEndian.AppendUint32(format, sampleRate)
	format = binary.LittleEndian.AppendUint32(format, sampleRate*uint32(channels)*2)
	format = binary.LittleEndian.AppendUint16(format, channels*2)
	format = binary.LittleEndian.AppendUint16(format, 16)
	body := append([]byte("WAVE"), chunk("fmt ", format)...)
	body = append(body, chunk("LIST", []byte("abc"))...)
	body = append(body, chunk("data", make([]byte, soundBytes))...)
	return append(binary.LittleEndian.AppendUint32([]byte("RIFF"), uint32(len(body))), body...)
}

func TestDictationSeconds(t *testing.T) {
	seconds, ok := dictationSeconds(dictationWAV(16_000, 1, 48_000))
	require.True(t, ok)
	require.InDelta(t, 1.5, seconds, 0.0001)

	cut := dictationWAV(16_000, 1, 48_000)
	for name, wav := range map[string][]byte{
		"nothing":           nil,
		"not a WAV":         []byte("this is not a recording at all"),
		"another rate":      dictationWAV(48_000, 1, 48_000),
		"stereo":            dictationWAV(16_000, 2, 48_000),
		"no sound":          dictationWAV(16_000, 1, 0),
		"less than it says": cut[:len(cut)-10],
	} {
		_, ok := dictationSeconds(wav)
		require.False(t, ok, name)
	}
}

func TestDictationOptions(t *testing.T) {
	for locale, want := range map[string]struct{ model, option string }{
		"fr-FR":      {dictationSpeechModel, `"locales":["fr"]`},
		"pt_BR":      {dictationSpeechModel, `"locales":["pt"]`},
		"no":         {dictationSpeechModel, `"locales":["nb"]`},
		"tl-PH":      {dictationSpeechModel, `"locales":["fil"]`},
		"es-419":     {dictationSpeechModel, `"locales":["es"]`},
		"zh-CN":      {dictationSpeechModel, `"locales":["zh"]`},
		"zh-Hans-HK": {dictationSpeechModel, `"locales":["zh"]`},
		"zh-TW":      {dictationWideModel, `"languages":["zh-tw"]`},
		"zh-Hant":    {dictationWideModel, `"languages":["zh-tw"]`},
		"zh-Hant-HK": {dictationWideModel, `"languages":["zh-hk"]`},
		"sr-Latn":    {dictationWideModel, "Serbian in Latin script (sr-Latn)"},
		"km-KH":      {dictationWideModel, "Khmer, as in Cambodia (km-KH)"},
		"say <hi>":   {dictationWideModel, "a translation in the language spoken."},
	} {
		model, options := dictationOptions(dictationRequest{Locale: locale, Phrases: []string{"Panier"}})
		require.Equal(t, want.model, model, locale)
		raw, err := json.Marshal(options)
		require.NoError(t, err)
		require.Contains(t, string(raw), want.option, locale)
		require.Contains(t, string(raw), "Panier", locale)
	}
}

type stubDictation struct {
	text    string
	err     error
	request dictationRequest
	calls   int
}

func (s *stubDictation) Dictate(_ context.Context, req dictationRequest) (string, string, error) {
	s.request = req
	s.calls++
	return s.text, dictationSpeechModel, s.err
}

func dictationBody(t *testing.T, audio string, phrases ...string) string {
	t.Helper()
	raw, err := json.Marshal(map[string]any{
		"sourcePath": "locales/en.json", "targetLocale": "fr-FR", "audio": audio, "phrases": phrases,
	})
	require.NoError(t, err)
	return string(raw)
}

func TestDictateTranslation(t *testing.T) {
	translator := editorCatActor{OrganizationID: "org", UserID: "user", Role: "translator"}
	native := editorCatProject{ID: "p", Source: "native"}
	twoSeconds := base64.StdEncoding.EncodeToString(dictationWAV(16_000, 1, 64_000))

	newAPI := func(speech dictationModel, meter *stubIrisMeter) *editorCatAPI {
		return &editorCatAPI{ai: &irisGenerationAPI{
			dictation: speech,
			meter:     meter,
			gatewayCosts: &stubIrisGatewayCosts{prices: map[string]irisGatewayPricing{
				dictationSpeechModel: {TranscriptionSecond: 0.00005},
			}},
		}}
	}
	dictate := func(api *editorCatAPI, actor editorCatActor, project editorCatProject, body string) (any, error) {
		value, _, err := api.dictateTranslation(catReq(http.MethodPost, "/", body), actor, project)
		return value, err
	}

	t.Run("returns what was said and bills its length", func(t *testing.T) {
		speech := &stubDictation{text: "Ajouter au panier"}
		meter := &stubIrisMeter{features: true, tokens: true, charged: 1}
		value, err := dictate(newAPI(speech, meter), translator, native,
			dictationBody(t, twoSeconds, " Panier ", "", "<b>gras</b>", strings.Repeat("a", 101)))
		require.NoError(t, err)
		require.Equal(t, map[string]any{"text": "Ajouter au panier"}, value)
		require.Equal(t, "fr-FR", speech.request.Locale)
		require.Equal(t, []string{"Panier"}, speech.request.Phrases, "a phrase that a model refuses is left out")

		require.Len(t, meter.tokenTracks, 1)
		track := meter.tokenTracks[0]
		require.Equal(t, "org", track.CustomerID)
		require.Equal(t, autumn.AITokens, track.FeatureID)
		require.Equal(t, 100, track.OutputTokens, "two seconds, in millionths of a dollar")
		require.Equal(t, "content_editor_dictation", track.Properties["feature"])
		require.Equal(t, "p", track.Properties["project_id"])
	})

	t.Run("refuses before a model hears anything", func(t *testing.T) {
		allowed := func() *stubIrisMeter { return &stubIrisMeter{features: true, tokens: true} }
		tooLong := base64.StdEncoding.EncodeToString(dictationWAV(16_000, 1, 32_000*121))
		tooManyPhrases := make([]string, 101)
		for name, tc := range map[string]struct {
			actor   editorCatActor
			project editorCatProject
			meter   *stubIrisMeter
			body    string
			code    string
		}{
			"a connected TMS's project": {translator, editorCatProject{ID: "p", Source: "crowdin"}, allowed(), dictationBody(t, twoSeconds), "provider_cat_deferred"},
			"someone who can't edit":    {editorCatActor{OrganizationID: "org", Role: "member"}, native, allowed(), dictationBody(t, twoSeconds), "forbidden"},
			"no language":               {translator, native, allowed(), `{"sourcePath":"a.json","audio":"` + twoSeconds + `"}`, "invalid_project_payload"},
			"too many phrases":          {translator, native, allowed(), dictationBody(t, twoSeconds, tooManyPhrases...), "invalid_project_payload"},
			"not base64":                {translator, native, allowed(), dictationBody(t, "%%%"), "invalid_recording"},
			"not a recording":           {translator, native, allowed(), dictationBody(t, "aGVsbG8="), "invalid_recording"},
			"too long":                  {translator, native, allowed(), dictationBody(t, tooLong), "recording_too_long"},
			"no AI in the plan":         {translator, native, &stubIrisMeter{tokens: true}, dictationBody(t, twoSeconds), "ai_features_required"},
			"no AI credit":              {translator, native, &stubIrisMeter{features: true}, dictationBody(t, twoSeconds), "ai_credit_exhausted"},
		} {
			speech := &stubDictation{text: "Bonjour"}
			_, err := dictate(newAPI(speech, tc.meter), tc.actor, tc.project, tc.body)
			require.EqualError(t, err, tc.code, name)
			require.Zero(t, speech.calls, name)
		}
	})

	t.Run("AI switched off for the project", func(t *testing.T) {
		speech := &stubDictation{text: "Bonjour"}
		api := newAPI(speech, &stubIrisMeter{features: true, tokens: true})
		api.ai.pool = &scriptPool{steps: []dbStep{{op: opQueryRow, scan: []any{"project"}}}}
		_, err := dictate(api, translator, native, dictationBody(t, twoSeconds))
		require.EqualError(t, err, "ai_disabled")
		require.Zero(t, speech.calls)
	})

	t.Run("without a key", func(t *testing.T) {
		_, err := dictate(&editorCatAPI{ai: &irisGenerationAPI{}}, translator, native, dictationBody(t, twoSeconds))
		require.EqualError(t, err, "provider_unavailable")
	})

	t.Run("a failed model is not billed", func(t *testing.T) {
		meter := &stubIrisMeter{features: true, tokens: true}
		_, err := dictate(newAPI(&stubDictation{err: errors.New("busy")}, meter), translator, native, dictationBody(t, twoSeconds))
		require.EqualError(t, err, "dictation_failed")
		require.Empty(t, meter.tokenTracks)
	})
}

func TestGatewayDictate(t *testing.T) {
	recording := dictationWAV(16_000, 1, 32_000)
	answer, status := `{"text":" Ajouter au panier. ","segments":[]}`, http.StatusOK
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v4/ai/transcription-model", r.URL.Path)
		assert.Equal(t, dictationSpeechModel, r.Header.Get("Ai-Model-Id"))
		assert.Equal(t, "Bearer key", r.Header.Get("Authorization"))
		var payload struct {
			Audio     []byte `json:"audio"`
			MediaType string `json:"mediaType"`
		}
		assert.NoError(t, json.NewDecoder(r.Body).Decode(&payload))
		assert.Equal(t, recording, payload.Audio)
		assert.Equal(t, "audio/wav", payload.MediaType)
		w.WriteHeader(status)
		_, _ = io.WriteString(w, answer)
	}))
	t.Cleanup(server.Close)
	provider := &irisGatewayProvider{baseURL: server.URL + "/v1", apiKey: "key", httpClient: server.Client()}
	request := dictationRequest{WAV: recording, Locale: "fr-FR"}

	text, model, err := provider.Dictate(t.Context(), request)
	require.NoError(t, err)
	require.Equal(t, "Ajouter au panier.", text)
	require.Equal(t, dictationSpeechModel, model)

	answer = `{}`
	_, _, err = provider.Dictate(t.Context(), request)
	require.Error(t, err, "an answer without text is no silence")

	answer, status = `{"error":"busy"}`, http.StatusServiceUnavailable
	_, _, err = provider.Dictate(t.Context(), request)
	require.Error(t, err)
}
