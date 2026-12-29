package translator

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/openai/openai-go/v4"
	"github.com/openai/openai-go/v4/option"
)

func translateWithOpenAICompatibleClient(ctx context.Context, providerName string, req Request, opts ...option.RequestOption) (string, error) {
	client := newOpenAIClient(opts...)

	resp, err := client.Chat.Completions.New(ctx, openai.ChatCompletionNewParams{
		Messages: []openai.ChatCompletionMessageParamUnion{
			openai.SystemMessage(req.SystemPrompt),
			openai.UserMessage(req.UserPrompt),
		},
		Model: openai.ChatModel(strings.TrimSpace(req.Model)),
	})
	if err != nil {
		return "", fmt.Errorf("%s generate text: %w", providerName, withUpstreamAPIMessage(err))
	}

	if resp != nil {
		info := ResponseInfo{Model: resp.Model}
		if len(resp.Choices) > 0 {
			info.StopReason = resp.Choices[0].FinishReason
		}
		setResponseInfo(ctx, info)
	}
	// An empty answer costs tokens too, so they are counted before it is refused.
	if usage, ok := usageFromGenerateTextResponse(resp); ok {
		SetUsage(ctx, usage)
	}
	output, err := responseText(resp)
	if err != nil {
		return "", fmt.Errorf("%s response: %w", providerName, err)
	}

	return output, nil
}

func editImageWithOpenAICompatibleClient(ctx context.Context, providerName string, req ImageEditRequest, opts ...option.RequestOption) ([]byte, error) {
	client := newOpenAIClient(opts...)

	resp, err := client.Images.Edit(ctx, openai.ImageEditParams{
		Image: openai.ImageEditParamsImageUnion{
			OfFile: imageUploadReader(req.SourceImage, req.SourceFilename, req.SourceMIMEType),
		},
		Prompt:       req.Prompt,
		Model:        openai.ImageModel(strings.TrimSpace(req.Model)),
		N:            openai.Int(1),
		OutputFormat: openai.ImageEditParamsOutputFormat(strings.ToLower(strings.TrimSpace(req.OutputFormat))),
	})
	if err != nil {
		return nil, fmt.Errorf("%s edit image: %w", providerName, withUpstreamAPIMessage(err))
	}
	if resp == nil || len(resp.Data) == 0 {
		return nil, fmt.Errorf("%s image response: no image returned", providerName)
	}
	encoded := strings.TrimSpace(resp.Data[0].B64JSON)
	if encoded == "" {
		return nil, fmt.Errorf("%s image response: empty base64 image", providerName)
	}
	content, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, fmt.Errorf("%s image response: decode base64 image: %w", providerName, err)
	}
	if len(content) == 0 {
		return nil, fmt.Errorf("%s image response: empty decoded image", providerName)
	}

	if usage, ok := usageFromImagesResponse(resp); ok {
		SetUsage(ctx, usage)
	}

	return content, nil
}

type namedImageReader struct {
	*bytes.Reader
	filename    string
	contentType string
}

func imageUploadReader(content []byte, filename, contentType string) io.Reader {
	filename = strings.TrimSpace(filename)
	if filename == "" {
		filename = "source-image"
	}
	contentType = strings.TrimSpace(contentType)
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	return namedImageReader{
		Reader:      bytes.NewReader(content),
		filename:    filename,
		contentType: contentType,
	}
}

func (r namedImageReader) Filename() string {
	return r.filename
}

func (r namedImageReader) ContentType() string {
	return r.contentType
}

func usageFromGenerateTextResponse(resp *openai.ChatCompletion) (Usage, bool) {
	if resp == nil {
		return Usage{}, false
	}

	usage := NormalizeUsage(Usage{
		InputTokens:              int(resp.Usage.PromptTokens),
		OutputTokens:             int(resp.Usage.CompletionTokens),
		TotalTokens:              int(resp.Usage.TotalTokens),
		CachedInputTokens:        int(resp.Usage.PromptTokensDetails.CachedTokens),
		AudioInputTokens:         int(resp.Usage.PromptTokensDetails.AudioTokens),
		ReasoningTokens:          int(resp.Usage.CompletionTokensDetails.ReasoningTokens),
		AudioOutputTokens:        int(resp.Usage.CompletionTokensDetails.AudioTokens),
		AcceptedPredictionTokens: int(resp.Usage.CompletionTokensDetails.AcceptedPredictionTokens),
		RejectedPredictionTokens: int(resp.Usage.CompletionTokensDetails.RejectedPredictionTokens),
		RawProviderUsage:         rawProviderUsage(resp.Usage.RawJSON()),
	}, UsageTotalFallbackInputOutput)
	if !UsageHasValues(usage) {
		return Usage{}, false
	}

	return usage, true
}

func usageFromImagesResponse(resp *openai.ImagesResponse) (Usage, bool) {
	if resp == nil {
		return Usage{}, false
	}
	usage := NormalizeUsage(Usage{
		InputTokens:       int(resp.Usage.InputTokens),
		OutputTokens:      int(resp.Usage.OutputTokens),
		TotalTokens:       int(resp.Usage.TotalTokens),
		TextInputTokens:   int(resp.Usage.InputTokensDetails.TextTokens),
		ImageInputTokens:  int(resp.Usage.InputTokensDetails.ImageTokens),
		TextOutputTokens:  int(resp.Usage.OutputTokensDetails.TextTokens),
		ImageOutputTokens: int(resp.Usage.OutputTokensDetails.ImageTokens),
		RawProviderUsage:  rawProviderUsage(resp.Usage.RawJSON()),
	}, UsageTotalFallbackInputOutput)
	if !UsageHasValues(usage) {
		return Usage{}, false
	}
	return usage, true
}

// openai-go 3.71 keeps Error() to the HTTP status so logs do not include
// request URLs. Callers still need the provider message (invalid key, unknown
// model, rate limit) that the previous client included in the error string.
func withUpstreamAPIMessage(err error) error {
	var apiErr *openai.Error
	if !errors.As(err, &apiErr) {
		return err
	}
	message := strings.TrimSpace(apiErr.Message)
	if message == "" {
		return err
	}
	return fmt.Errorf("%w: %s", err, message)
}

func rawProviderUsage(raw string) json.RawMessage {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	return json.RawMessage(raw)
}
