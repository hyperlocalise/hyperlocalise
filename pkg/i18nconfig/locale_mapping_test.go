package config

import (
	"strings"
	"testing"
)

func TestLoadLocaleMapping(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en", "targets": ["pt-BR", "zh-Hans"], "mapping": {"pt-BR": "pt_BR", "zh-Hans": "zh-CN"}},
	  "buckets": {"json": {"files": [{"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}]}},
	  "groups": {"default": {"targets": ["pt-BR"], "buckets": ["json"]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-4.1-mini", "prompt": "x"}}}
	}`)
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if cfg.Locales.Mapping["pt-BR"] != "pt_BR" || cfg.Locales.Mapping["zh-Hans"] != "zh-CN" {
		t.Fatalf("mapping = %#v", cfg.Locales.Mapping)
	}
	schema, err := JSONSchema()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(schema), `"mapping"`) {
		t.Fatal("schema missing locales.mapping")
	}
}

func TestLoadRejectsInvalidLocaleMappingCode(t *testing.T) {
	for name, code := range map[string]string{"empty": "", "slash": "pt/BR", "too long": strings.Repeat("a", LocaleMappingCodeMaxLength+1)} {
		t.Run(name, func(t *testing.T) {
			path := writeConfigFile(t, `{
			  "locales": {"source": "en", "targets": ["pt-BR"], "mapping": {"pt-BR": "`+code+`"}},
			  "buckets": {"json": {"files": [{"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}]}},
			  "groups": {"default": {"targets": ["pt-BR"], "buckets": ["json"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-4.1-mini", "prompt": "x"}}}
			}`)
			_, err := Load(path)
			if err == nil || !strings.Contains(err.Error(), "locales.mapping.pt-BR") {
				t.Fatalf("err = %v, want locales.mapping.pt-BR error", err)
			}
		})
	}
}
