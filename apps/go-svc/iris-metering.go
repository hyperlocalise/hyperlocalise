package main

import (
	"bytes"
	"cmp"
	"log/slog"
	"math"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/mp4probe"
	billingv1 "github.com/hyperlocalise/hyperlocalise/proto/billing/v1"
)

// What go-svc's AI work is recorded as with the usage meter. These are quantities only: the
// billing service prices them. Line items and their units are in proto/billing/v1/line-items.json.

const (
	meterAgentTokens     = "ai.agent.tokens"
	meterChatTokens      = "ai.chat.tokens"
	meterCheckTokens     = "ai.check.tokens"
	meterTranslateTokens = "ai.translate.tokens"
	meterAudio           = "media.audio"
	meterDubbing         = "media.dubbing"
	meterImage           = "media.image"
	meterLipsync         = "media.lipsync"
	meterSpeech          = "media.speech"
	meterTranscription   = "media.transcription"
	meterVideo           = "media.video"

	// What is recorded when a file's length is not known, as the old charge assumes.
	meterDefaultSeconds      = 6
	meterDefaultInputSeconds = 60
)

// irisTokenDetails is what a model call reports beside its input and output totals. The cached
// and audio tokens are part of the input total, and reasoning tokens of the output total.
type irisTokenDetails struct {
	CacheReadTokens   int
	ReasoningTokens   int
	AudioInputTokens  int
	AudioOutputTokens int
	// GenerationID is the AI Gateway generation behind the call.
	GenerationID string
}

// irisUsageDetails reads those details from the usage of a chat completion.
type irisUsageDetails struct {
	PromptTokensDetails struct {
		CachedTokens int `json:"cached_tokens"`
		AudioTokens  int `json:"audio_tokens"`
	} `json:"prompt_tokens_details"`
	CompletionTokensDetails struct {
		ReasoningTokens int `json:"reasoning_tokens"`
		AudioTokens     int `json:"audio_tokens"`
	} `json:"completion_tokens_details"`
}

func (u irisUsageDetails) tokenDetails(responseID string) irisTokenDetails {
	details := irisTokenDetails{
		CacheReadTokens:   u.PromptTokensDetails.CachedTokens,
		AudioInputTokens:  u.PromptTokensDetails.AudioTokens,
		ReasoningTokens:   u.CompletionTokensDetails.ReasoningTokens,
		AudioOutputTokens: u.CompletionTokensDetails.AudioTokens,
	}
	if strings.HasPrefix(responseID, irisGenerationIDPrefix) {
		details.GenerationID = responseID
	}
	return details
}

// irisTokenPools counts each token in one pool only.
func irisTokenPools(usage irisTokenUsage) (pools *billingv1.TokenUsage, total int) {
	input, output := max(usage.InputTokens, 0), max(usage.OutputTokens, 0)
	total = input + output
	take := func(from *int, count int) int64 {
		count = min(max(count, 0), *from)
		*from -= count
		return int64(count)
	}
	pools = &billingv1.TokenUsage{
		CacheReadTokens:   take(&input, usage.Details.CacheReadTokens),
		AudioInputTokens:  take(&input, usage.Details.AudioInputTokens),
		ReasoningTokens:   take(&output, usage.Details.ReasoningTokens),
		AudioOutputTokens: take(&output, usage.Details.AudioOutputTokens),
	}
	pools.InputTokens, pools.OutputTokens = int64(input), int64(output)
	return pools, total
}

// irisTokenRecords is one record for each model call that used tokens.
func irisTokenRecords(lineItem string, usages ...irisTokenUsage) []*billingv1.RecordRequest {
	records := make([]*billingv1.RecordRequest, 0, len(usages))
	for _, usage := range usages {
		pools, total := irisTokenPools(usage)
		if strings.TrimSpace(usage.Model) == "" || total == 0 {
			continue
		}
		records = append(records, &billingv1.RecordRequest{
			LineItemId:           lineItem,
			Unit:                 "token",
			Quantity:             strconv.Itoa(total),
			Tokens:               pools,
			ModelId:              strings.TrimSpace(usage.Model),
			ProviderGenerationId: usage.Details.GenerationID,
		})
	}
	return records
}

// meterForProject names the project, and the resource when there is one, that the records are for.
func meterForProject(projectID, resourceType, resourceID string, records []*billingv1.RecordRequest) []*billingv1.RecordRequest {
	for _, record := range records {
		record.ProjectId, record.ResourceType, record.ResourceId = projectID, resourceType, resourceID
	}
	return records
}

// irisJobRecords is a finished job's records, with the job they belong to.
func irisJobRecords(job irisJobRecord) []*billingv1.RecordRequest {
	for _, record := range job.MeterRecords {
		record.JobId = job.ID
	}
	return job.MeterRecords
}

// irisMeterLineItem is the line item of a catalog model and its unit. It is empty for a model
// that is missing here, which a test refuses.
func irisMeterLineItem(model irisModelInfo) (lineItem, unit string) {
	switch model.Kind {
	case irisKindImage:
		return meterImage, "image"
	case irisKindVideo:
		return meterVideo, "second"
	case irisKindVoice:
		return meterSpeech, "character"
	case irisKindAudio:
		return meterAudio, "second"
	}
	switch model.ID {
	case "listen", "image-text", "decide":
		return meterAgentTokens, "token"
	case "image-localise", "image-edit", "bria-rmbg-2.0", "seedvr-2":
		return meterImage, "image"
	case "bytedance-upscaler":
		return meterVideo, "second"
	case "elevenlabs-dialogue", "elevenlabs-voice-design":
		return meterSpeech, "character"
	case "elevenlabs-voice-isolator", "elevenlabs-voice-changer", "elevenlabs-stem-separation":
		return meterAudio, "second"
	case "universal-3.5-pro", "fish-audio-transcribe-1", "elevenlabs-scribe", "elevenlabs-forced-alignment":
		return meterTranscription, "minute"
	case "elevenlabs-dubbing":
		return meterDubbing, "minute"
	case "elevenlabs-lipsync", "sync-lipsync-2":
		return meterLipsync, "minute"
	}
	return "", ""
}

// irisGenerationRecords measures what a generation made or read. Pass the outputs as the provider
// returned them. It is empty when the provider did not report the tokens of a token model.
func irisGenerationRecords(req irisProviderRequest, outputs []irisProviderOutput) []*billingv1.RecordRequest {
	if len(outputs) == 0 {
		return nil
	}
	lineItem, unit := irisMeterLineItem(req.Model)
	if lineItem == "" {
		slog.Error("iris_metering_line_item_missing", "model", req.Model.ID)
		return nil
	}
	var usages []irisTokenUsage
	for _, output := range outputs {
		usages = append(usages, output.Usage...)
	}
	// The last call is the one that worked.
	generationID := ""
	if ids := outputs[0].GenerationIDs; len(ids) > 0 {
		generationID = ids[len(ids)-1]
	}
	if unit == "token" {
		records := irisTokenRecords(lineItem, usages...)
		if len(records) == 1 && records[0].ProviderGenerationId == "" {
			records[0].ProviderGenerationId = generationID
		}
		if len(records) == 0 {
			slog.Warn("iris_metering_tokens_missing", "model", req.Model.ID)
		}
		return records
	}
	record := &billingv1.RecordRequest{
		LineItemId:           lineItem,
		Unit:                 unit,
		ModelId:              irisFirstNonEmpty(outputs[0].MeterModel, outputs[0].ServedModel, strings.TrimSpace(req.Model.GatewayID)),
		ProviderGenerationId: generationID,
	}
	switch lineItem {
	case meterImage:
		record.Quantity = strconv.Itoa(len(outputs))
		record.Media = irisImageMedia(record.ModelId, outputs[0].Bytes)
		// The tokens of an image model give a better price than its number of images.
		if len(usages) == 1 {
			record.Tokens, _ = irisTokenPools(usages[0])
		}
	case meterVideo:
		record.Quantity = strconv.Itoa(irisVideoSeconds(req, outputs))
		record.Media = irisVideoMedia(record.ModelId, outputs[0].Bytes)
	case meterSpeech:
		characters := irisSpokenCharacters(req, outputs)
		record.Quantity = strconv.Itoa(characters)
		if irisPricedByAudioToken(record.ModelId) {
			record.Tokens = irisSpeechTokens(characters, irisOutputSeconds(req, outputs, meterDefaultSeconds))
		}
	case meterAudio:
		if req.Model.Kind == irisKindAudio {
			record.Quantity = meterDecimal(irisOutputSeconds(req, outputs, meterDefaultSeconds))
		} else {
			record.Quantity = meterDecimal(irisInputSeconds(req))
		}
	case meterLipsync:
		record.Quantity = meterDecimal(irisOutputSeconds(req, outputs, meterDefaultInputSeconds) / 60)
	default:
		seconds := irisInputSeconds(req)
		record.Quantity = meterDecimal(seconds / 60)
		if irisPricedByAudioToken(record.ModelId) {
			record.Tokens = irisTranscriptionTokens(seconds)
		}
	}
	return []*billingv1.RecordRequest{record}
}

// Google's published rates for turning audio into tokens, and what it estimates for a transcript.
// https://ai.google.dev/gemini-api/docs/pricing
const (
	geminiAudioTokensPerSecond       = 25
	geminiTranscriptTokensPerMinute  = 175
	geminiTextCharactersPerTextToken = 4
)

// irisPricedByAudioToken tells the speech and transcription models that have a price per token only.
// AI Gateway does not report their tokens, so they are worked out from the length of the audio. The
// billing service uses them when it cannot get the cost of the generation.
func irisPricedByAudioToken(modelID string) bool { return strings.HasPrefix(modelID, "google/gemini-") }

func irisSpeechTokens(characters int, seconds float64) *billingv1.TokenUsage {
	return &billingv1.TokenUsage{
		InputTokens:       int64(math.Ceil(float64(characters) / geminiTextCharactersPerTextToken)),
		AudioOutputTokens: int64(math.Ceil(seconds * geminiAudioTokensPerSecond)),
	}
}

func irisTranscriptionTokens(seconds float64) *billingv1.TokenUsage {
	return &billingv1.TokenUsage{
		AudioInputTokens: int64(math.Ceil(seconds * geminiAudioTokensPerSecond)),
		OutputTokens:     int64(math.Ceil(seconds / 60 * geminiTranscriptTokensPerMinute)),
	}
}

// meterDecimal writes a quantity with at most four decimals.
func meterDecimal(value float64) string {
	return strconv.FormatFloat(math.Round(value*10_000)/10_000, 'f', -1, 64)
}

// irisSpokenCharacters counts the script's characters, which is what speech models charge for.
func irisSpokenCharacters(req irisProviderRequest, outputs []irisProviderOutput) int {
	if outputs[0].Characters > 0 {
		return outputs[0].Characters
	}
	if req.Model.ID != "elevenlabs-dialogue" {
		return utf8.RuneCountInString(req.Prompt)
	}
	count := 0
	for _, line := range req.Fields.dialogueLines() {
		count += utf8.RuneCountInString(line.Text)
	}
	return count
}

// irisVideoSeconds is the length asked for, which is what a new video is charged on. An upscaled
// video is as long as its source, so it is measured first.
func irisVideoSeconds(req irisProviderRequest, outputs []irisProviderOutput) int {
	var measured float64
	for _, output := range outputs {
		seconds, _ := irisMediaSeconds(output.Bytes)
		measured += seconds
	}
	seconds := req.Duration
	if seconds <= 0 || (req.Model.Kind == irisKindTool && measured > 0) {
		seconds = measured
	}
	if seconds <= 0 {
		slog.Warn("iris_metering_duration_unknown", "model", req.Model.ID)
		seconds = meterDefaultSeconds
	}
	return max(int(math.Round(seconds)), 1)
}

// irisOutputSeconds is how long the outputs are together.
func irisOutputSeconds(req irisProviderRequest, outputs []irisProviderOutput, fallback float64) float64 {
	var total float64
	for _, output := range outputs {
		seconds := output.DurationSeconds
		if seconds <= 0 {
			seconds, _ = irisMediaSeconds(output.Bytes)
		}
		total += seconds
	}
	return irisKnownSeconds(req, total, fallback)
}

// irisInputSeconds is how long the file that the model listened to is.
func irisInputSeconds(req irisProviderRequest) float64 {
	var seconds float64
	if media, ok := firstInput(req.Inputs, "media", "audio", "video"); ok {
		seconds, _ = irisMediaSeconds(media.Bytes)
	}
	return irisKnownSeconds(req, seconds, meterDefaultInputSeconds)
}

func irisKnownSeconds(req irisProviderRequest, measured, fallback float64) float64 {
	if measured > 0 {
		return measured
	}
	if req.Duration > 0 {
		return req.Duration
	}
	slog.Warn("iris_metering_duration_unknown", "model", req.Model.ID)
	return fallback
}

// irisMediaSeconds reads the length of an MP4, M4A, QuickTime, WAV or MP3 file.
func irisMediaSeconds(data []byte) (float64, bool) {
	if len(data) >= 8 && slices.Contains([]string{"ftyp", "moov"}, string(data[4:8])) {
		ms := mp4probe.DurationMs(data)
		return float64(ms) / 1000, ms > 0
	}
	return irisAudioDurationSeconds(data)
}

type irisMediaTier struct {
	name   string
	pixels float64
}

var (
	irisVideoTiers = []irisMediaTier{{"480p", 854 * 480}, {"720p", 1280 * 720}, {"1080p", 1920 * 1080}, {"2k", 2560 * 1440}, {"4k", 3840 * 2160}}
	// MiniMax makes 768p where others make 720p.
	irisMiniMaxVideoTiers = []irisMediaTier{{"768p", 1366 * 768}, {"1080p", 1920 * 1080}}
	irisImageTiers        = []irisMediaTier{{"512", 512 * 512}, {"1K", 1024 * 1024}, {"2K", 2048 * 2048}, {"4K", 4096 * 4096}}
)

// irisNearestTier names the tier closest in area, so that any aspect ratio finds its own.
func irisNearestTier(tiers []irisMediaTier, width, height int) string {
	pixels := float64(width) * float64(height)
	return slices.MinFunc(tiers, func(a, b irisMediaTier) int {
		return cmp.Compare(math.Abs(math.Log(pixels/a.pixels)), math.Abs(math.Log(pixels/b.pixels)))
	}).name
}

// irisImageMedia names an image's size as the price list does: Gemini has tiers, others pixels.
// The list has square sizes only. Another shape is left out, because a size that the list does not
// know is priced as the smallest one.
func irisImageMedia(modelID string, data []byte) *billingv1.MediaDetails {
	width, height, ok := irisImageDimensions(data)
	if !ok {
		return nil
	}
	if irisGatewayImageUsesChat(modelID) {
		return &billingv1.MediaDetails{Resolution: irisNearestTier(irisImageTiers, width, height)}
	}
	if width != height {
		return nil
	}
	return &billingv1.MediaDetails{Resolution: strconv.Itoa(width) + "x" + strconv.Itoa(height)}
}

func irisVideoMedia(modelID string, data []byte) *billingv1.MediaDetails {
	info, err := mp4probe.Probe(bytes.NewReader(data))
	if err != nil {
		return nil
	}
	tiers := irisVideoTiers
	if strings.Contains(modelID, "minimax") {
		tiers = irisMiniMaxVideoTiers
	}
	return &billingv1.MediaDetails{Resolution: irisNearestTier(tiers, info.Width, info.Height), HasAudio: &info.HasAudio}
}
