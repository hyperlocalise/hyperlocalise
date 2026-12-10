package translationfileparser

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestMarshalJSONIndentInTemplateOrderKeepsTemplateKeyOrder(t *testing.T) {
	template := []byte(`{
  // numeric and non-alphabetical keys
  "zeta": {"b": "1", "a": "2"},
  "2": ["x", {"y": "3", "w": "4"}],
  "1": "one",
  "alpha": {}
}`)
	var payload map[string]any
	if err := json.Unmarshal([]byte(`{"alpha":{},"1":"one","2":["x",{"w":"4","y":"3"}],"zeta":{"a":"2","b":"1"},"new":"<b>&</b>"}`), &payload); err != nil {
		t.Fatal(err)
	}

	got, err := MarshalJSONIndentInTemplateOrder(payload, template)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	want := `{
  "zeta": {
    "b": "1",
    "a": "2"
  },
  "2": [
    "x",
    {
      "y": "3",
      "w": "4"
    }
  ],
  "1": "one",
  "alpha": {},
  "new": "<b>&</b>"
}
`
	if string(got) != want {
		t.Fatalf("got:\n%s\nwant:\n%s", got, want)
	}
}

func TestMarshalJSONIndentInTemplateOrderMatchesSortedOutputWithoutTemplate(t *testing.T) {
	payload := map[string]any{"b": map[string]any{"d": 1.5, "c": nil}, "a": []any{true, "x"}}
	sorted, err := MarshalJSONIndent(payload)
	if err != nil {
		t.Fatal(err)
	}
	got, err := MarshalJSONIndentInTemplateOrder(payload, []byte("not json"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(sorted) {
		t.Fatalf("got:\n%s\nwant:\n%s", got, sorted)
	}
}

func TestParseSourceWithImportOptionsReadsIncludedJSONValues(t *testing.T) {
	content := []byte(`{
  "zeta_banner": {"content": "Trade", "context": "Headline", "char_limit": 40},
  "content": {"content": "Join now", "context": "Button", "char_limit": "12"}
}`)
	opts := ImportOptions{JSON: JSONImportOptions{
		KeyPaths:             []string{"*.content"},
		ContextFields:        []string{"context"},
		CharacterLimitFields: []string{"char_limit"},
	}}

	values, contexts, err := NewDefaultStrategy().ParseSourceWithImportOptions("records.json", content, "en", opts)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if want := map[string]string{"zeta_banner.content": "Trade", "content.content": "Join now"}; !reflect.DeepEqual(values, want) {
		t.Fatalf("values = %#v, want %#v", values, want)
	}
	if want := map[string]string{
		"zeta_banner.content": "Headline\nMaximum length: 40 characters.",
		"content.content":     "Button\nMaximum length: 12 characters.",
	}; !reflect.DeepEqual(contexts, want) {
		t.Fatalf("contexts = %#v, want %#v", contexts, want)
	}
}

func TestJSONImportFiltersThatReadNothingKeepTheUnfilteredReading(t *testing.T) {
	content := []byte(`{"a": {"content": "Hello", "context": "Greeting"}}`)

	entries, err := (JSONParser{}).ParseIngestEntries(content, JSONImportOptions{
		KeyPaths:      []string{"*.missing"},
		ContextFields: []string{"context"},
	})
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if len(entries) != 2 || entries["a.content"].Text != "Hello" || entries["a.context"].Text != "Greeting" {
		t.Fatalf("entries = %#v, want the unfiltered reading", entries)
	}
}
