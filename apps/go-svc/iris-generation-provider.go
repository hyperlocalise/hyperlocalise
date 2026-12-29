package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
	"github.com/hyperlocalise/hyperlocalise/internal/elevenlabs"
	"github.com/hyperlocalise/hyperlocalise/internal/fal"
)

const (
	defaultIrisGatewayBaseURL    = "https://ai-gateway.vercel.sh/v1"
	defaultIrisGatewayV4BaseURL  = "https://ai-gateway.vercel.sh/v4/ai"
	defaultIrisOpenAIBaseURL     = "https://api.openai.com/v1"
	defaultIrisOpenAIImageModel  = "openai/gpt-image-2.6-flare"
	irisGatewayProtocolVersion   = "0.0.1"
	irisTranscriptionSpecVersion = "4"
	irisVideoSpecVersion         = "4"
	irisGatewayVideoPollTimeout  = 8 * time.Minute
	irisProviderTimeout          = 9 * time.Minute
)

type irisProviderRequest struct {
	Model       irisModelInfo
	Prompt      string
	Voice       string
	Duration    float64
	AspectRatio string
	Resolution  string
	Count       int
	Language    string
	Inputs      []irisProviderInput
	// Fields is the request as the client sent it, for the fields only one
	// model reads (a dub's target language, an image's translations).
	Fields irisGenerateRequest
	// Pronunciations say the glossary's terms in the script the way the
	// glossary spells them out; Keyterms are its terms for a transcript.
	Pronunciations []irisPronunciation
	Keyterms       []string
	// Voices maps brand voices named in Fields (a dialogue's lines) to their
	// provider voice ids; Voice is already resolved.
	Voices map[string]string
	// Resume is the vendor job an earlier, interrupted run of this job started. A provider that
	// can waits for it instead of starting another.
	Resume *irisProviderJob
	// Started is told the vendor job as soon as there is one. It may be nil.
	Started func(irisProviderJob)
}

// runIrisProviderJob waits for the vendor job req resumes when it is one of this provider and
// endpoint, and starts one otherwise, or when the vendor no longer has it. run gets nil to start
// a job.
func runIrisProviderJob[T any](req irisProviderRequest, provider irisModelProvider, endpoint string, run func(resume *irisProviderJob) (T, error)) (T, error) {
	if resume := req.Resume; resume != nil && resume.Provider == provider && resume.Endpoint == endpoint && resume.ID != "" {
		result, err := run(resume)
		if !irisProviderJobGone(err) {
			return result, err
		}
	}
	return run(nil)
}

func irisProviderJobGone(err error) bool {
	if falErr, ok := fal.AsError(err); ok {
		return falErr.StatusCode == http.StatusNotFound
	}
	if elevenLabsErr, ok := elevenlabs.AsError(err); ok {
		return elevenLabsErr.StatusCode == http.StatusNotFound
	}
	return false
}

func (req irisProviderRequest) started(job irisProviderJob) {
	if req.Started != nil {
		req.Started(job)
	}
}

type irisProviderInput struct {
	Role        string
	Bytes       []byte
	ContentType string
}

type irisProviderOutput struct {
	Bytes       []byte
	Filename    string
	ContentType string
	// DurationSeconds is the output's length as the provider reported it,
	// for billing. Zero when the provider reports none.
	DurationSeconds float64
	// Usage is what the gateway language-model calls behind this output used,
	// so the job is billed on real tokens rather than a unit count.
	Usage []irisTokenUsage
	// GenerationIDs are the AI Gateway generations behind this output, whose
	// cost Gateway reports, so the job is billed what Gateway charged.
	GenerationIDs []string
	// ServedModel is the Gateway model that made an image job's outputs, and
	// FellBack whether it was the fallback rather than the model asked for.
	ServedModel string
	FellBack    bool
	// MeterModel is the model that ran, as the usage meter names it, when it is not an AI
	// Gateway model: "fal:<endpoint>" or "elevenlabs:<model>".
	MeterModel string
	// Characters is how many characters were spoken, when the request does not say.
	Characters int
}

// irisTokenUsage is one gateway model's token count for a job.
type irisTokenUsage struct {
	Model        string `json:"model"`
	InputTokens  int    `json:"inputTokens"`
	OutputTokens int    `json:"outputTokens"`
	// Details are for the usage meter. Clients never see them.
	Details irisTokenDetails `json:"-"`
}

// irisResponseUsage reads the token usage off a gateway response: chat
// completions report prompt and completion tokens, the images API input and
// output tokens. Nothing when the response has none.
func irisResponseUsage(body []byte, model string) []irisTokenUsage {
	var parsed struct {
		ID    string `json:"id"`
		Usage struct {
			PromptTokens     int `json:"prompt_tokens"`
			CompletionTokens int `json:"completion_tokens"`
			InputTokens      int `json:"input_tokens"`
			OutputTokens     int `json:"output_tokens"`
			irisUsageDetails
		} `json:"usage"`
	}
	if json.Unmarshal(body, &parsed) != nil {
		return nil
	}
	usage := irisTokenUsage{
		Model:        strings.TrimSpace(model),
		InputTokens:  max(parsed.Usage.PromptTokens, parsed.Usage.InputTokens),
		OutputTokens: max(parsed.Usage.CompletionTokens, parsed.Usage.OutputTokens),
		Details:      parsed.Usage.tokenDetails(parsed.ID),
	}
	if usage.Model == "" || usage.InputTokens+usage.OutputTokens == 0 {
		return nil
	}
	return []irisTokenUsage{usage}
}

// withIrisUsage puts a call's token usage on the first output.
func withIrisUsage(outputs []irisProviderOutput, err error, usage []irisTokenUsage) ([]irisProviderOutput, error) {
	if err != nil || len(outputs) == 0 || len(usage) == 0 {
		return outputs, err
	}
	outputs[0].Usage = append(outputs[0].Usage, usage...)
	return outputs, nil
}

type irisGenerationProvider interface {
	Generate(context.Context, irisProviderRequest) ([]irisProviderOutput, error)
}

type irisGatewayProvider struct {
	// prices caches Gateway's published model prices for billing.
	pricesMu   sync.Mutex
	prices     map[string]irisGatewayPricing
	pricesAt   time.Time
	baseURL    string
	apiKey     string
	httpClient *http.Client
	// decide overrides the decision client (tests); nil uses the shared one.
	decide *aisdk.Client
}

func newIrisGatewayProvider() *irisGatewayProvider {
	apiKey := strings.TrimSpace(os.Getenv("AI_GATEWAY_API_KEY"))
	if apiKey == "" {
		return nil
	}
	baseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("AI_GATEWAY_BASE_URL")), "/")
	if baseURL == "" {
		baseURL = defaultIrisGatewayBaseURL
	}
	return &irisGatewayProvider{
		baseURL:    baseURL,
		apiKey:     apiKey,
		httpClient: &http.Client{Timeout: irisProviderTimeout},
	}
}

// newIrisOpenAIProvider talks to OpenAI directly when the managed gateway key
// is unset. Used for Iris translate (and other chat completions) locally.
func newIrisOpenAIProvider() *irisGatewayProvider {
	apiKey := strings.TrimSpace(os.Getenv("OPENAI_API_KEY"))
	if apiKey == "" {
		return nil
	}
	return &irisGatewayProvider{
		baseURL:    defaultIrisOpenAIBaseURL,
		apiKey:     apiKey,
		httpClient: &http.Client{Timeout: irisProviderTimeout},
	}
}

// Generate runs the job and puts the ids of the Gateway generations it made
// on its first output, for billing.
func (p *irisGatewayProvider) Generate(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	collector := &irisGenerationCollector{}
	outputs, err := p.generate(context.WithValue(ctx, irisGenerationCollectorKey{}, collector), req)
	if err == nil && len(outputs) > 0 {
		outputs[0].GenerationIDs = append(outputs[0].GenerationIDs, collector.list()...)
	}
	return outputs, err
}

func (p *irisGatewayProvider) generate(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	switch req.Model.Kind {
	case irisKindVoice, irisKindAudio:
		return p.speech(ctx, req)
	case irisKindVideo:
		return p.video(ctx, req)
	case irisKindTool:
		return p.tool(ctx, req)
	default:
		return p.image(ctx, req)
	}
}

// modelID maps a Gateway model id for this client's base URL. Direct OpenAI
// rejects the `openai/` provider prefix that AI Gateway expects.
func (p *irisGatewayProvider) modelID(gatewayID string) string {
	id := strings.TrimSpace(gatewayID)
	if p != nil && isIrisOpenAIBaseURL(p.baseURL) {
		if native, ok := strings.CutPrefix(id, "openai/"); ok && native != "" {
			return native
		}
	}
	return id
}

// image runs an image model, and its fallback when it has one.
func (p *irisGatewayProvider) image(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	return p.withImageFallback(ctx, req, req.Model.GatewayID, req.Model.FallbackGatewayID, func(attempt irisProviderRequest) ([]irisProviderOutput, error) {
		return p.imageOnce(ctx, attempt)
	})
}

func (p *irisGatewayProvider) imageOnce(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	count := clampIrisImageCount(req.Count)
	refs := inputsByRole(req.Inputs, "image", "start", "end")
	// Gemini Nano Banana is a language model on AI Gateway. /images/generations
	// rejects it with ModelTypeMismatchError; images come from chat completions.
	if irisGatewayImageUsesChat(req.Model.GatewayID) {
		return p.imageChat(ctx, req, refs, count)
	}
	if len(refs) > 0 {
		return p.imageEdit(ctx, req, refs, count)
	}
	payload := map[string]any{
		"model":  p.modelID(req.Model.GatewayID),
		"prompt": req.Prompt,
		"n":      count,
		"size":   imageSize(req.Resolution, req.AspectRatio),
	}
	body, err := p.json(ctx, http.MethodPost, "/images/generations", payload)
	if err != nil {
		return nil, err
	}
	outputs, err := decodeImageOutputs(ctx, body, "image", "png")
	return withIrisUsage(outputs, err, irisResponseUsage(body, req.Model.GatewayID))
}

func (p *irisGatewayProvider) imageEdit(ctx context.Context, req irisProviderRequest, images []irisProviderInput, count int) ([]irisProviderOutput, error) {
	if irisGatewayImageUsesChat(req.Model.GatewayID) {
		return p.imageChat(ctx, req, images, count)
	}
	if len(images) == 0 {
		return nil, fmt.Errorf("image input is required")
	}
	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	_ = writer.WriteField("model", p.modelID(req.Model.GatewayID))
	_ = writer.WriteField("prompt", req.Prompt)
	_ = writer.WriteField("n", fmt.Sprintf("%d", count))
	for i, image := range images {
		if err := writeIrisImageFormFile(writer, "image", image, i, len(images)); err != nil {
			return nil, err
		}
	}
	// Transparent pixels in the mask are the ones the model may change.
	if mask, ok := firstInput(req.Inputs, "mask"); ok {
		if err := writeIrisImageFormFile(writer, "mask", mask, 0, 1); err != nil {
			return nil, err
		}
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.baseURL+"/images/edits", &buf)
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", "Bearer "+p.apiKey)
	httpReq.Header.Set("Content-Type", writer.FormDataContentType())
	body, err := p.do(httpReq)
	if err != nil {
		return nil, err
	}
	outputs, err := decodeImageOutputs(ctx, body, "image", "png")
	return withIrisUsage(outputs, err, irisResponseUsage(body, req.Model.GatewayID))
}

// imageChat generates or edits images through /chat/completions. AI Gateway
// types Gemini Nano Banana as language, so /images/generations returns 400.
func (p *irisGatewayProvider) imageChat(ctx context.Context, req irisProviderRequest, images []irisProviderInput, count int) ([]irisProviderOutput, error) {
	prompt := irisImageChatPrompt(req)
	var content any = prompt
	if refs := irisImageChatInputs(req.Inputs, images); len(refs) > 0 {
		parts := []map[string]any{{"type": "text", "text": prompt}}
		// Each image follows its name, so "Image 2" in the prompt is
		// unambiguous however many people the references show.
		number := 0
		for _, image := range refs {
			marker := "Mask (its transparent pixels are the area to change):"
			if image.Role != "mask" {
				number++
				marker = fmt.Sprintf("Image %d:", number)
			}
			parts = append(parts,
				map[string]any{"type": "text", "text": marker},
				map[string]any{
					"type": "image_url",
					"image_url": map[string]string{
						"url": "data:" + defaultType(image.ContentType, "image/png") + ";base64," + base64.StdEncoding.EncodeToString(image.Bytes),
					},
				})
		}
		content = parts
	}
	payload := map[string]any{
		"model":      p.modelID(req.Model.GatewayID),
		"messages":   []map[string]any{{"role": "user", "content": content}},
		"modalities": []string{"text", "image"},
		"stream":     false,
	}
	// Only Nano Banana 3 is sent the config; the older Nano Banana models
	// keep taking aspect and size from the prompt, as they always have.
	if config := irisGeminiImageConfig(req); len(config) > 0 && irisGatewayTakesImageConfig(req.Model.GatewayID) {
		payload["providerOptions"] = map[string]any{"google": map[string]any{"imageConfig": config}}
	}
	if count > 1 {
		payload["n"] = count
	}
	body, err := p.json(ctx, http.MethodPost, "/chat/completions", payload)
	if err != nil {
		return nil, err
	}
	outputs, err := decodeChatImageOutputs(ctx, body)
	return withIrisUsage(outputs, err, irisResponseUsage(body, req.Model.GatewayID))
}

func (p *irisGatewayProvider) speech(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	payload := map[string]any{
		"model": p.modelID(req.Model.GatewayID),
		"input": req.Prompt,
		"voice": req.Voice,
	}
	if req.Duration > 0 {
		payload["duration"] = req.Duration
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.baseURL+"/audio/speech", bytes.NewReader(mustJSON(payload)))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", "Bearer "+p.apiKey)
	httpReq.Header.Set("Content-Type", "application/json")
	resp, err := p.httpClient.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("gateway speech failed: %s", truncate(string(body), 400))
	}
	if len(body) == 0 {
		return nil, fmt.Errorf("gateway speech returned no audio")
	}
	collectIrisGenerationIDs(ctx, resp.Header, nil)
	contentType := resp.Header.Get("Content-Type")
	if contentType == "" || strings.Contains(contentType, "json") {
		contentType = "audio/mpeg"
	}
	ext := "mp3"
	if strings.Contains(contentType, "wav") {
		ext = "wav"
	}
	return []irisProviderOutput{{Bytes: body, Filename: "speech." + ext, ContentType: contentType}}, nil
}

func (p *irisGatewayProvider) tool(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	switch req.Model.ID {
	case "universal-3.5-pro", "fish-audio-transcribe-1":
		return p.transcribe(ctx, req)
	case "listen":
		return p.listenChat(ctx, req)
	case "bytedance-upscaler":
		req.Prompt = irisFirstNonEmpty(req.Prompt, "Upscale this video. Preserve subject, motion, and audio.")
		return p.video(ctx, req)
	case "image-localise":
		image, ok := firstInput(req.Inputs, "image")
		if !ok {
			return nil, fmt.Errorf("image input is required")
		}
		req.Prompt = irisImageLocalisePrompt(req.Fields.stringField("targetLocale"), req.Fields.translations(), req.Fields.regions(), req.Prompt)
		// Nano Banana 3 first, then GPT Image; direct OpenAI runs GPT Image alone.
		return p.imageEditWithFallback(ctx, req, []irisProviderInput{image})
	case "image-edit":
		// The edited image first, then any references (`images`) it is to take from.
		images := inputsByRole(req.Inputs, "image")
		if len(images) == 0 {
			return nil, fmt.Errorf("image input is required")
		}
		return p.imageEditWithFallback(ctx, req, images)
	case "image-text":
		return p.imageText(ctx, req)
	case "decide":
		return p.decideTool(ctx, req)
	case "elevenlabs-dubbing":
		return nil, fmt.Errorf("dubbing needs ELEVENLABS_API_KEY")
	case "elevenlabs-voice-isolator", "elevenlabs-voice-changer", "elevenlabs-stem-separation", "elevenlabs-dialogue", "elevenlabs-voice-design", "elevenlabs-forced-alignment", "elevenlabs-scribe", "elevenlabs-lipsync":
		return nil, fmt.Errorf("%s needs ELEVENLABS_API_KEY", req.Model.ID)
	case "sync-lipsync-2":
		return nil, fmt.Errorf("lip-sync needs FAL_KEY")
	default:
		image, ok := firstInput(req.Inputs, "image")
		if !ok {
			return nil, fmt.Errorf("image input is required")
		}
		if req.Model.ID == "bria-rmbg-2.0" {
			req.Prompt = irisFirstNonEmpty(req.Prompt, "Remove the background. Return a transparent PNG.")
		} else {
			req.Prompt = irisFirstNonEmpty(req.Prompt, "Upscale this image. Preserve detail.")
		}
		return p.imageEdit(ctx, req, []irisProviderInput{image}, 1)
	}
}

// imageEditWithFallback runs image-edit and image-localise: IRIS_IMAGE_EDIT_MODEL
// (Nano Banana 3) first, then IRIS_OPENAI_IMAGE_MODEL (GPT Image).
func (p *irisGatewayProvider) imageEditWithFallback(ctx context.Context, req irisProviderRequest, images []irisProviderInput) ([]irisProviderOutput, error) {
	primary := irisEnvOr("IRIS_IMAGE_EDIT_MODEL", req.Model.GatewayID)
	fallback := irisEnvOr("IRIS_OPENAI_IMAGE_MODEL", req.Model.FallbackGatewayID)
	return p.withImageFallback(ctx, req, primary, fallback, func(attempt irisProviderRequest) ([]irisProviderOutput, error) {
		return p.imageEdit(ctx, attempt, images, 1)
	})
}

// transcribe sends recorded audio to a transcription model.
//
// AI Gateway does not implement OpenAI's /v1/audio/transcriptions route
// (it 404s with not_found_error). Use the native JSON protocol at
// /v4/ai/transcription-model instead. Direct OpenAI still uses multipart
// /audio/transcriptions.
func (p *irisGatewayProvider) transcribe(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	audio, ok := firstInput(req.Inputs, "audio", "media")
	if !ok {
		return nil, fmt.Errorf("audio input is required")
	}
	if isIrisOpenAIBaseURL(p.baseURL) {
		return p.transcribeOpenAI(ctx, req, audio)
	}
	return p.transcribeGateway(ctx, req, audio)
}

func (p *irisGatewayProvider) transcribeGateway(ctx context.Context, req irisProviderRequest, audio irisProviderInput) ([]irisProviderOutput, error) {
	payload := map[string]any{
		"audio":     base64.StdEncoding.EncodeToString(audio.Bytes),
		"mediaType": irisAudioMediaType(audio),
	}
	// Gemini returns the spoken text without word times unless asked;
	// the Iris transcribe tool cuts and captions on those times.
	if req.Model.ID == "universal-3.5-pro" {
		payload["providerOptions"] = map[string]any{
			"google": map[string]any{"wordTimestamp": true},
		}
	}
	body, err := p.transcriptionModel(ctx, req.Model.GatewayID, payload)
	if err != nil {
		return nil, err
	}
	return []irisProviderOutput{{Bytes: normalizeTranscript(body), Filename: "transcript.json", ContentType: "application/json"}}, nil
}

// transcriptionModel asks a Gateway speech-to-text model, and returns its answer as JSON.
func (p *irisGatewayProvider) transcriptionModel(ctx context.Context, gatewayID string, payload map[string]any) ([]byte, error) {
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.transcriptionModelURL(), bytes.NewReader(mustJSON(payload)))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", "Bearer "+p.apiKey)
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("ai-gateway-protocol-version", irisGatewayProtocolVersion)
	httpReq.Header.Set("ai-transcription-model-specification-version", irisTranscriptionSpecVersion)
	httpReq.Header.Set("ai-gateway-auth-method", "api-key")
	httpReq.Header.Set("ai-model-id", p.modelID(gatewayID))
	return p.do(httpReq)
}

func (p *irisGatewayProvider) transcribeOpenAI(ctx context.Context, req irisProviderRequest, audio irisProviderInput) ([]irisProviderOutput, error) {
	mediaType := irisAudioMediaType(audio)
	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	_ = writer.WriteField("model", p.modelID(req.Model.GatewayID))
	if req.Language != "" {
		_ = writer.WriteField("language", req.Language)
	}
	if req.Prompt != "" {
		_ = writer.WriteField("prompt", req.Prompt)
	}
	header := make(textproto.MIMEHeader)
	header.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename="%s"`, irisAudioFilename(mediaType)))
	header.Set("Content-Type", mediaType)
	part, err := writer.CreatePart(header)
	if err != nil {
		return nil, err
	}
	if _, err := part.Write(audio.Bytes); err != nil {
		return nil, err
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.baseURL+"/audio/transcriptions", &buf)
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", "Bearer "+p.apiKey)
	httpReq.Header.Set("Content-Type", writer.FormDataContentType())
	body, err := p.do(httpReq)
	if err != nil {
		return nil, err
	}
	return []irisProviderOutput{{Bytes: normalizeTranscript(body), Filename: "transcript.json", ContentType: "application/json"}}, nil
}

const irisListenSystem = `You listen to audio and video and answer the user's question in Markdown.
Include timestamps as MM:SS for salient moments.
Quote speech when they ask what was said. If there is no speech, describe the sound.`

// listenChat sends audio or video to a language model as a chat file part
// and returns the answer as analysis.md. Gemini 3.8 Flash first, then
// MiMo V2.6 Pro if that Gateway call fails.
func (p *irisGatewayProvider) listenChat(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	media, ok := firstInput(req.Inputs, "media", "audio", "video")
	if !ok {
		return nil, fmt.Errorf("media input is required")
	}
	user := irisFirstNonEmpty(req.Prompt, "Describe this audio. Include timestamps for salient moments.")
	if req.Language != "" {
		user += " The speech is in " + req.Language + "."
	}
	ids := irisListenGatewayIDs(req.Model.GatewayID)
	var lastErr error
	// A failed attempt that still returned usage was paid for, so it is
	// billed with the attempt that succeeds.
	var usage []irisTokenUsage
	for i, modelID := range ids {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		reply, err := p.Complete(ctx, irisChatRequest{
			Model:  modelID,
			System: irisListenSystem,
			User:   user,
			Files:  []irisProviderInput{media},
		})
		usage = append(usage, reply.tokenUsage()...)
		if err == nil {
			return []irisProviderOutput{{
				Bytes:       []byte(strings.TrimSpace(reply.Text)),
				Filename:    "analysis.md",
				ContentType: "text/markdown",
				Usage:       usage,
			}}, nil
		}
		lastErr = err
		if i+1 < len(ids) {
			slog.WarnContext(ctx, "iris_listen_fallback", "from", modelID, "to", ids[i+1], "error", err)
		}
	}
	return nil, lastErr
}

func irisListenGatewayIDs(primary string) []string {
	primary = strings.TrimSpace(primary)
	if primary == "" {
		primary = defaultIrisListenModel
	}
	if primary == defaultIrisListenBackupModel {
		return []string{primary}
	}
	return []string{primary, defaultIrisListenBackupModel}
}

// irisGatewayIsSeedance: Seedance takes provider options and `[Image N]`
// prompt references the other Gateway video models do not.
func irisGatewayIsSeedance(gatewayID string) bool {
	return strings.HasPrefix(strings.TrimSpace(gatewayID), "bytedance/seedance")
}

// irisGatewayVideoAudio: models known to take `generateAudio`. FLUX video
// is left to the provider default.
func irisGatewayVideoAudio(gatewayID string) bool {
	return !strings.HasPrefix(strings.TrimSpace(gatewayID), "bfl/")
}

// irisPromptImageRef matches the `@Image1` references Iris prompts use.
var irisPromptImageRef = regexp.MustCompile(`@Image(\d+)`)

// irisGatewayVideoPrompt rewrites `@Image1` as `[Image 1]`, the way AI
// Gateway's Seedance prompts name `inputReferences` images.
func irisGatewayVideoPrompt(prompt string) string {
	return irisPromptImageRef.ReplaceAllString(strings.TrimSpace(prompt), "[Image $1]")
}

func irisGatewayVideoFile(input irisProviderInput, fallback string) map[string]any {
	return map[string]any{
		"type":      "file",
		"mediaType": defaultType(input.ContentType, fallback),
		"data":      base64.StdEncoding.EncodeToString(input.Bytes),
	}
}

// video runs every Gateway video model on AI Gateway's native video protocol
// (`/v4/ai/video-model`, the only one the AI SDK's generateVideo calls), which
// carries first/last frames and reference images.
func (p *irisGatewayProvider) video(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	seedance := irisGatewayIsSeedance(req.Model.GatewayID)
	prompt := strings.TrimSpace(req.Prompt)
	if seedance {
		prompt = irisGatewayVideoPrompt(prompt)
	}
	payload := map[string]any{"prompt": prompt, "n": 1}
	if irisGatewayVideoAudio(req.Model.GatewayID) {
		payload["generateAudio"] = true
	}
	if seedance {
		payload["providerOptions"] = map[string]any{
			"bytedance": map[string]any{"pollTimeoutMs": irisGatewayVideoPollTimeout.Milliseconds()},
		}
	}
	if req.Duration > 0 {
		payload["duration"] = int(math.Round(req.Duration))
	}
	if aspect := strings.TrimSpace(req.AspectRatio); aspect != "" {
		payload["aspectRatio"] = aspect
	}
	var frames []map[string]any
	if start, ok := firstInput(req.Inputs, "start"); ok {
		frames = append(frames, map[string]any{"image": irisGatewayVideoFile(start, "image/png"), "frameType": "first_frame"})
	}
	if end, ok := firstInput(req.Inputs, "end"); ok {
		frames = append(frames, map[string]any{"image": irisGatewayVideoFile(end, "image/png"), "frameType": "last_frame"})
	}
	var references []map[string]any
	// Reference images go only to models the catalog lets take them.
	if req.Model.MaxReferences > 0 {
		for _, image := range inputsByRole(req.Inputs, "image") {
			references = append(references, irisGatewayVideoFile(image, "image/png"))
		}
	}
	if video, ok := firstInput(req.Inputs, "video"); ok {
		references = append(references, irisGatewayVideoFile(video, "video/mp4"))
	}
	// Gateway drops inputReferences when frameImages are set; the catalog
	// rejects images with frames on ReferencesReplaceFrames models.
	if len(frames) > 0 {
		payload["frameImages"] = frames
	} else if len(references) > 0 {
		payload["inputReferences"] = references
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, irisGatewayV4BaseURL(p.baseURL)+"/video-model", bytes.NewReader(mustJSON(payload)))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", "Bearer "+p.apiKey)
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "text/event-stream")
	httpReq.Header.Set("ai-gateway-protocol-version", irisGatewayProtocolVersion)
	httpReq.Header.Set("ai-video-model-specification-version", irisVideoSpecVersion)
	httpReq.Header.Set("ai-gateway-auth-method", "api-key")
	httpReq.Header.Set("ai-model-id", p.modelID(req.Model.GatewayID))
	body, err := p.do(httpReq)
	if err != nil {
		return nil, err
	}
	return decodeGatewayVideoEvent(ctx, body)
}

// decodeGatewayVideoEvent reads the first `data:` event of a /video-model
// stream: a `result` with the videos, or an `error`.
func decodeGatewayVideoEvent(ctx context.Context, body []byte) ([]irisProviderOutput, error) {
	for _, line := range strings.Split(string(body), "\n") {
		data, ok := strings.CutPrefix(strings.TrimSpace(line), "data:")
		if !ok || strings.TrimSpace(data) == "" {
			continue
		}
		var event struct {
			Type       string `json:"type"`
			Message    string `json:"message"`
			StatusCode int    `json:"statusCode"`
			Videos     []struct {
				Type      string `json:"type"`
				Data      string `json:"data"`
				URL       string `json:"url"`
				MediaType string `json:"mediaType"`
			} `json:"videos"`
		}
		if err := json.Unmarshal([]byte(data), &event); err != nil {
			return nil, fmt.Errorf("gateway video event: %w", err)
		}
		if event.Type == "error" {
			return nil, fmt.Errorf("gateway video failed (%d): %s", event.StatusCode, truncate(event.Message, 400))
		}
		outputs := make([]irisProviderOutput, 0, len(event.Videos))
		for _, video := range event.Videos {
			contentType := defaultType(video.MediaType, "video/mp4")
			switch video.Type {
			case "base64":
				raw, err := base64.StdEncoding.DecodeString(video.Data)
				if err != nil {
					return nil, err
				}
				outputs = append(outputs, irisProviderOutput{Bytes: raw, Filename: "video.mp4", ContentType: contentType})
			case "url":
				raw, fetched, err := fetchHTTPS(ctx, video.URL)
				if err != nil {
					return nil, err
				}
				outputs = append(outputs, irisProviderOutput{Bytes: raw, Filename: "video.mp4", ContentType: defaultType(fetched, contentType)})
			}
		}
		if len(outputs) == 0 {
			return nil, fmt.Errorf("gateway video response had no asset")
		}
		return outputs, nil
	}
	return nil, fmt.Errorf("gateway video stream had no event")
}

func (p *irisGatewayProvider) transcriptionModelURL() string {
	return irisGatewayV4BaseURL(p.baseURL) + "/transcription-model"
}

// irisGatewayV4BaseURL maps an OpenAI-compatible /v1 base URL onto AI
// Gateway's native /v4/ai protocol host.
func irisGatewayV4BaseURL(openAICompat string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(openAICompat), "/")
	switch {
	case trimmed == "":
		return defaultIrisGatewayV4BaseURL
	case strings.HasSuffix(trimmed, "/v4/ai"):
		return trimmed
	case strings.HasSuffix(trimmed, "/v1"):
		return strings.TrimSuffix(trimmed, "/v1") + "/v4/ai"
	default:
		return trimmed + "/v4/ai"
	}
}

func (p *irisGatewayProvider) json(ctx context.Context, method, path string, payload any) ([]byte, error) {
	httpReq, err := http.NewRequestWithContext(ctx, method, p.baseURL+path, bytes.NewReader(mustJSON(payload)))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Authorization", "Bearer "+p.apiKey)
	httpReq.Header.Set("Content-Type", "application/json")
	return p.do(httpReq)
}

func (p *irisGatewayProvider) do(req *http.Request) ([]byte, error) {
	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 300 {
		return nil, &irisGatewayError{Status: resp.StatusCode, Body: truncate(string(body), 400)}
	}
	collectIrisGenerationIDs(req.Context(), resp.Header, body)
	return body, nil
}

func decodeImageOutputs(ctx context.Context, body []byte, stem, ext string) ([]irisProviderOutput, error) {
	var parsed struct {
		Data []struct {
			B64JSON string `json:"b64_json"`
			URL     string `json:"url"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, err
	}
	if len(parsed.Data) == 0 {
		return nil, fmt.Errorf("gateway returned no images")
	}
	contentType := "image/" + ext
	if stem == "video" {
		contentType = "video/mp4"
	}
	out := make([]irisProviderOutput, 0, len(parsed.Data))
	for i, item := range parsed.Data {
		var raw []byte
		var err error
		if item.B64JSON != "" {
			raw, err = base64.StdEncoding.DecodeString(item.B64JSON)
		} else if item.URL != "" {
			raw, _, err = fetchHTTPS(ctx, item.URL)
		} else {
			err = fmt.Errorf("empty image payload")
		}
		if err != nil {
			return nil, err
		}
		name := fmt.Sprintf("%s-%d.%s", stem, i+1, ext)
		if len(parsed.Data) == 1 {
			name = stem + "." + ext
		}
		out = append(out, irisProviderOutput{Bytes: raw, Filename: name, ContentType: contentType})
	}
	return out, nil
}

func decodeChatImageOutputs(ctx context.Context, body []byte) ([]irisProviderOutput, error) {
	urls, reply, err := chatImageURLs(body)
	if err != nil {
		return nil, err
	}
	if len(urls) == 0 {
		return nil, &irisNoImageError{Reply: truncate(reply, 200)}
	}
	out := make([]irisProviderOutput, 0, len(urls))
	for i, rawURL := range urls {
		raw, contentType, err := decodeChatImageURL(ctx, rawURL)
		if err != nil {
			return nil, err
		}
		name := fmt.Sprintf("image-%d.png", i+1)
		if len(urls) == 1 {
			name = "image.png"
		}
		out = append(out, irisProviderOutput{
			Bytes:       raw,
			Filename:    name,
			ContentType: defaultType(contentType, "image/png"),
		})
	}
	return out, nil
}

type irisChatImagePart struct {
	Type     string `json:"type"`
	Text     string `json:"text"`
	ImageURL struct {
		URL string `json:"url"`
	} `json:"image_url"`
}

func chatImageURLs(body []byte) ([]string, string, error) {
	var parsed struct {
		Choices []struct {
			Message struct {
				Content json.RawMessage     `json:"content"`
				Images  []irisChatImagePart `json:"images"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, "", err
	}
	urls := make([]string, 0)
	var reply string
	for _, choice := range parsed.Choices {
		for _, image := range choice.Message.Images {
			if url := strings.TrimSpace(image.ImageURL.URL); url != "" {
				urls = append(urls, url)
			}
		}
		text, extra := parseChatContent(choice.Message.Content)
		if reply == "" {
			reply = text
		}
		urls = append(urls, extra...)
	}
	return urls, reply, nil
}

func parseChatContent(raw json.RawMessage) (string, []string) {
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 || string(raw) == "null" {
		return "", nil
	}
	var text string
	if err := json.Unmarshal(raw, &text); err == nil {
		return strings.TrimSpace(text), nil
	}
	var parts []irisChatImagePart
	if err := json.Unmarshal(raw, &parts); err != nil {
		return "", nil
	}
	urls := make([]string, 0)
	var builder strings.Builder
	for _, part := range parts {
		if url := strings.TrimSpace(part.ImageURL.URL); url != "" {
			urls = append(urls, url)
		}
		if strings.TrimSpace(part.Text) == "" {
			continue
		}
		if builder.Len() > 0 {
			builder.WriteByte('\n')
		}
		builder.WriteString(strings.TrimSpace(part.Text))
	}
	return builder.String(), urls
}

func decodeChatImageURL(ctx context.Context, rawURL string) ([]byte, string, error) {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		return nil, "", fmt.Errorf("empty image url")
	}
	if strings.HasPrefix(rawURL, "data:") {
		media, payload, ok := strings.Cut(rawURL, ",")
		if !ok {
			return nil, "", fmt.Errorf("invalid data uri")
		}
		contentType := "image/png"
		if _, rest, found := strings.Cut(media, ":"); found {
			rest = strings.TrimSuffix(rest, ";base64")
			if i := strings.IndexByte(rest, ';'); i >= 0 {
				rest = rest[:i]
			}
			if strings.HasPrefix(rest, "image/") {
				contentType = rest
			}
		}
		raw, err := base64.StdEncoding.DecodeString(payload)
		if err != nil {
			return nil, "", err
		}
		return raw, contentType, nil
	}
	raw, contentType, err := fetchHTTPS(ctx, rawURL)
	if err != nil {
		return nil, "", err
	}
	return raw, defaultType(contentType, "image/png"), nil
}

func normalizeTranscript(body []byte) []byte {
	var parsed struct {
		Text     string               `json:"text"`
		Language string               `json:"language"`
		Words    []irisTranscriptSpan `json:"words"`
		Segments []irisTranscriptSpan `json:"segments"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || strings.TrimSpace(parsed.Text) == "" && len(parsed.Segments) == 0 {
		return mustJSON([]map[string]any{{"text": strings.TrimSpace(string(body)), "words": []any{}}})
	}
	if len(parsed.Words) > 0 {
		words := make([]map[string]any, 0, len(parsed.Words))
		for _, word := range parsed.Words {
			words = append(words, word.asWord())
		}
		return mustJSON([]map[string]any{{"text": parsed.Text, "words": words}})
	}
	if len(parsed.Segments) > 0 {
		out := make([]map[string]any, 0, len(parsed.Segments))
		for _, segment := range parsed.Segments {
			text := segment.text()
			out = append(out, map[string]any{
				"text":  text,
				"words": []map[string]any{{"text": text, "start": segment.start(), "end": segment.end()}},
			})
		}
		return mustJSON(out)
	}
	return mustJSON([]map[string]any{{"text": parsed.Text, "words": []any{}}})
}

// irisTranscriptSpan is one timed span from either OpenAI-compatible
// transcriptions (start/end, text or word) or AI Gateway v4 (startSecond/endSecond).
type irisTranscriptSpan struct {
	Text        string   `json:"text"`
	Word        string   `json:"word"`
	Start       *float64 `json:"start"`
	End         *float64 `json:"end"`
	StartSecond *float64 `json:"startSecond"`
	EndSecond   *float64 `json:"endSecond"`
}

func (s irisTranscriptSpan) text() string {
	return irisFirstNonEmpty(s.Text, s.Word)
}

func (s irisTranscriptSpan) start() float64 {
	return irisTranscriptSeconds(s.Start, s.StartSecond)
}

func (s irisTranscriptSpan) end() float64 {
	return irisTranscriptSeconds(s.End, s.EndSecond)
}

func (s irisTranscriptSpan) asWord() map[string]any {
	return map[string]any{"text": s.text(), "start": s.start(), "end": s.end()}
}

func irisTranscriptSeconds(primary, fallback *float64) float64 {
	if primary != nil {
		return *primary
	}
	if fallback != nil {
		return *fallback
	}
	return 0
}

func irisAudioMediaType(input irisProviderInput) string {
	ct := strings.ToLower(strings.TrimSpace(input.ContentType))
	if i := strings.IndexByte(ct, ';'); i >= 0 {
		ct = strings.TrimSpace(ct[:i])
	}
	if strings.HasPrefix(ct, "audio/") || strings.HasPrefix(ct, "video/") {
		return ct
	}
	detected := http.DetectContentType(input.Bytes)
	if i := strings.IndexByte(detected, ';'); i >= 0 {
		detected = strings.TrimSpace(detected[:i])
	}
	if strings.HasPrefix(detected, "audio/") || strings.HasPrefix(detected, "video/") {
		return detected
	}
	return "audio/wav"
}

func irisAudioFilename(mediaType string) string {
	switch mediaType {
	case "audio/mpeg", "audio/mp3":
		return "audio.mp3"
	case "audio/mp4", "audio/x-m4a", "audio/m4a":
		return "audio.m4a"
	case "audio/ogg", "audio/opus":
		return "audio.ogg"
	case "audio/flac":
		return "audio.flac"
	case "audio/webm":
		return "audio.webm"
	case "video/mp4":
		return "audio.mp4"
	default:
		return "audio.wav"
	}
}

func irisMediaFilename(mediaType string) string {
	switch mediaType {
	case "video/mp4":
		return "media.mp4"
	case "video/webm":
		return "media.webm"
	case "video/quicktime":
		return "media.mov"
	default:
		return irisAudioFilename(mediaType)
	}
}

func inputsByRole(inputs []irisProviderInput, roles ...string) []irisProviderInput {
	wanted := map[string]struct{}{}
	for _, role := range roles {
		wanted[role] = struct{}{}
	}
	out := make([]irisProviderInput, 0)
	for _, input := range inputs {
		if _, ok := wanted[input.Role]; ok {
			out = append(out, input)
		}
	}
	return out
}

func firstInput(inputs []irisProviderInput, roles ...string) (irisProviderInput, bool) {
	found := inputsByRole(inputs, roles...)
	if len(found) == 0 {
		return irisProviderInput{}, false
	}
	return found[0], true
}

// imageSize picks an OpenAI-style size. The ratio wins over the resolution:
// only square images have larger sizes, so a landscape or portrait ratio
// keeps its shape at 1536x1024 or 1024x1536 whatever resolution was asked.
func imageSize(resolution, aspect string) string {
	if w, h, ok := parseIrisAspect(aspect); ok && w != h {
		if w > h {
			return "1536x1024"
		}
		return "1024x1536"
	}
	switch resolution {
	case "4K":
		return "2048x2048"
	case "2K":
		return "1536x1536"
	default:
		return "1024x1024"
	}
}

func parseIrisAspect(aspect string) (int, int, bool) {
	left, right, found := strings.Cut(strings.TrimSpace(aspect), ":")
	if !found {
		return 0, 0, false
	}
	w, errW := strconv.Atoi(left)
	h, errH := strconv.Atoi(right)
	if errW != nil || errH != nil || w <= 0 || h <= 0 {
		return 0, 0, false
	}
	return w, h, true
}

// irisGatewayImageUsesChat reports whether a Gateway id is a Gemini image
// model typed as language (Nano Banana). Those reject /images/generations.
func irisGatewayImageUsesChat(gatewayID string) bool {
	id := strings.ToLower(strings.TrimSpace(gatewayID))
	if strings.Contains(id, "nano-banana") {
		return true
	}
	return strings.Contains(id, "gemini") && strings.Contains(id, "image")
}

func irisImageChatPrompt(req irisProviderRequest) string {
	prompt := strings.TrimSpace(req.Prompt)
	var notes []string
	if aspect := strings.TrimSpace(req.AspectRatio); aspect != "" {
		notes = append(notes, "aspect ratio "+aspect)
	}
	if resolution := strings.TrimSpace(req.Resolution); resolution != "" {
		notes = append(notes, "resolution "+resolution)
	}
	if len(notes) == 0 {
		return prompt
	}
	note := "Generate the image at " + strings.Join(notes, ", ") + "."
	if prompt == "" {
		return note
	}
	return prompt + "\n\n" + note
}

// irisGeminiImageConfig is the Gemini image config for a chat image call:
// the aspect ratio and size, so they are settings rather than only words in
// the prompt.
func irisGeminiImageConfig(req irisProviderRequest) map[string]any {
	config := map[string]any{}
	if aspect := strings.TrimSpace(req.AspectRatio); aspect != "" {
		config["aspectRatio"] = aspect
	}
	if resolution := strings.TrimSpace(req.Resolution); resolution != "" {
		config["imageSize"] = resolution
	}
	return config
}

func irisGatewayTakesImageConfig(gatewayID string) bool {
	return strings.Contains(strings.ToLower(gatewayID), "nano-banana-3")
}

func irisImageChatInputs(all, images []irisProviderInput) []irisProviderInput {
	refs := append([]irisProviderInput{}, images...)
	if mask, ok := firstInput(all, "mask"); ok {
		refs = append(refs, mask)
	}
	return refs
}

func defaultType(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return value
}

// writeIrisImageFormFile writes an image part with an image/* Content-Type.
// multipart.Writer.CreateFormFile always uses application/octet-stream, which
// OpenAI image edits reject.
func writeIrisImageFormFile(writer *multipart.Writer, field string, image irisProviderInput, index, total int) error {
	contentType, ext := irisImageFormMIME(image)
	name := "input." + ext
	if total > 1 {
		name = fmt.Sprintf("input-%d.%s", index+1, ext)
	}
	header := make(textproto.MIMEHeader)
	header.Set("Content-Disposition", fmt.Sprintf(`form-data; name="%s"; filename="%s"`, field, name))
	header.Set("Content-Type", contentType)
	part, err := writer.CreatePart(header)
	if err != nil {
		return err
	}
	_, err = part.Write(image.Bytes)
	return err
}

func irisImageFormMIME(image irisProviderInput) (contentType, ext string) {
	ct := strings.ToLower(strings.TrimSpace(image.ContentType))
	if i := strings.IndexByte(ct, ';'); i >= 0 {
		ct = strings.TrimSpace(ct[:i])
	}
	switch ct {
	case "image/jpeg", "image/jpg":
		return "image/jpeg", "jpg"
	case "image/webp":
		return "image/webp", "webp"
	case "image/png":
		return "image/png", "png"
	}
	detected := http.DetectContentType(image.Bytes)
	switch {
	case strings.HasPrefix(detected, "image/jpeg"):
		return "image/jpeg", "jpg"
	case strings.HasPrefix(detected, "image/webp"):
		return "image/webp", "webp"
	case strings.HasPrefix(detected, "image/png"):
		return "image/png", "png"
	}
	return "image/png", "png"
}

func irisFirstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

func mustJSON(value any) []byte {
	body, err := json.Marshal(value)
	if err != nil {
		return []byte("{}")
	}
	return body
}

func truncate(value string, max int) string {
	if len(value) <= max {
		return value
	}
	return value[:max]
}
