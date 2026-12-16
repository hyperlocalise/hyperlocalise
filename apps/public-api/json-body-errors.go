package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
)

// Reasons in an invalid_body error's details, next to the field they name.
const (
	fieldReasonUnknown = "unknown_field"
	fieldReasonType    = "invalid_type"
	fieldReasonValue   = "invalid_value"
)

// writeFieldError writes a 400 invalid_body error that names the refused field and why, in the
// error shape every /v1 route uses: details carries the field and the reason.
func writeFieldError(w http.ResponseWriter, field, reason, message string) {
	servicelog.NoteCode(w, "invalid_body")
	writeJSON(w, http.StatusBadRequest, struct {
		Error   string            `json:"error"`
		Message string            `json:"message"`
		Details map[string]string `json:"details"`
	}{"invalid_body", message, map[string]string{"field": field, "reason": reason}})
}

// writeDecodeError explains why a JSON body did not decode into dst: an unknown field, a value
// of the wrong type, or a body that is not a JSON object at all.
func writeDecodeError(w http.ResponseWriter, err error, dst any, raw []byte) {
	var typeErr *json.UnmarshalTypeError
	if errors.As(err, &typeErr) {
		path := typeErr.Field
		if path == "" {
			// encoding/json drops the path of an error a custom UnmarshalJSON returns, so find
			// the field again; a body that is not an object has no field to name.
			path = failingTopLevelField(reflect.TypeOf(dst), raw)
		}
		if path == "" {
			writeError(w, http.StatusBadRequest, "invalid_body", "Request body must be a JSON object")
			return
		}
		field, expected := resolveJSONField(reflect.TypeOf(dst), path)
		if expected == nil || isJSONUnmarshaler(expected) {
			expected = typeErr.Type
		}
		writeFieldError(w, field, fieldReasonType,
			fmt.Sprintf("%s must be %s, not %s", field, describeJSONType(expected), jsonValueKind(typeErr.Value)))
		return
	}
	// encoding/json has no typed error for an unknown field, only this message.
	if name, ok := strings.CutPrefix(err.Error(), `json: unknown field "`); ok {
		field := strings.TrimSuffix(name, `"`)
		writeFieldError(w, field, fieldReasonUnknown,
			fmt.Sprintf("%s is not a field this request accepts", field))
		return
	}
	writeError(w, http.StatusBadRequest, "invalid_body", "Request body must be a valid JSON object")
}

// resolveJSONField turns encoding/json's field path into the path a caller sent, dropping the
// names of embedded structs (json reports "ProjectRequest.name" for a promoted "name"). It also
// returns the declared type at that path, nil when the path leaves the struct's known fields.
func resolveJSONField(t reflect.Type, path string) (string, reflect.Type) {
	var out []string
	segments := strings.Split(path, ".")
	for i := 0; i < len(segments); i++ {
		segment := segments[i]
		t = derefType(t)
		switch {
		case t != nil && t.Kind() == reflect.Struct:
			if embedded, ok := embeddedStruct(t, segment); ok {
				t = embedded
				continue
			}
			field, ok := structFieldByJSONName(t, segment)
			if !ok {
				return strings.Join(append(out, segments[i:]...), "."), nil
			}
			out = append(out, segment)
			t = field
		case t != nil && (t.Kind() == reflect.Map || t.Kind() == reflect.Slice || t.Kind() == reflect.Array):
			// A map key, or an array index as encoding/json reports it ("targetLocales.0").
			out = append(out, segment)
			t = t.Elem()
		default:
			return strings.Join(append(out, segments[i:]...), "."), nil
		}
	}
	return strings.Join(out, "."), t
}

// failingTopLevelField decodes each top-level member of raw on its own into its field's type
// and returns the first, by name, that fails. It returns "" when raw is not an object.
func failingTopLevelField(t reflect.Type, raw []byte) string {
	t = derefType(t)
	if t == nil || t.Kind() != reflect.Struct {
		return ""
	}
	var members map[string]json.RawMessage
	if json.Unmarshal(raw, &members) != nil {
		return ""
	}
	names := make([]string, 0, len(members))
	for name := range members {
		names = append(names, name)
	}
	slices.Sort(names)
	for _, name := range names {
		fieldType, ok := structFieldByJSONName(t, name)
		if !ok {
			continue
		}
		if json.Unmarshal(members[name], reflect.New(fieldType).Interface()) != nil {
			return name
		}
	}
	return ""
}

func derefType(t reflect.Type) reflect.Type {
	for t != nil && t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	return t
}

// embeddedStruct finds an untagged embedded struct by its Go name.
func embeddedStruct(t reflect.Type, name string) (reflect.Type, bool) {
	field, ok := t.FieldByName(name)
	if !ok || !field.Anonymous || field.Tag.Get("json") != "" || derefType(field.Type).Kind() != reflect.Struct {
		return nil, false
	}
	return field.Type, true
}

// structFieldByJSONName finds the field encoding/json would decode name into, matching case
// the way it does: an exact name first, then one that differs only in case.
func structFieldByJSONName(t reflect.Type, name string) (reflect.Type, bool) {
	if found, ok := structFieldMatching(t, func(key string) bool { return key == name }); ok {
		return found, true
	}
	return structFieldMatching(t, func(key string) bool { return strings.EqualFold(key, name) })
}

func structFieldMatching(t reflect.Type, match func(string) bool) (reflect.Type, bool) {
	for i := 0; i < t.NumField(); i++ {
		field := t.Field(i)
		tag, _, _ := strings.Cut(field.Tag.Get("json"), ",")
		if tag == "-" {
			continue
		}
		if embedded := derefType(field.Type); field.Anonymous && tag == "" && embedded.Kind() == reflect.Struct {
			if found, ok := structFieldMatching(embedded, match); ok {
				return found, true
			}
			continue
		}
		if !field.IsExported() {
			continue
		}
		key := tag
		if key == "" {
			key = field.Name
		}
		if match(key) {
			return field.Type, true
		}
	}
	return nil, false
}

// describeJSONType names a Go type as the JSON a caller should send for it.
func describeJSONType(t reflect.Type) string {
	t = derefType(t)
	if t == nil {
		return "a valid value"
	}
	if isJSONUnmarshaler(t) {
		return "a valid value"
	}
	switch t.Kind() {
	case reflect.String:
		return "a string"
	case reflect.Bool:
		return "a boolean"
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return "an integer"
	case reflect.Float32, reflect.Float64:
		return "a number"
	case reflect.Slice, reflect.Array:
		elem := describeJSONType(t.Elem())
		if elem == "a valid value" {
			return "an array"
		}
		return "an array of " + plural(elem)
	case reflect.Map, reflect.Struct:
		return "an object"
	default:
		return "a valid value"
	}
}

func plural(article string) string {
	_, noun, _ := strings.Cut(article, " ")
	if noun == "" {
		return article
	}
	return noun + "s"
}

func isJSONUnmarshaler(t reflect.Type) bool {
	unmarshaler := reflect.TypeFor[json.Unmarshaler]()
	t = derefType(t)
	return t != nil && (t.Implements(unmarshaler) || reflect.PointerTo(t).Implements(unmarshaler))
}

// jsonValueKind names the value json.UnmarshalTypeError reports the caller sent: a JSON kind, or
// "number 1.5" for a number that does not fit the field.
func jsonValueKind(value string) string {
	if number, ok := strings.CutPrefix(value, "number "); ok {
		return number
	}
	switch value {
	case "bool":
		return "a boolean"
	case "array", "object":
		return "an " + value
	case "string", "number":
		return "a " + value
	default:
		return value
	}
}
