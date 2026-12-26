package translationfileparser

// JSON target helpers write translations into a JSON or JSONC template: nested keys,
// flat dotted keys, array paths and FormatJS messages, with pruning and lenient reads.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"path/filepath"
	"reflect"
	"slices"
	"strconv"
	"strings"

	"github.com/tidwall/jsonc"
)

type jsonPathSegment struct {
	key   string
	index *int
}

func unmarshalJSONForPath(path string, content []byte, out any) error {
	// A UTF-8 byte order mark, as Windows editors write, is not JSON syntax.
	content = bytes.TrimPrefix(content, []byte("\ufeff"))
	firstErr := unmarshalJSONUsingNumber(content, out)
	if firstErr == nil {
		return nil
	}
	if strings.EqualFold(filepath.Ext(path), ".jsonc") {
		resetUnmarshalTarget(out)
		return unmarshalJSONUsingNumber(jsonc.ToJSON(content), out)
	}
	return firstErr
}

// unmarshalJSONUsingNumber is json.Unmarshal with numbers decoded as json.Number, so they
// are written back as the file spells them: a float64 would round integers past 2^53
// and write 1.0 as 1. Invalid JSON fails with json.Unmarshal's own error, as before.
func unmarshalJSONUsingNumber(content []byte, out any) error {
	if !json.Valid(content) {
		return json.Unmarshal(content, out)
	}
	decoder := json.NewDecoder(bytes.NewReader(content))
	decoder.UseNumber()
	return decoder.Decode(out)
}

func resetUnmarshalTarget(out any) {
	v := reflect.ValueOf(out)
	if !v.IsValid() || v.Kind() != reflect.Pointer || v.IsNil() {
		return
	}
	v.Elem().Set(reflect.Zero(v.Elem().Type()))
}

// MarshalJSONTarget writes values into a JSON or JSONC template and returns canonical
// JSON in the template's key order. Nested objects, arrays and non-string values stay as
// the template has them; a key the template spells with dots stays flat. A Lottie
// template is written as Lottie. With pruneKeys, string fields outside it are dropped.
// Comments and trailing commas of JSONC are not kept.
// The template's byte order mark and Windows line endings are kept.
func MarshalJSONTarget(path string, template []byte, values map[string]string, pruneKeys map[string]struct{}) ([]byte, error) {
	return keepTextLayout(template, func(plain []byte) ([]byte, error) {
		return marshalJSONTarget(path, plain, values, pruneKeys)
	})
}

func marshalJSONTarget(path string, template []byte, values map[string]string, pruneKeys map[string]struct{}) ([]byte, error) {
	var payload map[string]any
	if err := unmarshalJSONForPath(path, template, &payload); err != nil {
		return nil, fmt.Errorf("decode template %q: %w", path, err)
	}
	if payload == nil {
		payload = map[string]any{}
	}
	if IsLottiePayload(payload) {
		content, err := MarshalLottie(template, values)
		if err != nil {
			return nil, fmt.Errorf("marshal %q: %w", path, err)
		}
		return content, nil
	}

	allowedValues := values
	if pruneKeys != nil {
		allowedValues = make(map[string]string, len(values))
		for key, value := range values {
			if _, ok := pruneKeys[key]; ok {
				allowedValues[key] = value
			}
		}
	}

	// The same test the parser reads the file with, so both see the same keys; a message
	// whose defaultMessage is not a string fails here as it fails there.
	isFormatJS, err := IsStrictFormatJSRoot(payload)
	if err != nil {
		return nil, fmt.Errorf("decode template %q: %w", path, err)
	}
	if isFormatJS {
		if pruneKeys != nil {
			pruneFormatJSEntries(payload, pruneKeys)
		}
		applyFormatJSUpdates(payload, allowedValues)
	} else {
		if pruneKeys != nil {
			pruneNestedJSONStringFields(payload, "", pruneKeys)
		}
		applyNestedJSONTranslations(payload, allowedValues)
	}

	// Note: JSONC comments/trailing commas are not preserved on write-back.
	// We always emit canonical JSON syntax (while allowing .jsonc extension).
	// Keys keep the template's order; a Go map alone would write them sorted.
	content, err := MarshalJSONIndentInTemplateOrder(payload, template)
	if err != nil {
		return nil, fmt.Errorf("marshal %q: %w", path, err)
	}
	return content, nil
}

func pruneFormatJSEntries(payload map[string]any, keep map[string]struct{}) {
	for key, raw := range payload {
		if _, ok := keep[key]; ok {
			continue
		}
		message, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		if _, ok := message["defaultMessage"]; ok {
			delete(payload, key)
		}
	}
}

func applyFormatJSUpdates(payload map[string]any, values map[string]string) {
	for _, key := range sortedJSONValueKeys(values) {
		raw, ok := payload[key]
		if !ok {
			payload[key] = map[string]any{"defaultMessage": values[key]}
			continue
		}
		message, ok := raw.(map[string]any)
		if !ok {
			payload[key] = map[string]any{"defaultMessage": values[key]}
			continue
		}
		message["defaultMessage"] = values[key]
	}
}

func applyNestedJSONTranslations(payload map[string]any, values map[string]string) {
	for _, key := range sortedJSONValueKeys(values) {
		setNestedValue(payload, key, values[key])
	}
}

func pruneNestedJSONStringFields(payload map[string]any, prefix string, allowed map[string]struct{}) {
	for _, key := range sortedEntryKeysMapAny(payload) {
		value := payload[key]
		fullKey := key
		if prefix != "" {
			fullKey = prefix + "." + key
		}
		switch typed := value.(type) {
		case string:
			if _, ok := allowed[fullKey]; !ok {
				delete(payload, key)
			}
		case []any:
			pruneJSONArrayStringFields(typed, fullKey, allowed)
		case map[string]any:
			pruneNestedJSONStringFields(typed, fullKey, allowed)
			if len(typed) == 0 {
				delete(payload, key)
			}
		}
	}
}

func pruneJSONArrayStringFields(payload []any, prefix string, allowed map[string]struct{}) {
	for idx, value := range payload {
		fullKey := prefix + "[" + strconv.Itoa(idx) + "]"
		switch typed := value.(type) {
		case string:
			if _, ok := allowed[fullKey]; !ok {
				payload[idx] = nil
			}
		case []any:
			pruneJSONArrayStringFields(typed, fullKey, allowed)
		case map[string]any:
			pruneNestedJSONStringFields(typed, fullKey, allowed)
		}
	}
}

// ParseJSONEntriesLenient reads the string leaves of a JSON or JSONC file by the keys
// MarshalJSONTarget writes, or the FormatJS message ids.
func ParseJSONEntriesLenient(path string, content []byte) (map[string]string, error) {
	var payload map[string]any
	if err := unmarshalJSONForPath(path, content, &payload); err != nil {
		return nil, err
	}
	if payload == nil {
		return map[string]string{}, nil
	}

	out := map[string]string{}
	isFormatJS, err := IsStrictFormatJSRoot(payload)
	if err != nil {
		return nil, err
	}
	if isFormatJS {
		for _, key := range sortedEntryKeysMapAny(payload) {
			message := payload[key].(map[string]any)
			raw, ok := message["defaultMessage"].(string)
			if ok {
				out[key] = raw
			}
		}
		return out, nil
	}
	collectNestedJSONStrings(out, "", payload)
	return out, nil
}

func collectNestedJSONStrings(out map[string]string, prefix string, payload map[string]any) {
	for _, key := range sortedEntryKeysMapAny(payload) {
		value := payload[key]
		fullKey := key
		if prefix != "" {
			fullKey = prefix + "." + key
		}
		switch typed := value.(type) {
		case string:
			out[fullKey] = typed
		case []any:
			collectJSONArrayStrings(out, fullKey, typed)
		case map[string]any:
			collectNestedJSONStrings(out, fullKey, typed)
		}
	}
}

func collectJSONArrayStrings(out map[string]string, prefix string, payload []any) {
	for idx, value := range payload {
		fullKey := prefix + "[" + strconv.Itoa(idx) + "]"
		switch typed := value.(type) {
		case string:
			out[fullKey] = typed
		case []any:
			collectJSONArrayStrings(out, fullKey, typed)
		case map[string]any:
			collectNestedJSONStrings(out, fullKey, typed)
		}
	}
}

func sortedEntryKeysMapAny(entries map[string]any) []string {
	keys := make([]string, 0, len(entries))
	for key := range entries {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}

func parseJSONPath(key string) ([]jsonPathSegment, error) {
	if key == "" {
		return nil, fmt.Errorf("json path cannot be empty")
	}

	parts := strings.Split(key, ".")
	segments := make([]jsonPathSegment, 0, len(parts))
	for _, part := range parts {
		if part == "" {
			return nil, fmt.Errorf("invalid json path %q", key)
		}

		partSegments, err := parseJSONPathPart(part)
		if err != nil {
			return nil, err
		}
		segments = append(segments, partSegments...)
	}

	return segments, nil
}

func parseJSONPathPart(part string) ([]jsonPathSegment, error) {
	bracket := strings.Index(part, "[")
	if bracket < 0 {
		return []jsonPathSegment{{key: part}}, nil
	}

	name := part[:bracket]
	if name == "" {
		return nil, fmt.Errorf("invalid json path segment %q", part)
	}

	remainder := part[bracket:]
	segments := make([]jsonPathSegment, 0, 4)
	for remainder != "" {
		if remainder[0] != '[' {
			return nil, fmt.Errorf("invalid json path segment %q", part)
		}
		closeBracket := strings.Index(remainder, "]")
		if closeBracket < 0 {
			return nil, fmt.Errorf("invalid json path segment %q", part)
		}
		idx, err := strconv.Atoi(remainder[1:closeBracket])
		if err != nil || idx < 0 {
			return nil, fmt.Errorf("invalid json array index in %q", part)
		}
		index := idx
		if len(segments) == 0 {
			segments = append(segments, jsonPathSegment{key: name, index: &index})
		} else {
			segments = append(segments, jsonPathSegment{index: &index})
		}
		remainder = remainder[closeBracket+1:]
	}

	return segments, nil
}

type jsonPathCursor struct {
	node      any
	parentArr []any
	parentIdx int
	hasParent bool
}

// setExistingKey sets the string the parser reads as key, walking the template the way
// flattenJSON names its strings: a map key joins its parent with a dot and an array item
// adds [i]. A map key may itself hold dots or brackets, so each place the key could split
// is tried. The parser reads map keys in sorted order and the last string by a name wins, so
// the longest map key is tried first. unprefixed tells that node's strings are read without a
// parent name, as at the root and in objects with an empty name there. It reports false when
// the template has no string by that name.
func setExistingKey(node any, key, value string, unprefixed bool) bool {
	switch typed := node.(type) {
	case map[string]any:
		if existing, ok := typed[key]; ok {
			if _, isString := existing.(string); isString {
				typed[key] = value
				return true
			}
		}
		for i := len(key) - 1; i >= 0; i-- {
			var rest string
			switch key[i] {
			case '.':
				if i == 0 && unprefixed {
					continue
				}
				rest = key[i+1:]
			case '[':
				rest = key[i:]
			default:
				continue
			}
			child, ok := typed[key[:i]]
			if !ok {
				continue
			}
			if _, isArray := child.([]any); isArray != (key[i] == '[') {
				continue
			}
			if setExistingKey(child, rest, value, false) {
				return true
			}
		}
		if unnamed, ok := typed[""].(map[string]any); ok && unprefixed {
			return setExistingKey(unnamed, key, value, true)
		}
	case []any:
		if !strings.HasPrefix(key, "[") {
			return false
		}
		closeBracket := strings.IndexByte(key, ']')
		if closeBracket < 0 {
			return false
		}
		index, err := strconv.Atoi(key[1:closeBracket])
		if err != nil || index < 0 || index >= len(typed) {
			return false
		}
		rest := key[closeBracket+1:]
		switch {
		case rest == "":
			if _, isString := typed[index].(string); isString {
				typed[index] = value
				return true
			}
		case strings.HasPrefix(rest, "."):
			if _, isMap := typed[index].(map[string]any); isMap {
				return setExistingKey(typed[index], rest[1:], value, false)
			}
		case strings.HasPrefix(rest, "["):
			if _, isArray := typed[index].([]any); isArray {
				return setExistingKey(typed[index], rest, value, false)
			}
		}
	}
	return false
}

func setNestedValue(payload map[string]any, dottedKey, value string) {
	if setExistingKey(payload, dottedKey, value, true) {
		return
	}

	segments, err := parseJSONPath(dottedKey)
	if err != nil {
		return
	}

	cursor := jsonPathCursor{node: payload}
	for i := 0; i < len(segments)-1; i++ {
		var nextSegment *jsonPathSegment
		if i+1 < len(segments) {
			nextSegment = &segments[i+1]
		}
		if !cursor.descend(segments[i], nextSegment, true) {
			return
		}
	}
	cursor.setValue(segments[len(segments)-1], value)
}

func (c *jsonPathCursor) writeBackArray(arr []any) {
	if c.hasParent {
		c.parentArr[c.parentIdx] = arr
	}
}

func extendJSONArray(arr []any, index int, create bool) ([]any, bool) {
	if len(arr) <= index {
		if !create {
			return nil, false
		}
		for len(arr) <= index {
			arr = append(arr, nil)
		}
	}
	return arr, true
}

func (c *jsonPathCursor) descend(segment jsonPathSegment, nextSegment *jsonPathSegment, create bool) bool {
	if segment.key != "" {
		currentMap, ok := c.node.(map[string]any)
		if !ok {
			return false
		}
		if segment.index == nil {
			next, ok := currentMap[segment.key]
			if !ok {
				if !create {
					return false
				}
				next = map[string]any{}
				currentMap[segment.key] = next
			}
			nested, ok := next.(map[string]any)
			if !ok {
				if !create {
					return false
				}
				nested = map[string]any{}
				currentMap[segment.key] = nested
			}
			c.node = nested
			c.hasParent = false
			return true
		}

		next, ok := currentMap[segment.key]
		if !ok {
			if !create {
				return false
			}
			next = []any{}
			currentMap[segment.key] = next
		}
		arr, ok := next.([]any)
		if !ok {
			return false
		}
		arr, ok = extendJSONArray(arr, *segment.index, create)
		if !ok {
			return false
		}
		currentMap[segment.key] = arr
		elem := arr[*segment.index]
		if elem == nil && create {
			elem = newJSONPathChild(nextSegment)
			arr[*segment.index] = elem
			currentMap[segment.key] = arr
		}
		if elem == nil {
			return create
		}
		c.node = elem
		c.parentArr = arr
		c.parentIdx = *segment.index
		c.hasParent = true
		return true
	}

	arr, ok := c.node.([]any)
	if !ok {
		return false
	}
	arr, ok = extendJSONArray(arr, *segment.index, create)
	if !ok {
		return false
	}
	c.writeBackArray(arr)
	elem := arr[*segment.index]
	if elem == nil && create {
		elem = newJSONPathChild(nextSegment)
		arr[*segment.index] = elem
		c.writeBackArray(arr)
	}
	if elem == nil {
		return create
	}
	c.node = elem
	c.parentArr = arr
	c.parentIdx = *segment.index
	c.hasParent = true
	return true
}

func (c *jsonPathCursor) setValue(segment jsonPathSegment, value string) {
	if segment.key != "" {
		currentMap, ok := c.node.(map[string]any)
		if !ok {
			return
		}
		if segment.index == nil {
			currentMap[segment.key] = value
			return
		}
		arr, ok := currentMap[segment.key].([]any)
		if !ok {
			arr = make([]any, *segment.index+1)
		}
		arr, ok = extendJSONArray(arr, *segment.index, true)
		if !ok {
			return
		}
		arr[*segment.index] = value
		currentMap[segment.key] = arr
		return
	}

	arr, ok := c.node.([]any)
	if !ok {
		return
	}
	arr, ok = extendJSONArray(arr, *segment.index, true)
	if !ok {
		return
	}
	c.writeBackArray(arr)
	arr[*segment.index] = value
	c.writeBackArray(arr)
}

func newJSONPathChild(nextSegment *jsonPathSegment) any {
	if nextSegment != nil && nextSegment.key == "" && nextSegment.index != nil {
		return []any{}
	}
	return map[string]any{}
}

func sortedJSONValueKeys(values map[string]string) []string {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}
