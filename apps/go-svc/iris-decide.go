package main

import (
	"context"
	"fmt"
	"os"
	"regexp"
	"strings"
	"sync"

	"github.com/hyperlocalise/hyperlocalise/internal/aisdk"
)

// The `decide` tool model asks a decision model typed questions about up to
// irisDecideMaxImages pictures and some context, and answers with
// probabilities instead of prose. Iris uses it to verify localised images,
// gate per-frame text reads, and for the agent's `inspect` tool.
const (
	irisDecideMaxImages    = 32
	irisDecideMaxQuestions = 128
	irisDecideMaxPrompt    = 2_000
	irisDecideMaxContext   = 32_000
	irisDecideMaxOptions   = 255
	irisDecideMaxLevels    = 11
	// irisDecideMaxImageBytes and irisDecideMaxTotalBytes bound what one
	// decide job reads into memory: the raw bytes, then their base64 copy in
	// the decision payload.
	irisDecideMaxImageBytes = 10 << 20
	irisDecideMaxTotalBytes = 64 << 20
)

var irisDecideQuestionID = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_]{0,63}$`)

// irisDecideIgnoredAssetFields are asset fields other models read and decide
// does not. Decide refuses them: the job would otherwise read them into
// memory, past the cap checkDecideImageSizes puts on its images.
var irisDecideIgnoredAssetFields = []string{"mask", "video", "audio", "media", "startFrame", "endFrame"}

// irisDecideQuestion is one question as the client sends it.
type irisDecideQuestion struct {
	Type    aisdk.QuestionType
	Prompt  string
	Options []string
	Levels  []string
}

// decideQuestions reads `questions` ({id: {type, prompt, options?, levels?}}).
func (req irisGenerateRequest) decideQuestions() (map[string]irisDecideQuestion, error) {
	raw, ok := req["questions"].(map[string]any)
	if !ok || len(raw) == 0 {
		return nil, fmt.Errorf("questions is required")
	}
	if len(raw) > irisDecideMaxQuestions {
		return nil, fmt.Errorf("questions takes at most %d questions", irisDecideMaxQuestions)
	}
	out := make(map[string]irisDecideQuestion, len(raw))
	for id, value := range raw {
		if !irisDecideQuestionID.MatchString(id) {
			return nil, fmt.Errorf("question id %q must be a letter then letters, digits or _ (at most 64)", id)
		}
		fields, ok := value.(map[string]any)
		if !ok {
			return nil, fmt.Errorf("question %s must be an object", id)
		}
		question := irisDecideQuestion{
			Type:   aisdk.QuestionType(strings.TrimSpace(stringFrom(fields["type"]))),
			Prompt: strings.TrimSpace(stringFrom(fields["prompt"])),
		}
		if question.Prompt == "" {
			return nil, fmt.Errorf("question %s needs a prompt", id)
		}
		if len([]rune(question.Prompt)) > irisDecideMaxPrompt {
			return nil, fmt.Errorf("question %s prompt is too long", id)
		}
		switch question.Type {
		case aisdk.QuestionBoolean:
		case aisdk.QuestionChoice:
			question.Options = decideStrings(fields["options"])
			if len(question.Options) < 2 || len(question.Options) > irisDecideMaxOptions {
				return nil, fmt.Errorf("choice question %s takes 2 to %d options", id, irisDecideMaxOptions)
			}
		case aisdk.QuestionScore:
			question.Levels = decideStrings(fields["levels"])
			if len(question.Levels) < 2 || len(question.Levels) > irisDecideMaxLevels {
				return nil, fmt.Errorf("score question %s takes 2 to %d levels", id, irisDecideMaxLevels)
			}
		default:
			return nil, fmt.Errorf("question %s type must be boolean, choice or score", id)
		}
		out[id] = question
	}
	return out, nil
}

// decideStrings reads a list of unique, non-empty strings.
func decideStrings(value any) []string {
	raw, ok := value.([]any)
	if !ok {
		return nil
	}
	seen := make(map[string]bool, len(raw))
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		text := strings.TrimSpace(stringFrom(item))
		if text == "" || len([]rune(text)) > irisDecideMaxPrompt || seen[text] {
			return nil
		}
		seen[text] = true
		out = append(out, text)
	}
	return out
}

func validateIrisDecideRequest(req irisGenerateRequest) error {
	for _, field := range irisDecideIgnoredAssetFields {
		if value, ok := req[field]; ok && value != nil {
			return fmt.Errorf("decide takes image and images; it does not take %s", field)
		}
	}
	images := req.assets("images")
	count := len(images)
	if _, ok := req.asset("image"); ok {
		count++
	}
	if count > irisDecideMaxImages {
		return fmt.Errorf("decide takes at most %d images", irisDecideMaxImages)
	}
	if raw, ok := req["images"].([]any); ok && len(raw) != len(images) {
		return fmt.Errorf("images must be uploaded assets")
	}
	context := req.decideContext()
	if count == 0 && context == "" {
		return fmt.Errorf("decide needs images or context")
	}
	if len([]rune(context)) > irisDecideMaxContext {
		return fmt.Errorf("context is too long")
	}
	_, err := req.decideQuestions()
	return err
}

// decideImageRefs is `image` then `images`, the pictures a decide job reads.
func (req irisGenerateRequest) decideImageRefs() []irisAssetRef {
	var refs []irisAssetRef
	if ref, ok := req.asset("image"); ok {
		refs = append(refs, ref)
	}
	return append(refs, req.assets("images")...)
}

// checkDecideImageSizes stats a decide job's images before any is read, and
// refuses one over irisDecideMaxImageBytes or all of them over
// irisDecideMaxTotalBytes.
func (api *irisGenerationAPI) checkDecideImageSizes(ctx context.Context, job irisJobRecord) error {
	var total int64
	for i, ref := range job.Request.decideImageRefs() {
		size, err := api.refSize(ctx, job.OrgID, ref)
		if err != nil {
			return err
		}
		if size > irisDecideMaxImageBytes {
			return fmt.Errorf("decide image %d is %d MB; images take at most %d MB each", i+1, (size+(1<<20)-1)>>20, irisDecideMaxImageBytes>>20)
		}
		total += size
		if total > irisDecideMaxTotalBytes {
			return fmt.Errorf("decide images take at most %d MB together", irisDecideMaxTotalBytes>>20)
		}
	}
	return nil
}

// decideContext is `context`: a string, or JSON the client sends as an object.
func (req irisGenerateRequest) decideContext() string {
	switch value := req["context"].(type) {
	case string:
		return strings.TrimSpace(value)
	case nil:
		return ""
	default:
		return strings.TrimSpace(string(mustJSON(value)))
	}
}

// encodeIrisDecideQuestions turns the client's questions into decision questions.
func encodeIrisDecideQuestions(questions map[string]irisDecideQuestion) map[string]aisdk.Question {
	out := make(map[string]aisdk.Question, len(questions))
	for id, question := range questions {
		switch question.Type {
		case aisdk.QuestionChoice:
			options := make(map[string]any, len(question.Options))
			for _, option := range question.Options {
				options[option] = option
			}
			out[id] = aisdk.ChoiceQuestion(question.Prompt, options)
		case aisdk.QuestionScore:
			levels := make([]any, len(question.Levels))
			for i, level := range question.Levels {
				levels[i] = level
			}
			out[id] = aisdk.ScoreQuestion(question.Prompt, levels)
		default:
			out[id] = aisdk.BooleanQuestion(question.Prompt, nil)
		}
	}
	return out
}

// irisDecideState is the context, then each image labelled "Image N", so a
// question can point at an image by its number.
func irisDecideState(context string, images []irisProviderInput) []aisdk.StatePart {
	parts := make([]aisdk.StatePart, 0, 1+2*len(images))
	if context != "" {
		parts = append(parts, aisdk.TextPart(context))
	}
	for i, image := range images {
		mediaType := defaultType(image.ContentType, "image/png")
		parts = append(parts,
			aisdk.TextPart(fmt.Sprintf("Image %d:", i+1)),
			aisdk.FilePart(mediaType, image.Bytes).WithFilename(fmt.Sprintf("image-%d.%s", i+1, irisImageExt(mediaType))),
		)
	}
	return parts
}

func irisImageExt(mediaType string) string {
	switch mediaType {
	case "image/jpeg":
		return "jpg"
	case "image/webp":
		return "webp"
	default:
		return "png"
	}
}

// irisDecideAnswer is one answer in decision.json.
type irisDecideAnswer struct {
	Type          aisdk.QuestionType `json:"type"`
	Refused       bool               `json:"refused,omitempty"`
	Probability   *float64           `json:"probability,omitempty"`
	Choice        string             `json:"choice,omitempty"`
	Score         *float64           `json:"score,omitempty"`
	Probabilities map[string]float64 `json:"probabilities,omitempty"`
}

type irisDecideOutput struct {
	Model   string                      `json:"model"`
	Answers map[string]irisDecideAnswer `json:"answers"`
	Usage   irisTokenUsage              `json:"usage"`
}

var (
	irisDecisionClientOnce sync.Once
	irisDecisionClient     *aisdk.Client
	irisDecisionClientErr  error
)

// decisionClient is the AI Gateway decision client, on the provider's key.
func (p *irisGatewayProvider) decisionClient() (*aisdk.Client, error) {
	if p.decide != nil {
		return p.decide, nil
	}
	irisDecisionClientOnce.Do(func() {
		opts := []aisdk.Option{aisdk.WithAPIKey(p.apiKey)}
		if baseURL := strings.TrimSpace(os.Getenv("AI_GATEWAY_EVALUATE_BASE_URL")); baseURL != "" {
			opts = append(opts, aisdk.WithBaseURL(baseURL))
		}
		irisDecisionClient, irisDecisionClientErr = aisdk.NewClient(opts...)
	})
	return irisDecisionClient, irisDecisionClientErr
}

func (p *irisGatewayProvider) decideTool(ctx context.Context, req irisProviderRequest) ([]irisProviderOutput, error) {
	questions, err := req.Fields.decideQuestions()
	if err != nil {
		return nil, err
	}
	output, err := p.runDecision(ctx, irisEnvOr("IRIS_DECISION_MODEL", req.Model.GatewayID), irisDecideState(req.Fields.decideContext(), inputsByRole(req.Inputs, "image")), questions)
	if err != nil {
		return nil, err
	}
	return []irisProviderOutput{{
		Bytes:       mustJSON(output),
		Filename:    "decision.json",
		ContentType: "application/json",
		Usage:       []irisTokenUsage{output.Usage},
	}}, nil
}

// runDecision asks `questions` about `state` with zero data retention.
func (p *irisGatewayProvider) runDecision(ctx context.Context, model string, state []aisdk.StatePart, questions map[string]irisDecideQuestion) (irisDecideOutput, error) {
	client, err := p.decisionClient()
	if err != nil {
		return irisDecideOutput{}, err
	}
	result, err := client.ExperimentalDecide(ctx, aisdk.DecideRequest{
		Model:     model,
		State:     state,
		Questions: encodeIrisDecideQuestions(questions),
		ProviderOptions: map[string]any{
			"gateway": map[string]any{"zeroDataRetention": true},
		},
	})
	if err != nil {
		return irisDecideOutput{}, err
	}
	output := irisDecideOutput{
		Model:   irisFirstNonEmpty(result.Response.ModelID, model),
		Answers: make(map[string]irisDecideAnswer, len(result.Answers)),
	}
	for id, answer := range result.Answers {
		output.Answers[id] = irisDecideAnswer{
			Type:          answer.Type,
			Refused:       answer.Refused(),
			Probability:   answer.Probability,
			Choice:        answer.Choice,
			Score:         answer.Score,
			Probabilities: answer.Probabilities,
		}
	}
	output.Usage = irisTokenUsage{Model: output.Model}
	if result.Usage.InputTokens != nil {
		output.Usage.InputTokens = *result.Usage.InputTokens
	}
	if result.Usage.OutputTokens != nil {
		output.Usage.OutputTokens = *result.Usage.OutputTokens
	}
	return output, nil
}

// irisDecider runs decision questions; *irisGatewayProvider is one.
type irisDecider interface {
	runDecision(ctx context.Context, model string, state []aisdk.StatePart, questions map[string]irisDecideQuestion) (irisDecideOutput, error)
}

// irisFrameTextGateThreshold is the has-text probability under which a frame
// is taken to have no text and skips the vision read.
const irisFrameTextGateThreshold = 0.2

// irisFrameTextGateOn reports whether `name` turns the has-text gate on.
func irisFrameTextGateOn(name string) bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(name))) {
	case "1", "true", "on", "yes":
		return true
	default:
		return false
	}
}

// irisFrameHasTextQuestion asks whether a frame carries any text worth reading.
var irisFrameHasTextQuestion = irisDecideQuestion{
	Type:   aisdk.QuestionBoolean,
	Prompt: "Is there any visible text in Image 1: burned-in captions, titles, graphics text, logos with words, prices or legal lines? Ignore text too small or blurred to read.",
}

// irisFrameHasText asks the decision model whether `frame` has text. ok is
// false when the gate could not decide, and the caller reads the frame anyway.
func irisFrameHasText(ctx context.Context, decider irisDecider, frame irisProviderInput) (hasText bool, output irisDecideOutput, ok bool) {
	if decider == nil {
		return true, irisDecideOutput{}, false
	}
	output, err := decider.runDecision(ctx, irisEnvOr("IRIS_DECISION_MODEL", aisdk.GeminiDecisionModelID), irisDecideState("", []irisProviderInput{frame}), map[string]irisDecideQuestion{"has_text": irisFrameHasTextQuestion})
	if err != nil {
		return true, irisDecideOutput{}, false
	}
	answer, found := output.Answers["has_text"]
	if !found || answer.Refused || answer.Probability == nil {
		return true, output, false
	}
	return *answer.Probability >= irisFrameTextGateThreshold, output, true
}
