package main

// Consistency controls for image jobs: what keeps a character, a set and a
// palette the same from one keyframe to the next, so the frames a video model
// starts and ends on match.
//
//   - labels name each reference image ("Image 1 is the founder"), so a
//     model with several people in its references knows which is which.
//   - palette pins exact HEX colours (wardrobe, brand, props).
//   - matchSize makes the output exactly the size of the first image, so a
//     grabbed frame that was edited can go back in as a startFrame or
//     endFrame without a jump at the cut.
//   - parentJobId continues from an earlier job's result: its image is the
//     one edited and its instructions are carried forward.
//
// Nano Banana 3 runs first; a failure that GPT Image may not share reruns the
// job on GPT Image, and the job records which model served it.

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"log/slog"
	"math"
	"net/http"
	"regexp"
	"strings"

	xdraw "golang.org/x/image/draw"
	"golang.org/x/image/webp"
)

const (
	// defaultIrisImageEditModel is the default image model and the first
	// model image-edit and image-localise try.
	defaultIrisImageEditModel = "google/gemini-nano-banana-3"
	// irisNanoBanana3MaxReferences bounds `images` on Nano Banana 3, as on
	// the Nano Banana models before it.
	irisNanoBanana3MaxReferences = 14
	irisMaxImageLabel            = 200
	irisMaxPaletteColors         = 12
	// irisMaxEditHistory is how many earlier instructions a continued edit
	// carries forward, newest kept.
	irisMaxEditHistory = 8
	// irisMaxMatchPixels bounds the size matchSize scales an output to: 8K
	// UHD, about 33 megapixels, so one upscaled output stays near 130 MB of
	// RGBA. A first image past it is refused before anything is generated.
	irisMaxMatchPixels = 7680 * 4320
)

var irisHexColor = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)

// irisImageConsistencyModel reports whether a model takes the consistency
// fields: every image model, and image-edit.
func irisImageConsistencyModel(model irisModelInfo) bool {
	return model.Kind == irisKindImage || model.ID == "image-edit"
}

func (req irisGenerateRequest) imageLabels() []string {
	raw, ok := req["labels"].([]any)
	if !ok {
		return nil
	}
	labels := make([]string, 0, len(raw))
	for _, item := range raw {
		label, _ := item.(string)
		labels = append(labels, strings.TrimSpace(label))
	}
	return labels
}

func (req irisGenerateRequest) palette() []string {
	raw, ok := req["palette"].([]any)
	if !ok {
		return nil
	}
	colors := make([]string, 0, len(raw))
	for _, item := range raw {
		color, _ := item.(string)
		colors = append(colors, strings.ToUpper(strings.TrimSpace(color)))
	}
	return colors
}

func (req irisGenerateRequest) matchSize() bool {
	return req.boolField("matchSize")
}

func (req irisGenerateRequest) parentJobID() string {
	return req.stringField("parentJobId")
}

// irisImageRefCount is how many images a request numbers Image 1, Image 2, …:
// the edited image first on image-edit, then the references.
func irisImageRefCount(req irisGenerateRequest, model irisModelInfo) int {
	n := len(req.assets("images"))
	if model.ID == "image-edit" {
		if _, ok := req.asset("image"); ok || req.parentJobID() != "" {
			n++
		}
	} else if req.parentJobID() != "" {
		n++
	}
	return n
}

// validateIrisImageConsistency checks the consistency fields on the models
// that take them, and refuses them on the rest.
func validateIrisImageConsistency(req irisGenerateRequest, model irisModelInfo) error {
	fields := []string{"labels", "palette", "matchSize", "parentJobId"}
	if !irisImageConsistencyModel(model) {
		for _, field := range fields {
			if _, ok := req[field]; ok {
				return fmt.Errorf("%s takes no %s", model.ID, field)
			}
		}
		return nil
	}
	if value, ok := req["labels"]; ok {
		if _, ok := value.([]any); !ok {
			return fmt.Errorf("labels must be a list of strings, one per image")
		}
		labels := req.imageLabels()
		if len(labels) > irisImageRefCount(req, model) {
			return fmt.Errorf("labels has more entries than there are images")
		}
		for i, label := range labels {
			if len([]rune(label)) > irisMaxImageLabel {
				return fmt.Errorf("labels[%d] is longer than %d characters", i, irisMaxImageLabel)
			}
		}
	}
	if value, ok := req["palette"]; ok {
		if _, ok := value.([]any); !ok {
			return fmt.Errorf("palette must be a list of HEX colours like #1A2B3C")
		}
		colors := req.palette()
		if len(colors) > irisMaxPaletteColors {
			return fmt.Errorf("palette takes at most %d colours", irisMaxPaletteColors)
		}
		for i, color := range colors {
			if !irisHexColor.MatchString(color) {
				return fmt.Errorf("palette[%d] must be a HEX colour like #1A2B3C", i)
			}
		}
	}
	if value, ok := req["matchSize"]; ok {
		if _, ok := value.(bool); !ok {
			return fmt.Errorf("matchSize must be true or false")
		}
		if req.matchSize() && irisImageRefCount(req, model) == 0 {
			return fmt.Errorf("matchSize needs an image to match: give images (or parentJobId)")
		}
	}
	if value, ok := req["parentJobId"]; ok {
		if id, _ := value.(string); strings.TrimSpace(id) == "" {
			return fmt.Errorf("parentJobId must be the id of an earlier image job")
		}
		if model.MaxReferences > 0 && len(req.assets("images"))+1 > model.MaxReferences {
			return fmt.Errorf("%s takes at most %d images, the parent job's image included", model.ID, model.MaxReferences)
		}
	}
	return nil
}

// irisPromptImageRefs rewrites `@Image1` as `Image 1`, the way image prompts
// and the labelled parts name reference images.
func irisPromptImageRefs(prompt string) string {
	return irisPromptImageRef.ReplaceAllString(prompt, "Image $1")
}

// irisComposeImagePrompt is the prompt an image job sends: the request's
// prompt with its references named, its earlier instructions when it
// continues an edit, its labels and its palette.
func irisComposeImagePrompt(prompt string, labels, palette, history []string) string {
	prompt = irisPromptImageRefs(strings.TrimSpace(prompt))
	var sections []string
	if len(history) > 0 {
		var b strings.Builder
		b.WriteString("This continues an edit. Image 1 is the current result. Earlier instructions, oldest first:\n")
		for i, step := range history {
			fmt.Fprintf(&b, "%d. %s\n", i+1, strings.TrimSpace(step))
		}
		b.WriteString("Keep everything they established (people, faces, wardrobe, set, light, framing) unless the new instruction changes it.")
		sections = append(sections, b.String())
	}
	if named := irisImageLabelLines(labels); named != "" {
		sections = append(sections, named)
	}
	if len(sections) > 0 {
		sections = append(sections, "Instruction: "+prompt)
	} else {
		sections = append(sections, prompt)
	}
	if len(palette) > 0 {
		sections = append(sections, "Use these exact colours where they apply, matched to the HEX value: "+strings.Join(palette, ", ")+".")
	}
	return strings.Join(sections, "\n\n")
}

func irisImageLabelLines(labels []string) string {
	var lines []string
	for i, label := range labels {
		if label == "" {
			continue
		}
		lines = append(lines, fmt.Sprintf("Image %d is %s.", i+1, label))
	}
	if len(lines) == 0 {
		return ""
	}
	return "Reference images:\n" + strings.Join(lines, "\n")
}

// irisStandardAspects are the aspect ratios matchSize picks from: the ones
// every image model takes, then the ones most take.
var irisStandardAspects = []string{"1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "4:5", "5:4", "21:9", "9:21"}

// irisNearestAspect is the standard aspect ratio closest to w×h.
func irisNearestAspect(w, h int) string {
	if w <= 0 || h <= 0 {
		return ""
	}
	target := math.Log(float64(w) / float64(h))
	best, bestDiff := "", math.Inf(1)
	for _, aspect := range irisStandardAspects {
		aw, ah, _ := parseIrisAspect(aspect)
		diff := math.Abs(math.Log(float64(aw)/float64(ah)) - target)
		if diff < bestDiff {
			best, bestDiff = aspect, diff
		}
	}
	return best
}

func decodeIrisImage(data []byte) (image.Image, string, error) {
	if img, format, err := image.Decode(bytes.NewReader(data)); err == nil {
		return img, format, nil
	}
	img, err := webp.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, "", fmt.Errorf("could not read the image: %w", err)
	}
	return img, "webp", nil
}

func irisImageDimensions(data []byte) (int, int, bool) {
	if cfg, _, err := image.DecodeConfig(bytes.NewReader(data)); err == nil {
		return cfg.Width, cfg.Height, cfg.Width > 0 && cfg.Height > 0
	}
	if cfg, err := webp.DecodeConfig(bytes.NewReader(data)); err == nil {
		return cfg.Width, cfg.Height, cfg.Width > 0 && cfg.Height > 0
	}
	return 0, 0, false
}

// irisMatchImageSize scales an image to cover w×h and crops the centre, so it
// is exactly w×h. JPEG stays JPEG; everything else becomes PNG.
func irisMatchImageSize(data []byte, w, h int) ([]byte, string, error) {
	if w <= 0 || h <= 0 || w*h > irisMaxMatchPixels {
		return nil, "", fmt.Errorf("cannot match a %dx%d image", w, h)
	}
	src, format, err := decodeIrisImage(data)
	if err != nil {
		return nil, "", err
	}
	bounds := src.Bounds()
	sw, sh := bounds.Dx(), bounds.Dy()
	if sw == w && sh == h {
		return data, irisImageContentType(format), nil
	}
	scale := math.Max(float64(w)/float64(sw), float64(h)/float64(sh))
	cw := int(math.Round(float64(w) / scale))
	ch := int(math.Round(float64(h) / scale))
	cw, ch = min(max(cw, 1), sw), min(max(ch, 1), sh)
	x0 := bounds.Min.X + (sw-cw)/2
	y0 := bounds.Min.Y + (sh-ch)/2
	crop := image.Rect(x0, y0, x0+cw, y0+ch)
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	xdraw.CatmullRom.Scale(dst, dst.Bounds(), src, crop, xdraw.Src, nil)
	var buf bytes.Buffer
	if format == "jpeg" {
		if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 95}); err != nil {
			return nil, "", err
		}
		return buf.Bytes(), "image/jpeg", nil
	}
	if err := png.Encode(&buf, dst); err != nil {
		return nil, "", err
	}
	return buf.Bytes(), "image/png", nil
}

func irisImageContentType(format string) string {
	switch format {
	case "jpeg":
		return "image/jpeg"
	case "webp":
		return "image/webp"
	default:
		return "image/png"
	}
}

// irisMatchSizeTarget is the size matchSize scales outputs to: the first image
// input's. It fails when that image can't be read or is too large to match, so
// the job is refused before the paid generation runs.
func irisMatchSizeTarget(inputs []irisProviderInput) (int, int, error) {
	first, ok := firstInput(inputs, "image")
	if !ok {
		return 0, 0, fmt.Errorf("matchSize needs an image to match")
	}
	w, h, ok := irisImageDimensions(first.Bytes)
	if !ok {
		return 0, 0, fmt.Errorf("matchSize: could not read the size of the first image (use PNG, JPEG or WebP)")
	}
	if w*h > irisMaxMatchPixels {
		return 0, 0, fmt.Errorf("matchSize: the first image is %dx%d; matchSize takes images up to %d megapixels", w, h, irisMaxMatchPixels/1_000_000)
	}
	return w, h, nil
}

// irisMatchOutputsToSize resizes every image output to w×h.
func irisMatchOutputsToSize(outputs []irisProviderOutput, w, h int) ([]irisProviderOutput, error) {
	for i, output := range outputs {
		if !strings.HasPrefix(output.ContentType, "image/") {
			continue
		}
		data, contentType, err := irisMatchImageSize(output.Bytes, w, h)
		if err != nil {
			return nil, fmt.Errorf("matchSize: %w", err)
		}
		outputs[i].Bytes = data
		outputs[i].ContentType = contentType
		outputs[i].Filename = irisReplaceExt(output.Filename, contentType)
	}
	return outputs, nil
}

func irisReplaceExt(filename, contentType string) string {
	ext := ".png"
	switch contentType {
	case "image/jpeg":
		ext = ".jpg"
	case "image/webp":
		ext = ".webp"
	}
	if dot := strings.LastIndex(filename, "."); dot > 0 {
		filename = filename[:dot]
	}
	return filename + ext
}

// irisGatewayError is a Gateway response that was not a success.
type irisGatewayError struct {
	Status int
	Body   string
}

func (e *irisGatewayError) Error() string {
	return "gateway request failed: " + e.Body
}

// irisNoImageError is a reply that carried no image: usually a refusal.
type irisNoImageError struct{ Reply string }

func (e *irisNoImageError) Error() string {
	if e.Reply != "" {
		return "gateway chat returned no image: " + e.Reply
	}
	return "gateway chat returned no image"
}

var irisRefusalWords = []string{"safety", "blocked", "policy", "prohibited", "moderation", "not supported", "unsupported", "not found", "modeltypemismatch"}

// irisImageErrorFallsBack reports whether a failed image call should rerun on
// the fallback model: outages, rate limits, timeouts, a model the Gateway
// does not serve, and refusals. A request the other model would reject too
// (a bad field, a file too large) does not, and neither does a canceled job.
func irisImageErrorFallsBack(err error) bool {
	if err == nil || errors.Is(err, context.Canceled) {
		return false
	}
	var noImage *irisNoImageError
	if errors.As(err, &noImage) {
		return true
	}
	var gatewayErr *irisGatewayError
	if !errors.As(err, &gatewayErr) {
		// Network errors, timeouts and unreadable replies. A job whose own
		// time is up stops at the ctx check before the next attempt.
		return true
	}
	switch {
	case gatewayErr.Status >= 500, gatewayErr.Status == http.StatusTooManyRequests,
		gatewayErr.Status == http.StatusRequestTimeout, gatewayErr.Status == http.StatusNotFound:
		return true
	case gatewayErr.Status == http.StatusUnauthorized, gatewayErr.Status == http.StatusPaymentRequired:
		return false
	}
	body := strings.ToLower(gatewayErr.Body)
	for _, word := range irisRefusalWords {
		if strings.Contains(body, word) {
			return true
		}
	}
	return false
}

// irisImageAttempts are the Gateway models an image job tries, in order. A
// direct OpenAI client skips models it cannot serve.
func (p *irisGatewayProvider) irisImageAttempts(primary, fallback string) []string {
	primary, fallback = strings.TrimSpace(primary), strings.TrimSpace(fallback)
	var ids []string
	for _, id := range []string{primary, fallback} {
		if id == "" || (len(ids) > 0 && ids[0] == id) {
			continue
		}
		if p != nil && isIrisOpenAIBaseURL(p.baseURL) && !strings.HasPrefix(id, "openai/") {
			continue
		}
		ids = append(ids, id)
	}
	return ids
}

// withImageFallback runs an image call on the primary model and, when it
// fails in a way the fallback may not, on the fallback. The first output
// records the model that served the job.
func (p *irisGatewayProvider) withImageFallback(ctx context.Context, req irisProviderRequest, primary, fallback string, run func(irisProviderRequest) ([]irisProviderOutput, error)) ([]irisProviderOutput, error) {
	ids := p.irisImageAttempts(primary, fallback)
	if len(ids) == 0 {
		return nil, fmt.Errorf("model %q is not available on this provider", req.Model.ID)
	}
	var lastErr error
	for i, id := range ids {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		attempt := req
		attempt.Model.GatewayID = id
		outputs, err := run(attempt)
		if err == nil {
			if len(outputs) > 0 {
				outputs[0].ServedModel = id
				outputs[0].FellBack = id != strings.TrimSpace(primary)
			}
			return outputs, nil
		}
		lastErr = err
		if i+1 >= len(ids) || !irisImageErrorFallsBack(err) {
			break
		}
		slog.WarnContext(ctx, "iris_image_fallback", "model", req.Model.ID, "from", id, "to", ids[i+1], "error", err)
	}
	return nil, lastErr
}

// resolveParentImageJob loads the job a continued edit starts from: one of
// this workspace's image jobs that succeeded with an image.
func (api *irisGenerationAPI) resolveParentImageJob(ctx context.Context, orgID string, req irisGenerateRequest) (*irisJobRecord, error) {
	id := req.parentJobID()
	if id == "" {
		return nil, nil
	}
	parent, err := api.loadJob(ctx, orgID, id)
	if err != nil {
		return nil, fmt.Errorf("parentJobId: job not found")
	}
	model, ok := irisModelByID(parent.Model)
	if !ok || !irisImageConsistencyModel(model) {
		return nil, fmt.Errorf("parentJobId must be an image or image-edit job")
	}
	if parent.Status != "succeeded" || len(parent.OutputKeys) == 0 {
		return nil, fmt.Errorf("parentJobId: that job has no finished image to continue from")
	}
	if len(parent.Assets) > 0 && !strings.HasPrefix(parent.Assets[0].ContentType, "image/") {
		return nil, fmt.Errorf("parentJobId: that job did not make an image")
	}
	return &parent, nil
}

// irisNextEditHistory is the instructions a job continuing from parent carries:
// the parent's own, then the parent's prompt, newest irisMaxEditHistory kept.
func irisNextEditHistory(parent irisJobRecord) []string {
	history := append([]string{}, parent.EditHistory...)
	if prompt := parent.Request.prompt(); prompt != "" {
		history = append(history, irisPromptImageRefs(prompt))
	}
	if len(history) > irisMaxEditHistory {
		history = history[len(history)-irisMaxEditHistory:]
	}
	return history
}
