package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"regexp"
	"sort"
	"strings"
)

// This file ports the web app's json-source-text-writer.ts: it writes source text edited in the
// project into a JSON, JSONC or ARB file in place, so a job translates the file as the project
// has it (applyProjectSourceText). Only the string literals of the edited keys change.

var errUnreadableJSON = errors.New("unreadable json")

// jsonNumberOrLiteral matches a number, true, false or null at the start of a value.
var jsonNumberOrLiteral = regexp.MustCompile(`^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)`)

// stringSlot is a string value in the file: its flattened key, its text and where its literal
// sits, in bytes.
type stringSlot struct {
	key        string
	text       string
	start, end int
}

// writeJSONSourceText writes new source text into the file. texts maps a flattened key to its
// new text; shouldWrite can hold a key back given the text the file has for it. It returns the
// new content and whether anything changed; unreadable content is returned unchanged.
func writeJSONSourceText(content []byte, texts map[string]string, shouldWrite func(key, fileText string) bool) ([]byte, bool) {
	slots, err := parseJSONSlots(content)
	if err != nil {
		return content, false
	}
	edits := make([]stringSlot, 0)
	for _, slot := range slots {
		text, ok := texts[slot.key]
		if !ok || text == slot.text || (shouldWrite != nil && !shouldWrite(slot.key, slot.text)) {
			continue
		}
		edits = append(edits, slot)
	}
	if len(edits) == 0 {
		return content, false
	}
	sort.SliceStable(edits, func(i, j int) bool { return edits[i].start < edits[j].start })
	var out bytes.Buffer
	cursor := 0
	for _, edit := range edits {
		out.Write(content[cursor:edit.start])
		out.Write(jsonStringLiteral(texts[edit.key]))
		cursor = edit.end
	}
	out.Write(content[cursor:])
	return out.Bytes(), true
}

// jsonStringLiteral is JSON.stringify of a string.
func jsonStringLiteral(text string) []byte {
	var buf bytes.Buffer
	encoder := json.NewEncoder(&buf)
	encoder.SetEscapeHTML(false)
	_ = encoder.Encode(text)
	return bytes.TrimSuffix(buf.Bytes(), []byte("\n"))
}

type jsonKind int

const (
	jsonOther jsonKind = iota
	jsonString
	jsonObject
	jsonArray
)

type jsonValue struct {
	kind       jsonKind
	text       string
	start, end int
	names      []string
	children   []jsonValue
}

func parseJSONSlots(content []byte) ([]stringSlot, error) {
	parser := &jsonSlotParser{source: content}
	if bytes.HasPrefix(content, []byte("\xEF\xBB\xBF")) {
		parser.index = 3
	}
	root, err := parser.document()
	if err != nil {
		return nil, err
	}
	if root.kind != jsonObject {
		return nil, errUnreadableJSON
	}
	if isMessageCatalog(root) {
		var slots []stringSlot
		for i, value := range root.children {
			if value.kind != jsonObject {
				continue
			}
			for j, name := range value.names {
				if name != "defaultMessage" {
					continue
				}
				if message := value.children[j]; message.kind == jsonString {
					slots = append(slots, stringSlot{key: jsTrim(root.names[i]), text: message.text, start: message.start, end: message.end})
				}
				break
			}
		}
		return slots, nil
	}
	var slots []stringSlot
	var walk func(value jsonValue, prefix string)
	walk = func(value jsonValue, prefix string) {
		switch value.kind {
		case jsonString:
			slots = append(slots, stringSlot{key: jsTrim(prefix), text: value.text, start: value.start, end: value.end})
		case jsonArray:
			for i, item := range value.children {
				walk(item, prefix+"["+itoa(i)+"]")
			}
		case jsonObject:
			for i, name := range value.names {
				key := name
				if prefix != "" {
					key = prefix + "." + name
				}
				walk(value.children[i], key)
			}
		}
	}
	walk(root, "")
	return slots, nil
}

// isMessageCatalog reports whether every top-level value is a FormatJS message with a string
// defaultMessage.
func isMessageCatalog(root jsonValue) bool {
	if len(root.children) == 0 {
		return false
	}
	for _, value := range root.children {
		if value.kind != jsonObject {
			return false
		}
		found := false
		for i, name := range value.names {
			if name == "defaultMessage" && value.children[i].kind == jsonString {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}

// jsonSlotParser reads JSON and JSONC (comments and trailing commas), keeping where each string
// literal sits.
type jsonSlotParser struct {
	source []byte
	index  int
}

func (p *jsonSlotParser) at(offset int) byte {
	if p.index+offset >= len(p.source) {
		return 0
	}
	return p.source[p.index+offset]
}

func (p *jsonSlotParser) document() (jsonValue, error) {
	value, err := p.value()
	if err != nil {
		return jsonValue{}, err
	}
	if err := p.skip(); err != nil {
		return jsonValue{}, err
	}
	if p.index != len(p.source) {
		return jsonValue{}, errUnreadableJSON
	}
	return value, nil
}

func (p *jsonSlotParser) value() (jsonValue, error) {
	if err := p.skip(); err != nil {
		return jsonValue{}, err
	}
	switch p.at(0) {
	case '{':
		return p.object()
	case '[':
		return p.array()
	case '"':
		start := p.index
		text, err := p.string()
		if err != nil {
			return jsonValue{}, err
		}
		return jsonValue{kind: jsonString, text: text, start: start, end: p.index}, nil
	}
	window := p.source[p.index:min(p.index+64, len(p.source))]
	match := jsonNumberOrLiteral.Find(window)
	if match == nil {
		return jsonValue{}, errUnreadableJSON
	}
	p.index += len(match)
	return jsonValue{kind: jsonOther}, nil
}

func (p *jsonSlotParser) object() (jsonValue, error) {
	p.index++
	value := jsonValue{kind: jsonObject}
	for {
		if err := p.skip(); err != nil {
			return jsonValue{}, err
		}
		if p.at(0) == '}' {
			p.index++
			return value, nil
		}
		if p.at(0) != '"' {
			return jsonValue{}, errUnreadableJSON
		}
		name, err := p.string()
		if err != nil {
			return jsonValue{}, err
		}
		if err := p.skip(); err != nil {
			return jsonValue{}, err
		}
		if p.at(0) != ':' {
			return jsonValue{}, errUnreadableJSON
		}
		p.index++
		child, err := p.value()
		if err != nil {
			return jsonValue{}, err
		}
		value.names = append(value.names, name)
		value.children = append(value.children, child)
		if err := p.skip(); err != nil {
			return jsonValue{}, err
		}
		switch p.at(0) {
		case ',':
			p.index++
		case '}':
		default:
			return jsonValue{}, errUnreadableJSON
		}
	}
}

func (p *jsonSlotParser) array() (jsonValue, error) {
	p.index++
	value := jsonValue{kind: jsonArray}
	for {
		if err := p.skip(); err != nil {
			return jsonValue{}, err
		}
		if p.at(0) == ']' {
			p.index++
			return value, nil
		}
		child, err := p.value()
		if err != nil {
			return jsonValue{}, err
		}
		value.children = append(value.children, child)
		if err := p.skip(); err != nil {
			return jsonValue{}, err
		}
		switch p.at(0) {
		case ',':
			p.index++
		case ']':
		default:
			return jsonValue{}, errUnreadableJSON
		}
	}
}

func (p *jsonSlotParser) string() (string, error) {
	start := p.index
	p.index++
	for {
		if p.index >= len(p.source) || p.source[p.index] == '\n' {
			return "", errUnreadableJSON
		}
		char := p.source[p.index]
		if char == '\\' {
			p.index += 2
			continue
		}
		p.index++
		if char == '"' {
			var text string
			if err := json.Unmarshal(p.source[start:p.index], &text); err != nil {
				return "", errUnreadableJSON
			}
			return text, nil
		}
	}
}

func (p *jsonSlotParser) skip() error {
	for {
		switch char := p.at(0); {
		case p.index >= len(p.source):
			return nil
		case char == ' ' || char == '\t' || char == '\n' || char == '\r':
			p.index++
		case char == '/' && p.at(1) == '/':
			end := bytes.IndexByte(p.source[p.index:], '\n')
			if end == -1 {
				p.index = len(p.source)
			} else {
				p.index += end
			}
		case char == '/' && p.at(1) == '*':
			end := bytes.Index(p.source[p.index+2:], []byte("*/"))
			if end == -1 {
				return errUnreadableJSON
			}
			p.index += 2 + end + 2
		default:
			return nil
		}
	}
}

// listItemKey matches a key inside a list (LIST_ITEM).
var listItemKey = regexp.MustCompile(`\[\d+\]`)

// sourceEditableExtensions are the files whose source text may be edited in the platform
// (SOURCE_EDITABLE_EXTENSIONS).
var sourceEditableExtensions = []string{".json", ".jsonc", ".arb"}

// isSourceEditablePath ports isSourceEditableSourcePath.
func isSourceEditablePath(sourcePath string) bool {
	lower := strings.ToLower(sourcePath)
	for _, extension := range sourceEditableExtensions {
		if strings.HasSuffix(lower, extension) {
			return true
		}
	}
	return false
}
