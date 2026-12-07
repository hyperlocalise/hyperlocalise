package aisdk

import (
	"encoding/base64"
	"encoding/json"
	"strconv"
	"strings"
)

// StatePartType is the kind of one decision state part.
type StatePartType string

const (
	StatePartText StatePartType = "text"
	StatePartFile StatePartType = "file"
	StatePartJSON StatePartType = "json"
)

// StatePart is one ordered piece of decision state: text, a JSON value, or
// an inline file. Build parts with TextPart, JSONPart, and FilePart.
//
// AI Gateway sends file parts as inline base64 data only; URL and provider
// references are rejected. Gateway accepts image files today. TypeSafe AI's
// Jev rejects files. See docs/adr/2026-12-07-gemini-decision-model-design.md.
type StatePart struct {
	Type StatePartType
	// Text is set on text parts.
	Text string
	// Value is set on JSON parts.
	Value any
	// MediaType is an IANA media type on file parts, for example image/png.
	MediaType string
	// Filename is optional on file parts.
	Filename string
	// Data is the raw file bytes on file parts.
	Data []byte
}

// TextPart builds a text state part.
func TextPart(text string) StatePart {
	return StatePart{Type: StatePartText, Text: text}
}

// JSONPart builds a JSON state part. value must be JSON-compatible.
func JSONPart(value any) StatePart {
	return StatePart{Type: StatePartJSON, Value: value}
}

// FilePart builds an inline file state part from raw bytes.
func FilePart(mediaType string, data []byte) StatePart {
	return StatePart{Type: StatePartFile, MediaType: mediaType, Data: data}
}

// WithFilename returns a copy of a file part with a filename.
func (p StatePart) WithFilename(filename string) StatePart {
	p.Filename = filename
	return p
}

type wireFileData struct {
	Type string `json:"type"`
	Data string `json:"data"`
}

type wireFilePart struct {
	Type      StatePartType `json:"type"`
	MediaType string        `json:"mediaType"`
	Filename  string        `json:"filename,omitempty"`
	Data      wireFileData  `json:"data"`
}

// MarshalJSON encodes the part in the AI SDK decision state-part shape.
func (p StatePart) MarshalJSON() ([]byte, error) {
	switch p.Type {
	case StatePartText:
		return json.Marshal(struct {
			Type StatePartType `json:"type"`
			Text string        `json:"text"`
		}{p.Type, p.Text})
	case StatePartJSON:
		return json.Marshal(struct {
			Type  StatePartType `json:"type"`
			Value any           `json:"value"`
		}{p.Type, p.Value})
	case StatePartFile:
		return json.Marshal(wireFilePart{
			Type:      p.Type,
			MediaType: p.MediaType,
			Filename:  p.Filename,
			Data: wireFileData{
				Type: "data",
				Data: base64.StdEncoding.EncodeToString(p.Data),
			},
		})
	default:
		return nil, invalidArgument("state part type must be text, file, or json")
	}
}

// HasFileParts reports whether state contains at least one file part.
func HasFileParts(state any) bool {
	parts, ok := stateParts(state)
	if !ok {
		return false
	}
	for _, part := range parts {
		if part.Type == StatePartFile {
			return true
		}
	}
	return false
}

func stateParts(state any) ([]StatePart, bool) {
	switch typed := state.(type) {
	case []StatePart:
		return typed, true
	case StatePart:
		return []StatePart{typed}, true
	case *StatePart:
		if typed == nil {
			return nil, false
		}
		return []StatePart{*typed}, true
	default:
		return nil, false
	}
}

// normalizeState converts the public state forms into ordered parts, as AI
// SDK prepareDecisionState does: a string becomes one text part, explicit
// parts pass through, and any other JSON value becomes one JSON part. Unlike
// the TypeScript SDK, a plain JSON array is wrapped as a JSON part rather
// than read as parts.
func normalizeState(state any) ([]StatePart, error) {
	if parts, ok := stateParts(state); ok {
		if len(parts) == 0 {
			return nil, invalidArgument("state parts must not be empty")
		}
		for i, part := range parts {
			if err := validateStatePart(i, part); err != nil {
				return nil, err
			}
		}
		return parts, nil
	}
	if text, ok := state.(string); ok {
		return []StatePart{TextPart(text)}, nil
	}
	if !isInput(state) {
		return nil, invalidArgument("state must be a string, JSON-compatible object or array, or state parts")
	}
	return []StatePart{JSONPart(state)}, nil
}

func validateStatePart(index int, part StatePart) error {
	prefix := "state[" + strconv.Itoa(index) + "]: "
	switch part.Type {
	case StatePartText:
		return nil
	case StatePartJSON:
		if part.Value == nil || !isJSON(part.Value) {
			return invalidArgument(prefix + "json part value must be JSON-compatible and non-null")
		}
		return nil
	case StatePartFile:
		mediaType := strings.TrimSpace(part.MediaType)
		if mediaType == "" || strings.ContainsAny(mediaType, " \t\r\n") {
			return invalidArgument(prefix + "file part requires a media type such as image/png")
		}
		if len(part.Data) == 0 {
			return invalidArgument(prefix + "file part data must not be empty")
		}
		return nil
	default:
		return invalidArgument(prefix + "state part type must be text, file, or json")
	}
}
