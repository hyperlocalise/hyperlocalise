package translationfileparser

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
)

const (
	lottieTextLayerType = 5
	lottieTextFieldKey  = "t"
)

var lottieLayersMarker = []byte(`"layers"`)

type lottieTextEntry struct {
	key     string
	value   string
	context string
}

// IsLottieJSON reports whether content is a Lottie (Bodymovin) animation document.
func IsLottieJSON(content []byte) bool {
	if !bytes.Contains(content, lottieLayersMarker) {
		return false
	}
	var payload map[string]any
	if err := json.Unmarshal(trimUTF8BOM(content), &payload); err != nil {
		return false
	}
	return IsLottiePayload(payload)
}

// IsLottiePayload reports whether a decoded JSON object has the Lottie root shape:
// a version string, frame rate, in/out points, and a layers array.
func IsLottiePayload(payload map[string]any) bool {
	if payload == nil {
		return false
	}
	if version, ok := payload["v"].(string); !ok || strings.TrimSpace(version) == "" {
		return false
	}
	if _, ok := payload["layers"].([]any); !ok {
		return false
	}
	for _, field := range []string{"fr", "ip", "op"} {
		// A payload decoded with UseNumber, as MarshalJSONTarget decodes it, holds
		// json.Number.
		switch payload[field].(type) {
		case float64, json.Number:
		default:
			return false
		}
	}
	return true
}

// ParseLottie extracts editable text layer content from a Lottie animation.
func ParseLottie(content []byte) (map[string]string, map[string]string, error) {
	var payload map[string]any
	if err := json.Unmarshal(trimUTF8BOM(content), &payload); err != nil {
		return nil, nil, fmt.Errorf("json decode: %w", err)
	}
	if !IsLottiePayload(payload) {
		return nil, nil, errors.New("lottie: document is missing required root fields (v, fr, ip, op, layers)")
	}
	values, entryContext := parseLottiePayload(payload)
	return values, entryContext, nil
}

func parseLottiePayload(payload map[string]any) (map[string]string, map[string]string) {
	entries := collectLottieTextEntries(payload)
	values := make(map[string]string, len(entries))
	entryContext := make(map[string]string, len(entries))
	for _, entry := range entries {
		values[entry.key] = entry.value
		entryContext[entry.key] = entry.context
	}
	return values, entryContext
}

func collectLottieTextEntries(payload map[string]any) []lottieTextEntry {
	var entries []lottieTextEntry
	if layers, ok := payload["layers"].([]any); ok {
		entries = appendLottieLayerTexts(entries, "layers", "", layers)
	}
	assets, _ := payload["assets"].([]any)
	for assetIdx, rawAsset := range assets {
		asset, ok := rawAsset.(map[string]any)
		if !ok {
			continue
		}
		layers, ok := asset["layers"].([]any)
		if !ok {
			continue
		}
		assetID, _ := asset["id"].(string)
		prefix := "assets[" + strconv.Itoa(assetIdx) + "].layers"
		entries = appendLottieLayerTexts(entries, prefix, assetID, layers)
	}
	return entries
}

func appendLottieLayerTexts(entries []lottieTextEntry, prefix, precompID string, layers []any) []lottieTextEntry {
	for layerIdx, rawLayer := range layers {
		layer, ok := rawLayer.(map[string]any)
		if !ok {
			continue
		}
		if layerType, ok := layer["ty"].(float64); !ok || int(layerType) != lottieTextLayerType {
			continue
		}
		textData, _ := layer["t"].(map[string]any)
		document, _ := textData["d"].(map[string]any)
		keyframes, _ := document["k"].([]any)
		layerName, _ := layer["nm"].(string)
		layerKey := prefix + "[" + strconv.Itoa(layerIdx) + "]"

		for keyframeIdx, rawKeyframe := range keyframes {
			keyframe, ok := rawKeyframe.(map[string]any)
			if !ok {
				continue
			}
			textDocument, _ := keyframe["s"].(map[string]any)
			text, ok := textDocument["t"].(string)
			if !ok || strings.TrimSpace(text) == "" {
				continue
			}
			entries = append(entries, lottieTextEntry{
				key:     layerKey + ".t.d.k[" + strconv.Itoa(keyframeIdx) + "].s.t",
				value:   text,
				context: lottieEntryContext(layerName, precompID, keyframe, len(keyframes), text),
			})
		}
	}
	return entries
}

func lottieEntryContext(layerName, precompID string, keyframe map[string]any, keyframeCount int, text string) string {
	var parts []string
	if layerName != "" {
		parts = append(parts, fmt.Sprintf("Lottie text layer %q", layerName))
	} else {
		parts = append(parts, "Lottie text layer")
	}
	if precompID != "" {
		parts = append(parts, fmt.Sprintf("in precomposition %q", precompID))
	}
	if keyframeCount > 1 {
		if frame, ok := keyframe["t"].(float64); ok {
			parts = append(parts, "text keyframe at frame "+strconv.FormatFloat(frame, 'f', -1, 64))
		}
	}
	context := strings.Join(parts, " ")
	if strings.Contains(text, "\r") {
		context += `. Line breaks are encoded as "\r"; keep them as "\r".`
	}
	return context
}

type lottieJSONFrame struct {
	isArray   bool
	index     int
	key       string
	expectKey bool
}

type lottieReplacement struct {
	start int
	end   int
	value string
}

// MarshalLottie writes translated text layer values into a Lottie animation template.
// Only the text string literals are rewritten, so the rest of the document (layout,
// number formatting, key order) is preserved byte-for-byte.
func MarshalLottie(template []byte, values map[string]string) ([]byte, error) {
	out, err := marshalLottie(trimUTF8BOM(template), values)
	if err != nil {
		return nil, err
	}
	return keepUTF8BOM(template, out), nil
}

func marshalLottie(template []byte, values map[string]string) ([]byte, error) {
	replacements, err := scanLottieTextLiterals(template, values)
	if err != nil {
		return nil, err
	}
	if len(replacements) == 0 {
		return template, nil
	}

	var out bytes.Buffer
	out.Grow(len(template))
	cursor := 0
	for _, replacement := range replacements {
		encoded, err := encodeLottieJSONString(replacement.value)
		if err != nil {
			return nil, err
		}
		out.Write(template[cursor:replacement.start])
		out.Write(encoded)
		cursor = replacement.end
	}
	out.Write(template[cursor:])
	return out.Bytes(), nil
}

// lottieLayerID names a layer: its index in the root layers, or in the layers
// of the precomposition asset at asset (-1 for the root).
type lottieLayerID struct {
	asset int
	layer int
}

type lottieTextLiteral struct {
	layer      lottieLayerID
	start, end int
	key, value string
}

// scanLottieTextLiterals reads template once, checks it is a Lottie
// animation, and returns where each text layer string that values changes
// sits. It finds the same strings ParseLottie keys, without decoding the
// whole animation into maps first.
func scanLottieTextLiterals(template []byte, values map[string]string) ([]lottieReplacement, error) {
	decoder := json.NewDecoder(bytes.NewReader(template))
	decoder.UseNumber()

	var (
		stack    []lottieJSONFrame
		texts    []lottieTextLiteral
		textType = map[lottieLayerID]bool{}
		prevEnd  int
		rootSeen bool
		root     struct{ version, fr, ip, op, layers bool }
	)

	// rootValue records a value of the root object for the IsLottiePayload
	// checks; a later duplicate key wins, as it does in json.Unmarshal.
	rootValue := func(token json.Token) {
		if len(stack) != 1 {
			return
		}
		number := func() bool { _, ok := token.(json.Number); return ok }
		switch stack[0].key {
		case "v":
			version, ok := token.(string)
			root.version = ok && strings.TrimSpace(version) != ""
		case "fr":
			root.fr = number()
		case "ip":
			root.ip = number()
		case "op":
			root.op = number()
		case "layers":
			root.layers = token == json.Delim('[')
		}
	}
	beginValue := func(token json.Token) {
		rootValue(token)
		if len(stack) > 0 && stack[len(stack)-1].isArray {
			stack[len(stack)-1].index++
		}
	}
	endValue := func() {
		if len(stack) > 0 && !stack[len(stack)-1].isArray {
			stack[len(stack)-1].expectKey = true
		}
	}

	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("json decode: %w", err)
		}
		end := int(decoder.InputOffset())
		if len(stack) == 0 {
			if rootSeen {
				return nil, errors.New("json decode: invalid character after top-level value")
			}
			rootSeen = true
			if token != json.Delim('{') {
				return nil, errors.New("json decode: lottie document is not a JSON object")
			}
		}

		switch typed := token.(type) {
		case json.Delim:
			switch typed {
			case '{':
				beginValue(token)
				stack = append(stack, lottieJSONFrame{expectKey: true})
			case '[':
				beginValue(token)
				stack = append(stack, lottieJSONFrame{isArray: true, index: -1})
			case '}', ']':
				stack = stack[:len(stack)-1]
				endValue()
			}
		case string:
			if len(stack) > 0 && !stack[len(stack)-1].isArray && stack[len(stack)-1].expectKey {
				stack[len(stack)-1].key = typed
				stack[len(stack)-1].expectKey = false
				break
			}
			beginValue(token)
			if layer, ok := lottieTextSlot(stack); ok {
				start := lottieStringLiteralStart(template, prevEnd)
				if start < 0 || start >= end {
					return nil, fmt.Errorf("lottie: locate text literal at %s", lottieJSONPath(stack))
				}
				texts = append(texts, lottieTextLiteral{layer: layer, start: start, end: end, key: lottieJSONPath(stack), value: typed})
			}
			endValue()
		default:
			beginValue(token)
			if layer, ok := lottieLayerTypeSlot(stack); ok {
				if number, ok := typed.(json.Number); ok {
					layerType, err := number.Float64()
					textType[layer] = err == nil && int(layerType) == lottieTextLayerType
				} else {
					textType[layer] = false
				}
			}
			endValue()
		}
		prevEnd = end
	}

	if !rootSeen || len(stack) > 0 {
		return nil, fmt.Errorf("json decode: %w", io.ErrUnexpectedEOF)
	}
	if !root.version || !root.fr || !root.ip || !root.op || !root.layers {
		return nil, errors.New("lottie: document is missing required root fields (v, fr, ip, op, layers)")
	}

	var replacements []lottieReplacement
	for _, text := range texts {
		if !textType[text.layer] || strings.TrimSpace(text.value) == "" {
			continue
		}
		if replacement, ok := values[text.key]; ok && replacement != text.value {
			replacements = append(replacements, lottieReplacement{start: text.start, end: text.end, value: replacement})
		}
	}
	return replacements, nil
}

// lottieLayerAt reports which layer object stack[depth] is: a root layer
// (layers[i]) at depth 2 or a precomposition layer (assets[a].layers[i]) at
// depth 4.
func lottieLayerAt(stack []lottieJSONFrame, depth int) (lottieLayerID, bool) {
	isObject := func(i int, key string) bool { return !stack[i].isArray && stack[i].key == key }
	switch depth {
	case 2:
		if isObject(0, "layers") && stack[1].isArray && !stack[2].isArray {
			return lottieLayerID{asset: -1, layer: stack[1].index}, true
		}
	case 4:
		if isObject(0, "assets") && stack[1].isArray && isObject(2, "layers") && stack[3].isArray && !stack[4].isArray {
			return lottieLayerID{asset: stack[1].index, layer: stack[3].index}, true
		}
	}
	return lottieLayerID{}, false
}

// lottieLayerTypeSlot reports whether the value being read is a layer's "ty".
func lottieLayerTypeSlot(stack []lottieJSONFrame) (lottieLayerID, bool) {
	depth := len(stack) - 1
	if depth < 2 || stack[depth].key != "ty" {
		return lottieLayerID{}, false
	}
	return lottieLayerAt(stack, depth)
}

// lottieTextSlot reports whether the value being read is a text keyframe's
// string: <layer>.t.d.k[j].s.t.
func lottieTextSlot(stack []lottieJSONFrame) (lottieLayerID, bool) {
	depth := len(stack) - 6
	if depth != 2 && depth != 4 {
		return lottieLayerID{}, false
	}
	frames := stack[depth:]
	if frames[0].key != lottieTextFieldKey || frames[1].isArray || frames[1].key != "d" ||
		frames[2].isArray || frames[2].key != "k" || !frames[3].isArray ||
		frames[4].isArray || frames[4].key != "s" || frames[5].isArray || frames[5].key != lottieTextFieldKey {
		return lottieLayerID{}, false
	}
	return lottieLayerAt(stack, depth)
}

func lottieJSONPath(stack []lottieJSONFrame) string {
	var path strings.Builder
	for _, frame := range stack {
		if frame.isArray {
			path.WriteByte('[')
			path.WriteString(strconv.Itoa(frame.index))
			path.WriteByte(']')
			continue
		}
		if path.Len() > 0 {
			path.WriteByte('.')
		}
		path.WriteString(frame.key)
	}
	return path.String()
}

// lottieStringLiteralStart returns the offset of the opening quote of the next string
// literal after offset. Only whitespace and JSON separators may appear in between.
func lottieStringLiteralStart(content []byte, offset int) int {
	for idx := offset; idx < len(content); idx++ {
		switch content[idx] {
		case ' ', '\t', '\n', '\r', ':', ',':
			continue
		case '"':
			return idx
		default:
			return -1
		}
	}
	return -1
}

func encodeLottieJSONString(value string) ([]byte, error) {
	var buf bytes.Buffer
	encoder := json.NewEncoder(&buf)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		return nil, fmt.Errorf("json encode: %w", err)
	}
	return bytes.TrimRight(buf.Bytes(), "\n"), nil
}
