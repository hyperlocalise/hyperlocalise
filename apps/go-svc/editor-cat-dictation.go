package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"log/slog"
	"math"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/autumn"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
	"golang.org/x/text/language"
	"golang.org/x/text/language/display"
)

// Dictation: a translator speaks a translation in the editor, and gets it back as text to edit
// and save like any other. The recording goes to the speech model and is neither stored nor logged,
// and nothing is written to the string here.

const (
	editorCatDictationSource = "content_editor_dictation"

	// Two minutes of the recording below are about 5.2 MB in base64.
	editorCatDictationBodyLimit = 6 << 20
	editorCatDictationTimeout   = 60 * time.Second
	editorCatDictationMaxLength = 2 * time.Minute

	// The one kind of recording taken: 16-bit mono WAV at 16 kHz, which every browser can make
	// and every model reads. Its size gives its length, which is what the call is billed by.
	editorCatDictationSampleRate     = 16_000
	editorCatDictationBytesPerSecond = editorCatDictationSampleRate * 2

	editorCatDictationMaxPhrases      = 100
	editorCatDictationMaxPhraseLength = 100

	// dictationSpeechModel doesn't keep the recording. It hears only dictationSpeechLanguages.
	dictationSpeechModel = "microsoft/mai-transcribe-2.5"
	// dictationWideModel hears the other languages, and writes Traditional Chinese.
	dictationWideModel = "openai/gpt-transcribe"
)

// dictationSpeechLanguages are the languages of dictationSpeechModel, by the codes it takes.
var dictationSpeechLanguages = map[string]bool{
	"af": true, "ar": true, "as": true, "az": true, "bg": true, "bn": true, "bs": true, "ca": true,
	"cs": true, "cy": true, "da": true, "de": true, "el": true, "en": true, "es": true, "et": true,
	"fa": true, "fi": true, "fil": true, "fr": true, "gl": true, "gu": true, "he": true, "hi": true,
	"hr": true, "hu": true, "hy": true, "id": true, "is": true, "it": true, "ja": true, "jv": true,
	"kk": true, "kn": true, "ko": true, "lt": true, "lv": true, "mk": true, "ml": true, "mr": true,
	"ms": true, "my": true, "nb": true, "ne": true, "nl": true, "or": true, "pa": true, "pl": true,
	"pt": true, "ro": true, "ru": true, "sk": true, "sl": true, "sr": true, "sv": true, "sw": true,
	"ta": true, "te": true, "th": true, "tr": true, "uk": true, "ur": true, "vi": true, "yue": true,
	"zh": true,
}

// dictationLanguageAliases are other codes for a language of dictationSpeechLanguages.
var dictationLanguageAliases = map[string]string{"no": "nb", "tl": "fil", "iw": "he", "in": "id", "jw": "jv"}

type dictationRequest struct {
	// WAV is a recording checked by dictationSeconds.
	WAV     []byte
	Locale  string
	Phrases []string
}

type dictationModel interface {
	// Dictate returns what was said, and the Gateway model that heard it.
	Dictate(ctx context.Context, req dictationRequest) (text, model string, err error)
}

// dictationOptions picks the model for a language, and says what to listen for.
func dictationOptions(req dictationRequest) (model string, providerOptions map[string]any) {
	parts := strings.Split(strings.ToLower(strings.ReplaceAll(strings.TrimSpace(req.Locale), "_", "-")), "-")
	base := parts[0]
	if alias := dictationLanguageAliases[base]; alias != "" {
		base = alias
	}
	script := ""
	traditional, hongKong := false, false
	for _, part := range parts[1:] {
		if len(part) == 4 && part[0] > '9' {
			script = part
		}
		traditional = traditional || part == "hant" || part == "tw" || part == "hk" || part == "mo"
		hongKong = hongKong || part == "hk" || part == "mo"
	}

	if base == "zh" && traditional && script != "hans" {
		code := "zh-tw"
		if hongKong {
			code = "zh-hk"
		}
		return dictationWideModel, map[string]any{"openai": map[string]any{
			"languages": []string{code},
			"keywords":  req.Phrases,
		}}
	}
	// The speech model can't be told which script to write in, so a language with a script of its
	// own, such as sr-Latn, goes to the model that can.
	if dictationSpeechLanguages[base] && (script == "" || base == "zh") {
		return dictationSpeechModel, map[string]any{"azure": map[string]any{
			"locales":         []string{base},
			"phraseList":      map[string]any{"phrases": req.Phrases},
			"transcribeStyle": "clean",
		}}
	}
	return dictationWideModel, map[string]any{"openai": map[string]any{
		"prompt":   "A translator dictates a translation in " + dictationLanguageName(req.Locale) + ". Write it in that language.",
		"keywords": req.Phrases,
	}}
}

// dictationLanguageName is a language's English name with its code, or only the code. The code
// comes from the request, so anything that is no language code is not repeated to the model.
func dictationLanguageName(locale string) string {
	tag, err := language.Parse(strings.TrimSpace(locale))
	if err != nil {
		return "the language spoken"
	}
	base, script, region := tag.Raw()
	name := display.English.Languages().Name(base)
	if name == "" {
		return tag.String()
	}
	if script != (language.Script{}) {
		name += " in " + display.English.Scripts().Name(script) + " script"
	}
	if region != (language.Region{}) {
		name += ", as in " + display.English.Regions().Name(region)
	}
	return name + " (" + tag.String() + ")"
}

func (p *irisGatewayProvider) Dictate(ctx context.Context, req dictationRequest) (string, string, error) {
	model, providerOptions := dictationOptions(req)
	body, err := p.transcriptionModel(ctx, model, map[string]any{
		"audio":           base64.StdEncoding.EncodeToString(req.WAV),
		"mediaType":       "audio/wav",
		"providerOptions": providerOptions,
	})
	if err != nil {
		return "", model, err
	}
	var parsed struct {
		Text *string `json:"text"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", model, err
	}
	if parsed.Text == nil {
		return "", model, errors.New("speech model returned no text")
	}
	return strings.TrimSpace(*parsed.Text), model, nil
}

// dictationSeconds is the length of a recording, or false when it is not the one kind taken.
func dictationSeconds(wav []byte) (float64, bool) {
	if len(wav) < 12 || !bytes.Equal(wav[:4], []byte("RIFF")) || !bytes.Equal(wav[8:12], []byte("WAVE")) {
		return 0, false
	}
	formatKnown := false
	for rest := wav[12:]; len(rest) >= 8; {
		id, size := string(rest[:4]), int64(binary.LittleEndian.Uint32(rest[4:8]))
		rest = rest[8:]
		if size > int64(len(rest)) {
			return 0, false
		}
		chunk := rest[:size]
		switch id {
		case "fmt ":
			if len(chunk) < 16 ||
				binary.LittleEndian.Uint16(chunk[0:2]) != 1 || // PCM
				binary.LittleEndian.Uint16(chunk[2:4]) != 1 || // Mono
				binary.LittleEndian.Uint32(chunk[4:8]) != editorCatDictationSampleRate ||
				binary.LittleEndian.Uint16(chunk[14:16]) != 16 {
				return 0, false
			}
			formatKnown = true
		case "data":
			return float64(size) / editorCatDictationBytesPerSecond, formatKnown && size > 0
		}
		// A chunk of an odd size has a byte of padding.
		rest = rest[min(size+size%2, int64(len(rest))):]
	}
	return 0, false
}

// dictationPhrases drops what a model refuses the whole recording for.
func dictationPhrases(phrases []string) []string {
	kept := make([]string, 0, len(phrases))
	for _, phrase := range phrases {
		phrase = strings.TrimSpace(phrase)
		if phrase == "" || utf8.RuneCountInString(phrase) > editorCatDictationMaxPhraseLength || strings.ContainsAny(phrase, "<>\r\n") {
			continue
		}
		kept = append(kept, phrase)
	}
	return kept
}

type editorCatDictationBody struct {
	SourcePath   string `json:"sourcePath"`
	TargetLocale string `json:"targetLocale"`
	// Audio is the recording in base64.
	Audio string `json:"audio"`
	// Phrases are words to expect, such as the string's glossary terms.
	Phrases []string `json:"phrases"`
}

func (api *editorCatAPI) dictateTranslation(r *http.Request, actor editorCatActor, project editorCatProject) (any, int, error) {
	if err := requireNativeEditorCat(project); err != nil {
		return nil, 0, err
	}
	var body editorCatDictationBody
	if err := readEditorCatJSON(r, &body); err != nil {
		return nil, 0, err
	}
	sourcePath := trimEditorCat(body.SourcePath)
	targetLocale := trimEditorCat(body.TargetLocale)
	if sourcePath == "" || len(sourcePath) > 2048 ||
		targetLocale == "" || len(targetLocale) > 32 ||
		len(body.Phrases) > editorCatDictationMaxPhrases {
		return nil, 0, editorCatFailure(400, "invalid_project_payload", "Invalid CAT payload")
	}
	if !actor.CanEdit() {
		return nil, 0, editorCatFailure(403, "forbidden", "Insufficient permissions")
	}
	wav, err := base64.StdEncoding.DecodeString(body.Audio)
	if err != nil {
		return nil, 0, editorCatFailure(400, "invalid_recording", "The recording must be 16-bit mono WAV at 16 kHz, in base64")
	}
	seconds, ok := dictationSeconds(wav)
	if !ok {
		return nil, 0, editorCatFailure(400, "invalid_recording", "The recording must be 16-bit mono WAV at 16 kHz, in base64")
	}
	if seconds > editorCatDictationMaxLength.Seconds() {
		return nil, 0, editorCatFailure(400, "recording_too_long", "A recording can be up to 2 minutes long")
	}
	if api.ai == nil || api.ai.dictation == nil {
		return nil, 0, editorCatFailure(503, "provider_unavailable", "Dictation is not configured (set AI_GATEWAY_API_KEY)")
	}
	if status, code, message, ok := api.ai.ensureAIAllowed(r.Context(), actor.OrganizationID, project.ID); !ok {
		return nil, 0, editorCatFailure(status, code, message)
	}

	text, model, err := api.ai.dictation.Dictate(r.Context(), dictationRequest{
		WAV: wav, Locale: targetLocale, Phrases: dictationPhrases(body.Phrases),
	})
	if err != nil {
		if r.Context().Err() != nil {
			return nil, 0, r.Context().Err()
		}
		// Not the error itself: a model's answer can repeat what was said.
		status := 0
		var upstream *irisGatewayError
		if errors.As(err, &upstream) {
			status = upstream.Status
		}
		slog.WarnContext(r.Context(), "editor_cat_dictation_failed", "model", model, "upstream_status", status,
			"organization_id", actor.OrganizationID, "project_id", project.ID, "target_locale", targetLocale)
		return nil, 0, editorCatFailure(502, "dictation_failed", "The speech service didn't answer. Try again in a few minutes.")
	}
	api.ai.chargeDictation(r.Context(), actor, project.ID, model, seconds)
	return map[string]any{"text": text}, 200, nil
}

// chargeDictation bills a recording by its length: through the usage meter with the new billing,
// and otherwise at the price Gateway publishes for the model.
func (api *irisGenerationAPI) chargeDictation(ctx context.Context, actor editorCatActor, projectID, model string, seconds float64) {
	if api.meter == nil {
		return
	}
	scope := irisOrgScope{OrganizationID: actor.OrganizationID, UserID: actor.UserID, Role: actor.Role}
	if api.metered(ctx, actor.OrganizationID) {
		charger := usageCharger{meter: api.meter, pool: api.pool, metered: true}
		if charger.charge(ctx, scope, irisCharge{
			OperationKey: irisOperationKey("editor-cat-dictation"),
			Source:       editorCatDictationSource,
			Track:        autumn.TrackTokensRequest{ModelID: model, OutputTokens: int(math.Ceil(seconds))},
			Units:        true,
			Dimensions:   map[string]any{"project_id": projectID, "seconds": seconds},
			Records: meterForProject(projectID, "", "", []*billingv1.RecordRequest{{
				LineItemId: meterTranscription,
				Unit:       "minute",
				Quantity:   meterDecimal(seconds / 60),
				ModelId:    model,
			}}),
			MeterOnly: true,
		}) {
			return
		}
	}
	var pricing irisGatewayPricing
	priced := false
	if api.gatewayCosts != nil {
		pricing, priced = api.gatewayCosts.ModelPricing(ctx, model)
	}
	cost := float64(pricing.TranscriptionSecond) * seconds
	if !priced || cost <= 0 {
		slog.WarnContext(ctx, "editor_cat_dictation_unpriced", "model", model, "organization_id", actor.OrganizationID)
		return
	}
	api.charge(ctx, scope, irisCharge{
		OperationKey: irisOperationKey("editor-cat-dictation"),
		Source:       editorCatDictationSource,
		Track: autumn.TrackTokensRequest{
			ModelID:      api.creditModels().USDModelID,
			OutputTokens: irisMicroDollars(cost),
			Properties: map[string]any{
				"feature": editorCatDictationSource, "user_id": actor.UserID, "project_id": projectID,
				"cost_source": irisCostSourcePriceTable,
			},
		},
		CostUSD:     cost,
		CostSource:  irisCostSourcePriceTable,
		LedgerModel: model,
		Dimensions:  map[string]any{"project_id": projectID, "seconds": seconds},
	})
}
