package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"hash/crc32"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func irisTestPNG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			img.Set(x, y, color.RGBA{uint8(x), uint8(y), 128, 255})
		}
	}
	var buf bytes.Buffer
	require.NoError(t, png.Encode(&buf, img))
	return buf.Bytes()
}

func irisTestGateway(t *testing.T, handler http.HandlerFunc) *irisGatewayProvider {
	t.Helper()
	server := httptest.NewTLSServer(handler)
	t.Cleanup(server.Close)
	return &irisGatewayProvider{baseURL: server.URL, apiKey: "test-key", httpClient: server.Client()}
}

func TestNanoBanana3IsTheDefaultImageModel(t *testing.T) {
	model, ok := irisModelByID("nano-banana-3")
	require.True(t, ok)
	require.Equal(t, irisKindImage, model.Kind)
	require.Equal(t, "google/gemini-nano-banana-3", model.GatewayID)
	require.Equal(t, "openai/gpt-image-2.6-sunburst", model.FallbackGatewayID)
	require.True(t, irisGatewayImageUsesChat(model.GatewayID))
	require.True(t, irisModelUsesOpenAI(model))
	require.Equal(t, "nano-banana-3", irisModels()[0].ID)
}

func TestNanoBanana3FallsBackToGPTImage(t *testing.T) {
	var paths []string
	var gptModel string
	provider := irisTestGateway(t, func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		if r.URL.Path == "/chat/completions" {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"error":"overloaded"}`))
			return
		}
		var payload map[string]any
		require.NoError(t, json.NewDecoder(r.Body).Decode(&payload))
		gptModel, _ = payload["model"].(string)
		_, _ = w.Write([]byte(`{"data":[{"b64_json":"aW1n"}]}`))
	})
	model, _ := irisModelByID("nano-banana-3")
	outputs, err := provider.Generate(t.Context(), irisProviderRequest{Model: model, Prompt: "a cat"})
	require.NoError(t, err)
	require.Equal(t, []string{"/chat/completions", "/images/generations"}, paths)
	require.Equal(t, "openai/gpt-image-2.6-sunburst", gptModel)
	require.Equal(t, "openai/gpt-image-2.6-sunburst", outputs[0].ServedModel)
	require.True(t, outputs[0].FellBack)
}

func TestNanoBanana3RefusalFallsBack(t *testing.T) {
	var paths []string
	provider := irisTestGateway(t, func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		if r.URL.Path == "/chat/completions" {
			_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"I can't make that image."}}]}`))
			return
		}
		_, _ = w.Write([]byte(`{"data":[{"b64_json":"aW1n"}]}`))
	})
	model, _ := irisModelByID("nano-banana-3")
	outputs, err := provider.Generate(t.Context(), irisProviderRequest{Model: model, Prompt: "a cat"})
	require.NoError(t, err)
	require.Len(t, paths, 2)
	require.True(t, outputs[0].FellBack)
}

func TestNanoBanana3BadRequestDoesNotFallBack(t *testing.T) {
	calls := 0
	provider := irisTestGateway(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":"invalid aspect ratio"}`))
	})
	model, _ := irisModelByID("nano-banana-3")
	_, err := provider.Generate(t.Context(), irisProviderRequest{Model: model, Prompt: "a cat"})
	require.ErrorContains(t, err, "invalid aspect ratio")
	require.Equal(t, 1, calls)
}

func TestNanoBanana3SuccessRecordsServedModel(t *testing.T) {
	var payload map[string]any
	provider := irisTestGateway(t, func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, json.NewDecoder(r.Body).Decode(&payload))
		_, _ = w.Write([]byte(`{"choices":[{"message":{"images":[{"image_url":{"url":"data:image/png;base64,aW1n"}}]}}]}`))
	})
	model, _ := irisModelByID("nano-banana-3")
	outputs, err := provider.Generate(t.Context(), irisProviderRequest{Model: model, Prompt: "a cat", AspectRatio: "16:9", Resolution: "2K"})
	require.NoError(t, err)
	require.Equal(t, "google/gemini-nano-banana-3", outputs[0].ServedModel)
	require.False(t, outputs[0].FellBack)
	options, _ := payload["providerOptions"].(map[string]any)
	google, _ := options["google"].(map[string]any)
	require.Equal(t, map[string]any{"aspectRatio": "16:9", "imageSize": "2K"}, google["imageConfig"])
}

func TestOlderNanoBananaGetsNoImageConfig(t *testing.T) {
	var payload map[string]any
	provider := irisTestGateway(t, func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, json.NewDecoder(r.Body).Decode(&payload))
		_, _ = w.Write([]byte(`{"choices":[{"message":{"images":[{"image_url":{"url":"data:image/png;base64,aW1n"}}]}}]}`))
	})
	model, _ := irisModelByID("nano-banana-pro")
	_, err := provider.Generate(t.Context(), irisProviderRequest{Model: model, Prompt: "a cat", AspectRatio: "16:9"})
	require.NoError(t, err)
	require.NotContains(t, payload, "providerOptions")
}

func TestIrisImageErrorFallsBack(t *testing.T) {
	require.True(t, irisImageErrorFallsBack(&irisGatewayError{Status: 503}))
	require.True(t, irisImageErrorFallsBack(&irisGatewayError{Status: 429}))
	require.True(t, irisImageErrorFallsBack(&irisGatewayError{Status: 404}))
	require.True(t, irisImageErrorFallsBack(&irisGatewayError{Status: 400, Body: "blocked by safety filters"}))
	require.True(t, irisImageErrorFallsBack(&irisNoImageError{}))
	require.True(t, irisImageErrorFallsBack(errors.New("connection reset")))
	require.False(t, irisImageErrorFallsBack(&irisGatewayError{Status: 400, Body: "bad size"}))
	require.False(t, irisImageErrorFallsBack(&irisGatewayError{Status: 401}))
	require.False(t, irisImageErrorFallsBack(context.Canceled))
	require.False(t, irisImageErrorFallsBack(nil))
}

func TestIrisComposeImagePrompt(t *testing.T) {
	require.Equal(t, "Put Image 1 in Image 2's kitchen", irisComposeImagePrompt("Put @Image1 in @Image2's kitchen", nil, nil, nil))

	prompt := irisComposeImagePrompt("Turn her head to camera", []string{"the founder", "", "the bedroom"}, []string{"#1A2B3C"}, []string{"Add a red scarf"})
	require.Contains(t, prompt, "This continues an edit. Image 1 is the current result.")
	require.Contains(t, prompt, "1. Add a red scarf")
	require.Contains(t, prompt, "Image 1 is the founder.")
	require.NotContains(t, prompt, "Image 2 is")
	require.Contains(t, prompt, "Image 3 is the bedroom.")
	require.Contains(t, prompt, "Instruction: Turn her head to camera")
	require.True(t, strings.HasSuffix(prompt, "#1A2B3C."))
}

func TestValidateIrisImageConsistency(t *testing.T) {
	ref := map[string]any{"kind": "asset", "id": strings.Repeat("a", 64)}
	valid := func(req irisGenerateRequest) error {
		_, err := validateIrisGenerateRequest(req)
		return err
	}
	require.NoError(t, valid(irisGenerateRequest{
		"model": "nano-banana-3", "prompt": "x", "images": []any{ref, ref},
		"labels": []any{"the founder", "the set"}, "palette": []any{"#1a2b3c"}, "matchSize": true,
	}))
	require.ErrorContains(t, valid(irisGenerateRequest{"model": "nano-banana-3", "prompt": "x", "images": []any{ref}, "labels": []any{"a", "b"}}), "more entries")
	require.ErrorContains(t, valid(irisGenerateRequest{"model": "nano-banana-3", "prompt": "x", "palette": []any{"red"}}), "HEX")
	require.ErrorContains(t, valid(irisGenerateRequest{"model": "nano-banana-3", "prompt": "x", "matchSize": true}), "matchSize needs an image")
	require.ErrorContains(t, valid(irisGenerateRequest{"model": "nano-banana-3", "prompt": "x", "matchSize": "yes", "images": []any{ref}}), "true or false")
	require.ErrorContains(t, valid(irisGenerateRequest{"model": "veo-3.1", "prompt": "x", "palette": []any{"#000000"}}), "takes no palette")
	require.NoError(t, valid(irisGenerateRequest{"model": "nano-banana-3", "prompt": "x", "parentJobId": "job_1", "matchSize": true}))

	// image-edit continues from a parent instead of an image, never both.
	require.NoError(t, valid(irisGenerateRequest{"model": "image-edit", "prompt": "x", "parentJobId": "job_1"}))
	require.ErrorContains(t, valid(irisGenerateRequest{"model": "image-edit", "prompt": "x", "image": ref, "parentJobId": "job_1"}), "not both")
	require.ErrorContains(t, valid(irisGenerateRequest{"model": "image-edit", "prompt": "x"}), "image is required")

	refs := make([]any, irisNanoBanana3MaxReferences)
	for i := range refs {
		refs[i] = ref
	}
	require.NoError(t, valid(irisGenerateRequest{"model": "nano-banana-3", "prompt": "x", "images": refs}))
	require.ErrorContains(t, valid(irisGenerateRequest{"model": "nano-banana-3", "prompt": "x", "images": refs, "parentJobId": "job_1"}), "parent job's image included")
}

func TestIrisNearestAspect(t *testing.T) {
	require.Equal(t, "16:9", irisNearestAspect(1920, 1080))
	require.Equal(t, "9:16", irisNearestAspect(1080, 1920))
	require.Equal(t, "1:1", irisNearestAspect(1000, 1010))
	require.Equal(t, "21:9", irisNearestAspect(2560, 1080))
	require.Equal(t, "", irisNearestAspect(0, 10))
}

func TestIrisMatchOutputsToFirstImage(t *testing.T) {
	frame := irisTestPNG(t, 64, 36)
	outputs := []irisProviderOutput{{Bytes: irisTestPNG(t, 100, 100), Filename: "image.png", ContentType: "image/png"}}
	tw, th, err := irisMatchSizeTarget([]irisProviderInput{{Role: "image", Bytes: frame, ContentType: "image/png"}})
	require.NoError(t, err)
	matched, err := irisMatchOutputsToSize(outputs, tw, th)
	require.NoError(t, err)
	w, h, ok := irisImageDimensions(matched[0].Bytes)
	require.True(t, ok)
	require.Equal(t, []int{64, 36}, []int{w, h})

	var buf bytes.Buffer
	require.NoError(t, jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 50, 80)), nil))
	data, contentType, err := irisMatchImageSize(buf.Bytes(), 30, 40)
	require.NoError(t, err)
	require.Equal(t, "image/jpeg", contentType)
	w, h, _ = irisImageDimensions(data)
	require.Equal(t, []int{30, 40}, []int{w, h})
	require.Equal(t, "image.jpg", irisReplaceExt("image.png", "image/jpeg"))
}

func TestIrisJobModelBillsTheServedModel(t *testing.T) {
	job := irisJobRecord{ID: "job_1", Model: "nano-banana-3", OrgID: "org_1", ServedModel: "openai/gpt-image-2.6-sunburst"}
	req, ok := irisSyntheticCredit(job, irisCreditConfig{})
	require.True(t, ok)
	require.Equal(t, "openai/gpt-image-2.6-sunburst", req.ModelID)

	job.ServedModel = ""
	req, ok = irisSyntheticCredit(job, irisCreditConfig{})
	require.True(t, ok)
	require.Equal(t, "google/gemini-nano-banana-3", req.ModelID)
}

func TestIrisNextEditHistoryKeepsTheNewest(t *testing.T) {
	parent := irisJobRecord{Request: irisGenerateRequest{"prompt": "Move @Image2 left"}}
	for i := range irisMaxEditHistory {
		parent.EditHistory = append(parent.EditHistory, strings.Repeat("x", i+1))
	}
	history := irisNextEditHistory(parent)
	require.Len(t, history, irisMaxEditHistory)
	require.Equal(t, "Move Image 2 left", history[len(history)-1])
	require.Equal(t, "xx", history[0])
}

func TestIrisGenerationContinuesAnEditAndMatchesSize(t *testing.T) {
	result := irisTestPNG(t, 120, 120)
	provider := &stubIrisProvider{outputs: []irisProviderOutput{{
		Bytes: result, Filename: "image.png", ContentType: "image/png",
		ServedModel: "google/gemini-nano-banana-3",
	}}}
	api := newIrisGenerationFixture(t, provider)

	frame := irisTestPNG(t, 96, 54)
	sum := sha256.Sum256(frame)
	sha := hex.EncodeToString(sum[:])
	require.NoError(t, api.putBytes(t.Context(), irisUploadKey("org_local", sha), "image/png", frame))

	rec := irisRequest(api, http.MethodPost, irisTestPath+"/generate", map[string]any{
		"idempotencyKey": "first",
		"request": map[string]any{
			"model": "nano-banana-3", "prompt": "Give @Image1 a red scarf",
			"images":    []any{map[string]any{"kind": "asset", "id": sha}},
			"labels":    []any{"the founder"},
			"matchSize": true,
		},
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var first irisJobRecord
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &first))
	require.Equal(t, "Reference images:\nImage 1 is the founder.\n\nInstruction: Give Image 1 a red scarf", provider.last.Prompt)
	require.Equal(t, "16:9", provider.last.AspectRatio)

	done, err := api.loadJob(t.Context(), "org_local", first.ID)
	require.NoError(t, err)
	require.Equal(t, "succeeded", done.Status)
	require.Equal(t, "google/gemini-nano-banana-3", done.ServedModel)
	stored, _, err := api.getBytes(t.Context(), done.OutputKeys[0])
	require.NoError(t, err)
	w, h, _ := irisImageDimensions(stored)
	require.Equal(t, []int{96, 54}, []int{w, h})

	rec = irisRequest(api, http.MethodPost, irisTestPath+"/generate", map[string]any{
		"idempotencyKey": "second",
		"request": map[string]any{
			"model": "image-edit", "prompt": "Now turn her to camera", "parentJobId": first.ID,
		},
	})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var second irisJobRecord
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &second))
	require.Equal(t, first.ID, second.ParentJobID)
	require.Contains(t, provider.last.Prompt, "1. Give Image 1 a red scarf")
	require.Contains(t, provider.last.Prompt, "Instruction: Now turn her to camera")
	parentImage, ok := firstInput(provider.last.Inputs, "image")
	require.True(t, ok)
	require.Equal(t, stored, parentImage.Bytes)

	rec = irisRequest(api, http.MethodPost, irisTestPath+"/generate", map[string]any{
		"idempotencyKey": "third",
		"request":        map[string]any{"model": "image-edit", "prompt": "x", "parentJobId": "job_missing"},
	})
	require.Equal(t, http.StatusBadRequest, rec.Code)
	require.Contains(t, rec.Body.String(), "job not found")
}

// irisTestPNGHeader is a PNG whose header says w×h: enough for the size
// check, without allocating the pixels.
func irisTestPNGHeader(t *testing.T, w, h int) []byte {
	t.Helper()
	data := irisTestPNG(t, 1, 1)
	// The signature is 8 bytes, then IHDR: length (4), type (4), data (13), CRC (4).
	binary.BigEndian.PutUint32(data[16:20], uint32(w))
	binary.BigEndian.PutUint32(data[20:24], uint32(h))
	binary.BigEndian.PutUint32(data[29:33], crc32.ChecksumIEEE(data[12:29]))
	return data
}

func TestIrisMatchSizeTarget(t *testing.T) {
	inputs := func(data []byte) []irisProviderInput {
		return []irisProviderInput{{Role: "image", Bytes: data, ContentType: "image/png"}}
	}
	w, h, err := irisMatchSizeTarget(inputs(irisTestPNGHeader(t, 7680, 4320)))
	require.NoError(t, err)
	require.Equal(t, []int{7680, 4320}, []int{w, h})

	_, _, err = irisMatchSizeTarget(inputs(irisTestPNGHeader(t, 12000, 6000)))
	require.ErrorContains(t, err, "12000x6000")
	_, _, err = irisMatchSizeTarget(inputs([]byte("not an image")))
	require.ErrorContains(t, err, "could not read the size")
	_, _, err = irisMatchSizeTarget(nil)
	require.ErrorContains(t, err, "needs an image")
}

// A first image matchSize can't use fails the job before the paid generation
// runs, so nothing is generated without being billed (HL-1029).
func TestIrisGenerationRefusesMatchSizeBeforeGenerating(t *testing.T) {
	// Tests register the GIF decoder; the service does not, so a TIFF header
	// stands in for an image the service can't read.
	for name, first := range map[string][]byte{
		"panorama":   irisTestPNGHeader(t, 12000, 6000),
		"unreadable": []byte("II*\x00not decodable"),
	} {
		t.Run(name, func(t *testing.T) {
			provider := &stubIrisProvider{outputs: []irisProviderOutput{{
				Bytes: irisTestPNG(t, 8, 8), Filename: "image.png", ContentType: "image/png",
			}}}
			api := newIrisGenerationFixture(t, provider)
			sum := sha256.Sum256(first)
			sha := hex.EncodeToString(sum[:])
			require.NoError(t, api.putBytes(t.Context(), irisUploadKey("org_local", sha), "image/png", first))

			rec := irisRequest(api, http.MethodPost, irisTestPath+"/generate", map[string]any{
				"idempotencyKey": "match-" + name,
				"request": map[string]any{
					"model": "nano-banana-3", "prompt": "x", "count": 4,
					"images":    []any{map[string]any{"kind": "asset", "id": sha}},
					"matchSize": true,
				},
			})
			require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
			var job irisJobRecord
			require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &job))

			done, err := api.loadJob(t.Context(), "org_local", job.ID)
			require.NoError(t, err)
			require.Equal(t, "failed", done.Status)
			require.NotNil(t, done.Error)
			require.Equal(t, "INVALID_INPUT", done.Error.Code)
			require.Zero(t, provider.calls)
		})
	}
}
