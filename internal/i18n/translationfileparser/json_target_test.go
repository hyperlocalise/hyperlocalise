package translationfileparser

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestMarshalJSONTargetRejectsAFormatJSMessageTheParserRejects(t *testing.T) {
	// The parser fails on a defaultMessage that is not a string, so the writer must not
	// read the file as nested JSON and write keys the parser never gave.
	template := []byte(`{"hello":{"defaultMessage":"Hello"},"count":{"defaultMessage":3}}`)
	if _, err := (JSONParser{}).Parse(template); err == nil {
		t.Fatalf("expected the parser to reject the template")
	}
	if _, err := MarshalJSONTarget("/tmp/messages.json", template, map[string]string{"hello": "Hallo"}, nil); err == nil {
		t.Fatalf("expected the writer to reject the template")
	}
	if _, err := ParseJSONEntriesLenient("/tmp/messages.json", template); err == nil {
		t.Fatalf("expected the lenient reader to reject the template")
	}
}

func TestMarshalJSONTargetSetsDottedKeysInsideArrays(t *testing.T) {
	template := []byte(`{
  "steps": [
    {"Click save.": "Click save.", "nested": [["Deep"]]},
    "Plain"
  ],
  "menu.items": [{"a.b": "Dotted"}]
}`)
	parsed, err := (JSONParser{}).Parse(template)
	if err != nil {
		t.Fatalf("parse template: %v", err)
	}
	values := map[string]string{}
	for key, text := range parsed {
		values[key] = "de:" + text
	}

	content, err := MarshalJSONTarget("/tmp/en.json", template, values, nil)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := `{
  "steps": [
    {
      "Click save.": "de:Click save.",
      "nested": [
        [
          "de:Deep"
        ]
      ]
    },
    "de:Plain"
  ],
  "menu.items": [
    {
      "a.b": "de:Dotted"
    }
  ]
}
`
	if string(content) != want {
		t.Fatalf("unexpected output:\n%s", content)
	}
}

func TestMarshalJSONTargetKeepsNumbersAsWritten(t *testing.T) {
	template := []byte(`{"id": 12345678901234567890, "ratio": 1.0, "big": 1e3, "title": "Ads"}`)
	content, err := MarshalJSONTarget("/tmp/en.json", template, map[string]string{"title": "Anzeigen"}, nil)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := "{\n  \"id\": 12345678901234567890,\n  \"ratio\": 1.0,\n  \"big\": 1e3,\n  \"title\": \"Anzeigen\"\n}\n"
	if string(content) != want {
		t.Fatalf("unexpected output:\n%s", content)
	}
}

func TestMarshalJSONTargetRejectsTrailingContent(t *testing.T) {
	if _, err := MarshalJSONTarget("/tmp/en.json", []byte(`{"a":"b"} {}`), nil, nil); err == nil {
		t.Fatalf("expected trailing content to be rejected")
	}
}

func TestMarshalJSONTargetFormatJSPruneAndUpdate(t *testing.T) {
	template := []byte(`{"keep":{"defaultMessage":"Old"},"drop":{"defaultMessage":"Drop"}}`)
	content, err := MarshalJSONTarget("/tmp/messages.json", template, map[string]string{"keep": "New", "add": "Added"}, map[string]struct{}{"keep": {}, "add": {}})
	if err != nil {
		t.Fatalf("marshal json formatjs: %v", err)
	}

	var payload map[string]map[string]string
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode payload: %v", err)
	}

	if _, ok := payload["drop"]; ok {
		t.Fatalf("expected pruned key drop to be removed")
	}
	if got := payload["keep"]["defaultMessage"]; got != "New" {
		t.Fatalf("keep value mismatch: %q", got)
	}
	if got := payload["add"]["defaultMessage"]; got != "Added" {
		t.Fatalf("add value mismatch: %q", got)
	}
}

func TestMarshalJSONTargetPreservesHTMLSensitiveCharacters(t *testing.T) {
	template := []byte(`{
  "rich.example": {
    "defaultMessage": "Use <tag>main</tag> or Review & approval"
  }
}`)
	content, err := MarshalJSONTarget("/tmp/messages.json", template, map[string]string{
		"rich.example": "Use <tag>main</tag> or Review & approval",
	}, nil)
	if err != nil {
		t.Fatalf("marshal json formatjs: %v", err)
	}

	text := string(content)
	if strings.Contains(text, `\u003`) || strings.Contains(text, `\u0026`) {
		t.Fatalf("expected literal <, >, and &, got escaped output:\n%s", text)
	}
	if !strings.Contains(text, "<tag>main</tag>") {
		t.Fatalf("expected rich text tags in output:\n%s", text)
	}
	if !strings.Contains(text, "Review & approval") {
		t.Fatalf("expected ampersand in output:\n%s", text)
	}
}

func TestMarshalJSONTargetNestedPruneAndUpdate(t *testing.T) {
	template := []byte(`{"home":{"title":"Old","body":"Body"},"meta":1}`)
	values := map[string]string{"home.title": "New", "home.subtitle": "Sub"}
	content, err := MarshalJSONTarget("/tmp/nested.json", template, values, map[string]struct{}{"home.title": {}, "home.subtitle": {}})
	if err != nil {
		t.Fatalf("marshal nested json: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode nested payload: %v", err)
	}

	home := payload["home"].(map[string]any)
	if got := home["title"]; got != "New" {
		t.Fatalf("title mismatch: %v", got)
	}
	if got := home["subtitle"]; got != "Sub" {
		t.Fatalf("subtitle mismatch: %v", got)
	}
	if _, ok := home["body"]; ok {
		t.Fatalf("expected body to be pruned")
	}
	if _, ok := payload["meta"]; !ok {
		t.Fatalf("expected non-string key meta to remain")
	}
}

func TestParseJSONEntriesLenient(t *testing.T) {
	got, err := ParseJSONEntriesLenient("/tmp/messages.json", []byte(`{"hello":{"defaultMessage":"Bonjour"},"bye":{"defaultMessage":"Salut"}}`))
	if err != nil {
		t.Fatalf("parse lenient formatjs: %v", err)
	}
	want := map[string]string{"hello": "Bonjour", "bye": "Salut"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("formatjs entries mismatch\nwant: %#v\n got: %#v", want, got)
	}

	got, err = ParseJSONEntriesLenient("/tmp/messages.json", []byte(`{"app":{"title":"Hello","desc":"World"},"count":1}`))
	if err != nil {
		t.Fatalf("parse lenient nested: %v", err)
	}
	if got["app.title"] != "Hello" || got["app.desc"] != "World" {
		t.Fatalf("nested entries mismatch: %#v", got)
	}
}

func TestParseJSONEntriesLenientIgnoresNonStringLeaves(t *testing.T) {
	got, err := ParseJSONEntriesLenient("/tmp/messages.json", []byte(`{"a":{"s":"x","n":1,"b":true,"arr":["x"],"nil":null}}`))
	if err != nil {
		t.Fatalf("parse lenient non-string leaves: %v", err)
	}
	want := map[string]string{"a.s": "x", "a.arr[0]": "x"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("entries mismatch\nwant: %#v\n got: %#v", want, got)
	}
}

func TestSetExistingLiteralKeyUpdatesFlatDottedKeysInPlace(t *testing.T) {
	payload := map[string]any{
		"figma.k.A": "Branding by",
		"figma.k.B": "Let's Talk",
	}
	setNestedValue(payload, "figma.k.A", "Thương hiệu bởi")
	setNestedValue(payload, "figma.k.B", "Hãy trò chuyện")
	if _, hasNested := payload["figma"]; hasNested {
		t.Fatalf("expected no nested figma object, got %#v", payload["figma"])
	}
	if got := payload["figma.k.A"]; got != "Thương hiệu bởi" {
		t.Fatalf("figma.k.A mismatch: %v", got)
	}
	if got := payload["figma.k.B"]; got != "Hãy trò chuyện" {
		t.Fatalf("figma.k.B mismatch: %v", got)
	}
}

func TestMarshalJSONTargetUpdatesFlatDottedKeysInPlace(t *testing.T) {
	template := []byte(`{"figma.k.A":"Branding by","figma.k.B":"Let's Talk"}`)
	content, err := MarshalJSONTarget("/tmp/figma-vi.json", template, map[string]string{
		"figma.k.A": "Thương hiệu bởi",
		"figma.k.B": "Hãy trò chuyện",
	}, nil)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if _, hasNested := payload["figma"]; hasNested {
		t.Fatalf("expected flat keys only, got nested figma: %#v", payload["figma"])
	}
	if got := payload["figma.k.A"]; got != "Thương hiệu bởi" {
		t.Fatalf("figma.k.A mismatch: %v", got)
	}
}

func TestSetExistingLiteralKeyPrefersFlatLiteralOverNestedCollision(t *testing.T) {
	payload := map[string]any{
		"home.title": "flat",
		"home": map[string]any{
			"title": "nested",
		},
	}
	setNestedValue(payload, "home.title", "updated")
	if got := payload["home.title"]; got != "updated" {
		t.Fatalf("literal home.title mismatch: %v", got)
	}
	home := payload["home"].(map[string]any)
	if got := home["title"]; got != "nested" {
		t.Fatalf("nested home.title should stay unchanged, got %v", got)
	}
}

func TestSetExistingLiteralKeySkipsNonStringLiteralThenUpdatesNested(t *testing.T) {
	payload := map[string]any{
		"home.title": 12,
		"home": map[string]any{
			"title": "nested",
		},
	}
	setNestedValue(payload, "home.title", "updated")
	if got := payload["home.title"]; got != 12 {
		t.Fatalf("non-string literal should stay, got %v", got)
	}
	home := payload["home"].(map[string]any)
	if got := home["title"]; got != "updated" {
		t.Fatalf("nested home.title mismatch: %v", got)
	}
}

func TestSetExistingLiteralKeyUpdatesMixedDottedKeys(t *testing.T) {
	payload := map[string]any{
		"figma": map[string]any{
			"k.A": "Branding by",
		},
	}
	setNestedValue(payload, "figma.k.A", "Thương hiệu bởi")
	figma := payload["figma"].(map[string]any)
	if got := figma["k.A"]; got != "Thương hiệu bởi" {
		t.Fatalf("figma.k.A mismatch: %v", got)
	}
}

func TestSetNestedValueCreatesAndReplacesIntermediateNodes(t *testing.T) {
	payload := map[string]any{"a": "not-an-object"}
	setNestedValue(payload, "a.b.c", "value")
	a := payload["a"].(map[string]any)
	b := a["b"].(map[string]any)
	if got := b["c"]; got != "value" {
		t.Fatalf("nested value mismatch: %v", got)
	}
}

func TestMarshalJSONTargetParsesJSONC(t *testing.T) {
	template := []byte(`{
  // Section comment
  "home": {
    "title": "Old",
  },
}`)
	values := map[string]string{"home.title": "New"}
	content, err := MarshalJSONTarget("/tmp/messages.jsonc", template, values, map[string]struct{}{"home.title": {}})
	if err != nil {
		t.Fatalf("marshal jsonc: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode payload: %v", err)
	}
	home := payload["home"].(map[string]any)
	if got := home["title"]; got != "New" {
		t.Fatalf("title mismatch: %v", got)
	}
}

func TestParseJSONEntriesLenientJSONC(t *testing.T) {
	got, err := ParseJSONEntriesLenient("/tmp/messages.jsonc", []byte(`{
  // comments allowed
  "app": {
    "title": "Hello",
  },
}`))
	if err != nil {
		t.Fatalf("parse lenient jsonc: %v", err)
	}
	if got["app.title"] != "Hello" {
		t.Fatalf("nested entries mismatch: %#v", got)
	}
}

func TestUnmarshalJSONForPathResetsTargetBeforeJSONCRetry(t *testing.T) {
	payload := map[string]any{"stale": "value"}
	err := unmarshalJSONForPath("/tmp/messages.jsonc", []byte(`{
  "first": "one",
  // comment
  "second": "two"
}`), &payload)
	if err != nil {
		t.Fatalf("unmarshal jsonc: %v", err)
	}

	want := map[string]any{"first": "one", "second": "two"}
	if !reflect.DeepEqual(payload, want) {
		t.Fatalf("payload mismatch\nwant: %#v\n got: %#v", want, payload)
	}
}

func TestMarshalJSONTargetPreservesObjectArrayShape(t *testing.T) {
	template := []byte(`{
  "home": {
    "title": "Welcome",
    "steps": [
      {"title": "One", "description": "First"},
      {"title": "Two", "description": "Second"},
      {"title": "Three", "description": "Third"}
    ]
  }
}`)
	values := map[string]string{
		"home.steps[0].title":       "Uno",
		"home.steps[1].description": "Segundo",
	}
	content, err := MarshalJSONTarget("/tmp/nested.json", template, values, nil)
	if err != nil {
		t.Fatalf("marshal nested json with arrays: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode nested payload: %v", err)
	}

	home := payload["home"].(map[string]any)
	steps, ok := home["steps"].([]any)
	if !ok {
		t.Fatalf("expected steps array, got %T", home["steps"])
	}
	if len(steps) != 3 {
		t.Fatalf("expected 3 steps, got %d", len(steps))
	}
	if _, ok := home["steps[0]"]; ok {
		t.Fatalf("expected indexed keys to remain inside steps array")
	}

	first := steps[0].(map[string]any)
	if got := first["title"]; got != "Uno" {
		t.Fatalf("first step title mismatch: %v", got)
	}
	second := steps[1].(map[string]any)
	if got := second["description"]; got != "Segundo" {
		t.Fatalf("second step description mismatch: %v", got)
	}
}

func TestMarshalJSONTargetPrunesArrayStringFields(t *testing.T) {
	template := []byte(`{
  "home": {
    "steps": [
      {"title": "One", "description": "First"},
      {"title": "Two", "description": "Second"},
      {"title": "Three", "description": "Third"}
    ],
    "tags": ["Alpha", "Beta"]
  }
}`)
	values := map[string]string{
		"home.steps[0].title":       "Uno",
		"home.steps[1].description": "Segundo",
	}
	pruneKeys := map[string]struct{}{
		"home.steps[0].title":       {},
		"home.steps[1].description": {},
	}
	content, err := MarshalJSONTarget("/tmp/nested.json", template, values, pruneKeys)
	if err != nil {
		t.Fatalf("marshal nested json with array pruning: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode nested payload: %v", err)
	}

	home := payload["home"].(map[string]any)
	steps := home["steps"].([]any)
	if len(steps) != 3 {
		t.Fatalf("expected 3 steps, got %d", len(steps))
	}

	first := steps[0].(map[string]any)
	if got := first["title"]; got != "Uno" {
		t.Fatalf("first step title mismatch: %v", got)
	}
	if _, ok := first["description"]; ok {
		t.Fatalf("expected first step description to be pruned")
	}

	second := steps[1].(map[string]any)
	if got := second["description"]; got != "Segundo" {
		t.Fatalf("second step description mismatch: %v", got)
	}
	if _, ok := second["title"]; ok {
		t.Fatalf("expected second step title to be pruned")
	}

	third := steps[2].(map[string]any)
	if len(third) != 0 {
		t.Fatalf("expected third step object to be empty after pruning, got %#v", third)
	}

	tags := home["tags"].([]any)
	if len(tags) != 2 {
		t.Fatalf("expected tags array length to be preserved, got %d", len(tags))
	}
	if tags[0] != nil {
		t.Fatalf("expected pruned tags[0] to be nil, got %v", tags[0])
	}
	if tags[1] != nil {
		t.Fatalf("expected pruned tags[1] to be nil, got %v", tags[1])
	}
}

func TestMarshalJSONTargetNestedStringArrayRoundTrip(t *testing.T) {
	template := []byte(`{"rows":[["a","b"],["c"]]}`)
	values := map[string]string{
		"rows[0][0]": "alpha",
		"rows[0][1]": "beta",
		"rows[1][0]": "gamma",
	}
	content, err := MarshalJSONTarget("/tmp/nested.json", template, values, nil)
	if err != nil {
		t.Fatalf("marshal nested string arrays: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode nested payload: %v", err)
	}

	rows := payload["rows"].([]any)
	inner := rows[0].([]any)
	if got := inner[0]; got != "alpha" {
		t.Fatalf("rows[0][0] mismatch: %v", got)
	}
	if got := inner[1]; got != "beta" {
		t.Fatalf("rows[0][1] mismatch: %v", got)
	}
	outer := rows[1].([]any)
	if got := outer[0]; got != "gamma" {
		t.Fatalf("rows[1][0] mismatch: %v", got)
	}
}

func TestMarshalJSONTargetGrowsNestedStringArrayRows(t *testing.T) {
	template := []byte(`{"rows":[[]]}`)
	values := map[string]string{"rows[0][0]": "alpha"}
	content, err := MarshalJSONTarget("/tmp/nested.json", template, values, nil)
	if err != nil {
		t.Fatalf("marshal nested string arrays with growth: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(content, &payload); err != nil {
		t.Fatalf("decode nested payload: %v", err)
	}

	rows := payload["rows"].([]any)
	inner, ok := rows[0].([]any)
	if !ok {
		t.Fatalf("expected rows[0] to be an array, got %T", rows[0])
	}
	if len(inner) != 1 {
		t.Fatalf("expected grown inner row length 1, got %d", len(inner))
	}
	if got := inner[0]; got != "alpha" {
		t.Fatalf("rows[0][0] mismatch: %v", got)
	}
}

func TestParseJSONPathNestedArrayIndices(t *testing.T) {
	segments, err := parseJSONPath("rows[0][1]")
	if err != nil {
		t.Fatalf("parse nested array path: %v", err)
	}
	if len(segments) != 2 || segments[0].key != "rows" || segments[0].index == nil || *segments[0].index != 0 {
		t.Fatalf("unexpected first segment: %#v", segments)
	}
	if segments[1].key != "" || segments[1].index == nil || *segments[1].index != 1 {
		t.Fatalf("unexpected second segment: %#v", segments)
	}
}

func TestParseJSONEntriesLenientCollectsArrayStrings(t *testing.T) {
	got, err := ParseJSONEntriesLenient("/tmp/messages.json", []byte(`{
  "home": {
    "steps": [
      {"title": "One", "description": "First"},
      {"title": "Two", "description": "Second"}
    ],
    "tags": ["Alpha", "Beta"]
  }
}`))
	if err != nil {
		t.Fatalf("parse lenient arrays: %v", err)
	}

	if got["home.steps[0].title"] != "One" {
		t.Fatalf("unexpected home.steps[0].title: %q", got["home.steps[0].title"])
	}
	if got["home.steps[1].description"] != "Second" {
		t.Fatalf("unexpected home.steps[1].description: %q", got["home.steps[1].description"])
	}
	if got["home.tags[0]"] != "Alpha" {
		t.Fatalf("unexpected home.tags[0]: %q", got["home.tags[0]"])
	}
}

func TestSetNestedValueHandlesArrayIndexedPaths(t *testing.T) {
	payload := map[string]any{
		"home": map[string]any{
			"steps": []any{
				map[string]any{"title": "Old", "description": "First"},
			},
		},
	}

	setNestedValue(payload, "home.steps[0].title", "New title")
	setNestedValue(payload, "home.tags[0]", "Alpha")

	home := payload["home"].(map[string]any)
	steps := home["steps"].([]any)
	first := steps[0].(map[string]any)
	if got := first["title"]; got != "New title" {
		t.Fatalf("step title mismatch: %v", got)
	}
	tags := home["tags"].([]any)
	if got := tags[0]; got != "Alpha" {
		t.Fatalf("tags[0] mismatch: %v", got)
	}
}

func TestMarshalJSONTargetReadsATemplateWithAByteOrderMark(t *testing.T) {
	template := []byte("\ufeff{\"home\":{\"title\":\"Hello\"}}")
	content, err := MarshalJSONTarget("en.json", template, map[string]string{"home.title": "Hallo"}, nil)
	if err != nil {
		t.Fatalf("marshal json with byte order mark: %v", err)
	}
	if !strings.Contains(string(content), `"title": "Hallo"`) {
		t.Fatalf("translation missing:\n%s", content)
	}
}
