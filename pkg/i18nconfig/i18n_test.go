package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLoad(t *testing.T) {
	testCases := []struct {
		name        string
		content     string
		errContains string
	}{
		{
			name: "valid full config with jsonc comments",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["es-ES", "fr-FR", "de-DE"],
			    "fallbacks": {
			      // source is implicit fallback base
			      "fr-FR": ["es-ES"]
			    }
			  },
			  "buckets": {
			    "ui": {
			      "files": [
			        {
			          "from": "content/ui/{{source}}/strings.json",
			          "to": "dist/ui/{{target}}/strings.json"
			        },
			        {
			          "from": "content/ui/shared.json",
			          "to": "dist/ui/shared.{{target}}.json"
			        }
			      ]
			    },
			    "docs": {
			      "files": [
			        {
			          "from": "content/docs/{{target}}/guide.md",
			          "to": "dist/docs/{{target}}/guide.md"
			        }
			      ]
			    }
			  },
			  "groups": {
			    "modern": {
			      "targets": ["es-ES", "fr-FR"],
			      "buckets": ["ui"]
			    },
			    "docs-team": {
			      "targets": ["de-DE"],
			      "buckets": ["docs"]
			    }
			  },
			  "llm": {
			    "profiles": {
			      "default": {
			        "provider": "openai",
			        "model": "xmt-std",
			        "prompt": "Translate from {{source}} to {{target}}:\n\n{{input}}"
			      },
			      "verbose": {
			        "provider": "openai",
			        "model": "xmt-std",
			        "prompt": "Translate from {{source}} to {{target}} with richer context:\n\n{{input}}"
			      },
			      "precise": {
			        "provider": "openai",
			        "model": "xmt-std",
			        "prompt": "Translate from {{source}} to {{target}} precisely:\n\n{{input}}"
			      }
			    },
			    "rules": [
			      {"priority": 100, "group": "modern", "profile": "precise"},
			      {"priority": 50, "group": "docs-team", "profile": "verbose"}
			    ]
			  }
			}`,
		},
		{
			name: "valid group with empty targets",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": [], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid group with empty buckets",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": []}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm profile without prompts",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x"}}}
			}`,
		},
		{
			name: "valid llm provider azure openai",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "azure_openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider lmstudio",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "lmstudio", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider groq",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "groq", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider mistral",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "mistral", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider openrouter",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openrouter", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider ai_gateway",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "ai_gateway", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider ollama",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "ollama", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider gemini",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "gemini", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider anthropic",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "anthropic", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm provider bedrock",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "bedrock", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid llm context memory profile",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {
			    "profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}},
			    "context_memory": {"provider": "ollama", "model": "qwen2.5:7b"}
			  }
			}`,
		},
		{
			name: "valid locale copies from sibling target",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["en-GB", "en-AU"],
			    "copies": {"en-AU": "en-GB"}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["en-GB", "en-AU"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid locale copies from source",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["en-AU"],
			    "copies": {"en-AU": "en-US"}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["en-AU"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "invalid unknown field rejected",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}], "unknown": true}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "unknown field",
		},
		{
			name: "invalid source in targets",
			content: `{
			  "locales": {"source": "en-US", "targets": ["en-US", "es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "source locale",
		},
		{
			name: "invalid fallback key not in targets",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["es-ES"],
			    "fallbacks": {"fr-FR": ["en-US"]}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "fallback key",
		},
		{
			name: "invalid fallback candidate not in targets or source",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["es-ES", "fr-FR"],
			    "fallbacks": {"fr-FR": ["it-IT"]}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "must be in locales.targets or locales.source",
		},
		{
			name: "invalid fallback cycle",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["es-ES", "fr-FR"],
			    "fallbacks": {"es-ES": ["fr-FR"], "fr-FR": ["es-ES"]}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "cycle detected",
		},
		{
			name: "invalid copies key not in targets",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["en-GB"],
			    "copies": {"en-AU": "en-GB"}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["en-GB"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "copy key must exist in locales.targets",
		},
		{
			name: "invalid copies empty origin",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["en-AU"],
			    "copies": {"en-AU": ""}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["en-AU"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "origin must not be empty",
		},
		{
			name: "invalid copies self reference",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["en-AU"],
			    "copies": {"en-AU": "en-AU"}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["en-AU"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "self-reference is not allowed",
		},
		{
			name: "invalid copies origin not in targets or source",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["en-AU"],
			    "copies": {"en-AU": "en-GB"}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["en-AU"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "must be in locales.targets or locales.source",
		},
		{
			name: "invalid copies origin is itself a copy",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["en-GB", "en-AU", "en-NZ"],
			    "copies": {"en-AU": "en-GB", "en-NZ": "en-AU"}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["en-GB"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "is itself a copy locale",
		},
		{
			name: "invalid copies combined with fallbacks on same locale",
			content: `{
			  "locales": {
			    "source": "en-US",
			    "targets": ["en-GB", "en-AU"],
			    "fallbacks": {"en-AU": ["en-GB"]},
			    "copies": {"en-AU": "en-GB"}
			  },
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["en-GB"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "must not also be set in locales.fallbacks",
		},
		{
			name: "invalid empty buckets",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "buckets: must not be empty",
		},
		{
			name: "invalid bucket files empty",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": []}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "files: must not be empty",
		},
		{
			name: "invalid bucket file mapping missing from",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: ".from: must not be empty",
		},
		{
			name: "valid bucket file mapping same suffix md",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "content/about.md", "to": "content/about.es.md"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid bucket file mapping same suffix json",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "lang/en.json", "to": "lang/es.json"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid bucket file mapping image suffix conversion",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "assets/banner.png", "to": "assets/banner.es.webp"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid bucket file mapping same suffix no extension",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "Dockerfile", "to": "Dockerfile"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "invalid bucket file mapping suffix mismatch md to txt",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "content/about.md", "to": "content/about.txt"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "file suffix mismatch",
		},
		{
			name: "invalid bucket file mapping suffix mismatch json to md",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "lang/en.json", "to": "lang/en.md"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "file suffix mismatch",
		},
		{
			name: "invalid bucket file mapping suffix mismatch no ext to ext",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "Makefile", "to": "Makefile.md"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "file suffix mismatch",
		},
		{
			name: "invalid bucket file mapping suffix mismatch ext to no ext",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "about.md", "to": "about"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "file suffix mismatch",
		},
		{
			name: "valid bucket file mapping no extension in dotted directory",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "v1.5/Makefile", "to": "v2.0/Makefile"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "valid bucket file mapping same extension in dotted directory",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "my.project/config.yaml", "to": "my.project/config.es.yaml"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
		},
		{
			name: "invalid group targets and buckets both empty",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": [], "buckets": []}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "cannot both be empty",
		},
		{
			name: "invalid group unknown bucket",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["docs"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "must exist in buckets",
		},
		{
			name: "invalid group unknown locale target",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["de-DE"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "must exist in locales.targets",
		},
		{
			name: "invalid llm missing default profile",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"verbose": {"provider": "openai", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "llm.profiles.default: is required",
		},
		{
			name: "invalid llm unsupported provider",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {"profiles": {"default": {"provider": "unsupported", "model": "x", "prompt": "p"}}}
			}`,
			errContains: "unsupported provider",
		},
		{
			name: "invalid llm context memory missing model",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {
			    "profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}},
			    "context_memory": {"provider": "ollama"}
			  }
			}`,
			errContains: "llm.context_memory.model: must not be empty",
		},
		{
			name: "invalid llm context memory unsupported provider",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {
			    "profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}},
			    "context_memory": {"provider": "unsupported", "model": "m"}
			  }
			}`,
			errContains: "llm.context_memory.provider: unsupported provider",
		},
		{
			name: "invalid llm context memory empty provider",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {
			    "profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}},
			    "context_memory": {"provider": "   ", "model": "m"}
			  }
			}`,
			errContains: "llm.context_memory.provider: must not be empty",
		},
		{
			name: "invalid llm rule unknown group",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {
			    "profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}},
			    "rules": [{"priority": 1, "group": "missing", "profile": "default"}]
			  }
			}`,
			errContains: "unknown group",
		},
		{
			name: "invalid llm rule unknown profile",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {
			    "profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}},
			    "rules": [{"priority": 1, "group": "g", "profile": "missing"}]
			  }
			}`,
			errContains: "unknown profile",
		},
		{
			name: "invalid llm rule negative priority",
			content: `{
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "groups": {"g": {"targets": ["es-ES"], "buckets": ["ui"]}},
			  "llm": {
			    "profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}},
			    "rules": [{"priority": -1, "group": "g", "profile": "default"}]
			  }
			}`,
			errContains: "must be >= 0",
		},
		{
			name: "invalid pinned cli version",
			content: `{
			  "version": "1.2.3",
			  "locales": {"source": "en-US", "targets": ["es-ES"]},
			  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
			  "llm": {"profiles": {"default": {"provider": "openai", "model": "x"}}}
			}`,
			errContains: "version:",
		},
	}

	for _, tc := range testCases {
		tc := tc

		t.Run(tc.name, func(t *testing.T) {
			path := writeConfigFile(t, tc.content)

			_, err := Load(path)
			if tc.errContains == "" {
				if err != nil {
					t.Fatalf("load config: %v", err)
				}

				return
			}

			if err == nil {
				t.Fatalf("expected error containing %q", tc.errContains)
			}

			if !strings.Contains(err.Error(), tc.errContains) {
				t.Fatalf("unexpected error: got %q want substring %q", err.Error(), tc.errContains)
			}
		})
	}
}

func TestLoadRejectsTrailingJSON(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
	  "groups": {"g": {"targets": ["fr-FR"], "buckets": ["ui"]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
	}
	{}`)

	_, err := Load(path)
	if err == nil {
		t.Fatal("expected trailing JSON decode error")
	}

	if !strings.Contains(err.Error(), "unexpected trailing JSON value") {
		t.Fatalf("unexpected error: got %q", err.Error())
	}
}

func TestLoadAcceptsBlockComments(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "ui": {
	      "files": [
	        {"from": "a", "to": "b"}
	      ]
	    }
	  },
	  /* this block comment should be stripped */
	  "groups": {
	    "g": {
	      "targets": ["fr-FR"],
	      "buckets": ["ui"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "x",
	        "prompt": "p"
	      }
	    }
	  }
	}`)

	if _, err := Load(path); err != nil {
		t.Fatalf("load config with block comments: %v", err)
	}
}

func TestLoadAcceptsOptionalSystemAndUserPrompt(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
	  "groups": {"g": {"targets": ["fr-FR"], "buckets": ["ui"]}},
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "x",
	        "prompt": "Translate {{input}}",
	        "system_prompt": "System {{source}} -> {{target}}",
	        "user_prompt": "User: {{input}}"
	      }
	    }
	  }
	}`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load config with optional prompt fields: %v", err)
	}

	profile := cfg.LLM.Profiles["default"]
	if profile.SystemPrompt == "" {
		t.Fatalf("expected system_prompt to be loaded")
	}
	if profile.UserPrompt == "" {
		t.Fatalf("expected user_prompt to be loaded")
	}
}

func TestLoadRejectsUnterminatedBlockComment(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  /* broken
	  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
	  "groups": {"g": {"targets": ["fr-FR"], "buckets": ["ui"]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
	}`)

	_, err := Load(path)
	if err == nil {
		t.Fatal("expected comment parsing error")
	}

	if !strings.Contains(err.Error(), "unexpected EOF") && !strings.Contains(err.Error(), "invalid character '/' looking for beginning of object key string") {
		t.Fatalf("unexpected error: got %q", err.Error())
	}
}

func TestLoadUsesDefaultPathWhenEmpty(t *testing.T) {
	tempDir := t.TempDir()

	originalWD, err := os.Getwd()
	if err != nil {
		t.Fatalf("get working directory: %v", err)
	}

	t.Cleanup(func() {
		if chdirErr := os.Chdir(originalWD); chdirErr != nil {
			t.Fatalf("restore working directory: %v", chdirErr)
		}
	})

	if err := os.Chdir(tempDir); err != nil {
		t.Fatalf("change working directory: %v", err)
	}

	defaultPath := filepath.Join(tempDir, "i18n.jsonc")
	content := `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  "buckets": {"ui": {"files": [{"from": "a", "to": "b"}]}},
	  "groups": {"g": {"targets": ["fr-FR"], "buckets": ["ui"]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "x", "prompt": "p"}}}
	}`

	if err := os.WriteFile(defaultPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write default config file: %v", err)
	}

	if _, err := Load(""); err != nil {
		t.Fatalf("load config from default path: %v", err)
	}
}

func TestLoadIgnoresHiddenJSONCPathWhenDefaultMissing(t *testing.T) {
	tempDir := t.TempDir()

	originalWD, err := os.Getwd()
	if err != nil {
		t.Fatalf("get working directory: %v", err)
	}

	t.Cleanup(func() {
		if chdirErr := os.Chdir(originalWD); chdirErr != nil {
			t.Fatalf("restore working directory: %v", chdirErr)
		}
	})

	if err := os.Chdir(tempDir); err != nil {
		t.Fatalf("change working directory: %v", err)
	}

	jsoncPath := filepath.Join(tempDir, ".i18n.jsonc")
	jsoncContent := `{
	  // hidden default file
	  "locales": {
	    "source": "en-US",
	    "targets": ["de-DE"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "all": {
	      "targets": ["de-DE"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "jsonc-model",
	        "prompt": "Translate"
	      }
	    }
	  }
	}`

	if err := os.WriteFile(jsoncPath, []byte(jsoncContent), 0o600); err != nil {
		t.Fatalf("write jsonc config file: %v", err)
	}

	_, err = Load("")
	if err == nil {
		t.Fatal("expected load to fail when only .i18n.jsonc exists")
	}

	if !strings.Contains(err.Error(), "open i18n config") {
		t.Fatalf("unexpected error: got %q", err.Error())
	}
	if !strings.Contains(err.Error(), "i18n.yml") {
		t.Fatalf("expected missing-config error to mention i18n.yml, got %q", err.Error())
	}
	if strings.Contains(err.Error(), "i18n.jsonc") {
		t.Fatalf("expected missing-config error not to mention i18n.jsonc, got %q", err.Error())
	}
}

func TestLoadParsesJSONCFile(t *testing.T) {
	path := writeConfigFile(t, `{
	  // comment
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "all": {
	      "targets": ["fr-FR"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "gpt-4.1-mini",
	        "prompt": "Translate from {source} to {target}."
	      }
	    }
	  }
	}`)

	if _, err := Load(path); err != nil {
		t.Fatalf("load jsonc config: %v", err)
	}
}

func TestJSONSchema(t *testing.T) {
	schemaBytes, err := JSONSchema()
	if err != nil {
		t.Fatalf("generate schema: %v", err)
	}

	var schema map[string]any
	if err := json.Unmarshal(schemaBytes, &schema); err != nil {
		t.Fatalf("decode schema: %v", err)
	}

	if got, ok := schema["additionalProperties"].(bool); !ok || got {
		t.Fatalf("schema.additionalProperties should be false")
	}
}

func TestLoadAllowsOptionalStorageConfig(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "default": {
	      "targets": ["fr-FR"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "gpt-4.1-mini",
	        "prompt": "Translate from {source} to {target}."
	      }
	    }
	  },
	  "storage": {
	    "adapter": "poeditor",
	    "config": {"projectID":"123"}
	  }
	}`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load config with storage: %v", err)
	}
	if cfg.Storage == nil || cfg.Storage.Adapter != "poeditor" {
		t.Fatalf("unexpected storage config: %+v", cfg.Storage)
	}
}

func TestLoadAllowsOptionalHyperlocaliseConfig(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "default": {
	      "targets": ["fr-FR"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "gpt-4.1-mini",
	        "prompt": "Translate from {source} to {target}."
	      }
	    }
	  },
	  "hyperlocalise": {
	    "project_id": "project_123",
	    "api_base_url": "https://api.hyperlocalise.com/api"
	  },
	  "storage": {
	    "adapter": "poeditor",
	    "config": {"projectID":"123"}
	  }
	}`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load config with hyperlocalise: %v", err)
	}
	if cfg.Hyperlocalise == nil {
		t.Fatalf("expected hyperlocalise config")
	}
	if cfg.Hyperlocalise.APIKeyEnv != "HYPERLOCALISE_API_KEY" {
		t.Fatalf("unexpected api key env: %q", cfg.Hyperlocalise.APIKeyEnv)
	}
	if cfg.Storage == nil || cfg.Storage.Adapter != "poeditor" {
		t.Fatalf("expected storage config to remain available: %+v", cfg.Storage)
	}
}

func TestLoadRejectsEmptyStorageAdapter(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "default": {
	      "targets": ["fr-FR"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "gpt-4.1-mini",
	        "prompt": "Translate from {source} to {target}."
	      }
	    }
	  },
	  "storage": {
	    "adapter": "  ",
	    "config": {"projectID":"123"}
	  }
	}`)

	_, err := Load(path)
	if err == nil || !strings.Contains(err.Error(), "storage.adapter") {
		t.Fatalf("expected storage adapter validation error, got %v", err)
	}
}

func TestLoadAppliesCacheDefaultsWhenOmitted(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "default": {
	      "targets": ["fr-FR"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "gpt-4.1-mini",
	        "prompt": "Translate"
	      }
	    }
	  }
	}`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}

	if cfg.Cache.Enabled {
		t.Fatal("cache should be disabled by default")
	}
	if cfg.Cache.Endpoint != "" {
		t.Fatalf("unexpected cache.endpoint default: %q", cfg.Cache.Endpoint)
	}
	if cfg.Cache.ProjectKeyEnv != "" {
		t.Fatalf("unexpected cache.project_key_env default: %q", cfg.Cache.ProjectKeyEnv)
	}
	if cfg.Cache.TimeoutSeconds != 0 {
		t.Fatalf("unexpected cache.timeout_seconds default: %d", cfg.Cache.TimeoutSeconds)
	}
}

func TestLoadRejectsEnabledCacheWithoutEndpoint(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "default": {
	      "targets": ["fr-FR"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "gpt-4.1-mini",
	        "prompt": "Translate"
	      }
	    }
	  },
	  "cache": {
	    "enabled": true,
	    "project_key_env": "HYPERLOCALISE_CACHE_PROJECT_KEY"
	  }
	}`)

	_, err := Load(path)
	if err == nil || !strings.Contains(err.Error(), "cache.endpoint") {
		t.Fatalf("expected cache endpoint validation error, got %v", err)
	}
}

func TestLoadRejectsEnabledCacheWithoutProjectKeyEnv(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "default": {
	      "targets": ["fr-FR"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "gpt-4.1-mini",
	        "prompt": "Translate"
	      }
	    }
	  },
	  "cache": {
	    "enabled": true,
	    "endpoint": "dns:///cache.internal:443"
	  }
	}`)

	_, err := Load(path)
	if err == nil || !strings.Contains(err.Error(), "cache.project_key_env") {
		t.Fatalf("expected cache project_key_env validation error, got %v", err)
	}
}

func TestLoadRejectsNegativeCacheTimeout(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {
	    "source": "en-US",
	    "targets": ["fr-FR"]
	  },
	  "buckets": {
	    "json": {
	      "files": [
	        {"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}
	      ]
	    }
	  },
	  "groups": {
	    "default": {
	      "targets": ["fr-FR"],
	      "buckets": ["json"]
	    }
	  },
	  "llm": {
	    "profiles": {
	      "default": {
	        "provider": "openai",
	        "model": "gpt-4.1-mini",
	        "prompt": "Translate"
	      }
	    }
	  },
	  "cache": {
	    "enabled": true,
	    "endpoint": "dns:///cache.internal:443",
	    "project_key_env": "HYPERLOCALISE_CACHE_PROJECT_KEY",
	    "timeout_seconds": -1
	  }
	}`)

	_, err := Load(path)
	if err == nil || !strings.Contains(err.Error(), "cache.timeout_seconds") {
		t.Fatalf("expected cache timeout validation error, got %v", err)
	}
}

func TestLoadYAML(t *testing.T) {
	path := writeConfigFileNamed(t, "config.yml", `
locales:
  source: en-US
  targets:
    - fr-FR
buckets:
  ui:
    files:
      - from: lang/{{source}}.json
        to: lang/{{target}}.json
groups:
  default:
    targets:
      - fr-FR
    buckets:
      - ui
llm:
  profiles:
    default:
      provider: openai
      model: gpt-4.1-mini
      system_prompt: You are a localization expert.
cache:
  enabled: true
  endpoint: dns:///cache.internal:443
  project_key_env: HYPERLOCALISE_CACHE_PROJECT_KEY
`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load yaml config: %v", err)
	}

	if cfg.Locales.Source != "en-US" {
		t.Fatalf("source locale=%q, want en-US", cfg.Locales.Source)
	}
	if got := cfg.LLM.Profiles["default"].SystemPrompt; got != "You are a localization expert." {
		t.Fatalf("system prompt=%q", got)
	}
	if got := cfg.Cache.Endpoint; got != "dns:///cache.internal:443" {
		t.Fatalf("cache endpoint=%q", got)
	}
	if got := cfg.Cache.ProjectKeyEnv; got != "HYPERLOCALISE_CACHE_PROJECT_KEY" {
		t.Fatalf("cache project key env=%q", got)
	}
}

func TestLoadYAMLLocaleCopies(t *testing.T) {
	path := writeConfigFileNamed(t, "config.yml", `
locales:
  source: en-US
  targets:
    - en-GB
    - en-AU
  copies:
    en-AU: en-GB
buckets:
  ui:
    files:
      - from: lang/{{source}}.json
        to: lang/{{target}}.json
llm:
  profiles:
    default:
      provider: openai
      model: gpt-4.1-mini
`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load yaml config: %v", err)
	}
	if got := cfg.Locales.Copies["en-AU"]; got != "en-GB" {
		t.Fatalf("copies[en-AU]=%q, want en-GB", got)
	}
	origin, ok := cfg.Locales.CopyOrigin("en-AU")
	if !ok || origin != "en-GB" {
		t.Fatalf("CopyOrigin(en-AU)=(%q, %t), want (en-GB, true)", origin, ok)
	}
	if _, ok := cfg.Locales.CopyOrigin("en-GB"); ok {
		t.Fatalf("CopyOrigin(en-GB) should be unset")
	}
}

func TestLoadDefaultsToYAMLBeforeJSONC(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)

	if err := os.WriteFile(filepath.Join(dir, defaultConfigJSONCPath), []byte(`{
  "locales": {"source": "en-US", "targets": ["fr-FR"]},
  "buckets": {"ui": {"files": [{"from": "jsonc", "to": "jsonc"}]}},
  "groups": {"default": {"targets": ["fr-FR"], "buckets": ["ui"]}},
  "llm": {"profiles": {"default": {"provider": "openai", "model": "jsonc"}}}
}`), 0o600); err != nil {
		t.Fatalf("write jsonc config: %v", err)
	}

	if err := os.WriteFile(filepath.Join(dir, defaultConfigYAMLPath), []byte(`
locales:
  source: en-US
  targets:
    - fr-FR
buckets:
  ui:
    files:
      - from: yaml
        to: yaml
groups:
  default:
    targets:
      - fr-FR
    buckets:
      - ui
llm:
  profiles:
    default:
      provider: openai
      model: yaml
`), 0o600); err != nil {
		t.Fatalf("write yaml config: %v", err)
	}

	cfg, err := Load("")
	if err != nil {
		t.Fatalf("load default config: %v", err)
	}

	if got := cfg.Buckets["ui"].Files[0].From; got != "yaml" {
		t.Fatalf("bucket source path=%q, want yaml", got)
	}
}

func TestLoadAppliesImplicitDefaultGroupWhenGroupsOmitted(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  "buckets": {"ui": {"files": [{"from": "src/{{source}}.json", "to": "dist/{{target}}.json"}]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-5.2"}}}
	}`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load config without groups: %v", err)
	}

	group, ok := cfg.Groups["default"]
	if !ok {
		t.Fatalf("expected implicit default group, got %+v", cfg.Groups)
	}
	if got, want := group.Targets, []string{"fr-FR"}; strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("implicit group targets=%v, want %v", got, want)
	}
	if got, want := group.Buckets, []string{"ui"}; strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("implicit group buckets=%v, want %v", got, want)
	}
}

func TestLoadAppliesImplicitDefaultGroupAcrossAllBucketsAndTargets(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR", "es-ES"]},
	  "buckets": {
	    "docs": {"files": [{"from": "docs/{{source}}.md", "to": "docs/{{target}}.md"}]},
	    "ui": {"files": [{"from": "ui/{{source}}.json", "to": "ui/{{target}}.json"}]}
	  },
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-5.2"}}}
	}`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load config without groups: %v", err)
	}

	group := cfg.Groups["default"]
	if got, want := strings.Join(group.Targets, ","), "fr-FR,es-ES"; got != want {
		t.Fatalf("implicit group targets=%q, want %q", got, want)
	}
	if got, want := strings.Join(group.Buckets, ","), "docs,ui"; got != want {
		t.Fatalf("implicit group buckets=%q, want %q", got, want)
	}
}

func TestLoadRejectsBucketPathTraversal(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  "buckets": {"ui": {"files": [{"from": "../secrets/en.json", "to": "lang/{{target}}.json"}]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-5.2"}}}
	}`)

	if _, err := Load(path); err == nil {
		t.Fatalf("expected bucket path traversal to be rejected")
	}
}

func TestLoadRejectsUnsafeLocaleForPathTemplates(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["../../package"]},
	  "buckets": {"ui": {"files": [{"from": "lang/{{source}}.json", "to": "lang/{{target}}.json"}]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-5.2"}}}
	}`)

	if _, err := Load(path); err == nil {
		t.Fatalf("expected unsafe locale to be rejected")
	}
}

func TestLoadAcceptsNamedSRXTemplates(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  "buckets": {"docs": {"files": [
	    {"from": "docs/{{source}}.md", "to": "docs/{{target}}.md", "srx": "markdown"},
	    {"from": "emails/{{source}}.html", "to": "emails/{{target}}.html", "srx": "HTML"}
	  ]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-5.2"}}}
	}`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load named srx config: %v", err)
	}
	if got := cfg.Buckets["docs"].Files[0].SRX; got != "markdown" {
		t.Fatalf("first srx = %q, want markdown", got)
	}
	if got := cfg.Buckets["docs"].Files[1].SRX; got != "HTML" {
		t.Fatalf("second srx = %q, want HTML", got)
	}
}

func TestLoadAcceptsSRXFileUnderConfigDirectory(t *testing.T) {
	dir := t.TempDir()
	srxPath := filepath.Join(dir, "rules", "custom.srx")
	if err := os.MkdirAll(filepath.Dir(srxPath), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := os.WriteFile(srxPath, []byte(`<srx><body><languagerules><languagerule languagename="A"/></languagerules></body></srx>`), 0o600); err != nil {
		t.Fatalf("write srx: %v", err)
	}
	configPath := filepath.Join(dir, "i18n.yml")
	content := "locales:\n  source: en-US\n  targets: [fr-FR]\nbuckets:\n  ui:\n    files:\n      - from: lang/{{source}}.json\n        to: lang/{{target}}.json\n        srx: rules/custom.srx\nllm:\n  profiles:\n    default:\n      provider: openai\n      model: gpt-5.2\n"
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}

	cfg, err := Load(configPath)
	if err != nil {
		t.Fatalf("load srx file config: %v", err)
	}
	if got := cfg.Buckets["ui"].Files[0].SRX; got != "rules/custom.srx" {
		t.Fatalf("srx = %q", got)
	}
}

func TestLoadRejectsMissingSRXFile(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  "buckets": {"ui": {"files": [{"from": "a.json", "to": "b.json", "srx": "missing.srx"}]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-5.2"}}}
	}`)
	_, err := Load(path)
	if err == nil {
		t.Fatal("expected missing srx file to fail")
	}
	if !strings.Contains(err.Error(), "srx") {
		t.Fatalf("error = %v", err)
	}
}

func TestLoadRejectsSRXPathTraversal(t *testing.T) {
	path := writeConfigFile(t, `{
	  "locales": {"source": "en-US", "targets": ["fr-FR"]},
	  "buckets": {"ui": {"files": [{"from": "a.json", "to": "b.json", "srx": "../secrets.srx"}]}},
	  "llm": {"profiles": {"default": {"provider": "openai", "model": "gpt-5.2"}}}
	}`)
	if _, err := Load(path); err == nil {
		t.Fatal("expected srx traversal to be rejected")
	}
}

func TestValidateAcceptsNamedSRXTemplates(t *testing.T) {
	for _, spec := range []string{"default", "HTML", "markdown"} {
		cfg := I18NConfig{
			Locales: LocaleConfig{Source: "en-US", Targets: []string{"fr-FR"}},
			Buckets: map[string]BucketConfig{
				"ui": {Files: []BucketFileMapping{{From: "a.json", To: "b.json", SRX: spec}}},
			},
			LLM: LLMConfig{Profiles: map[string]LLMProfile{"default": {Provider: "openai", Model: "x"}}},
		}
		if err := cfg.Validate(); err != nil {
			t.Fatalf("Validate(%q): %v", spec, err)
		}
	}
}

func TestLoadSpellcheckDictionaryDir(t *testing.T) {
	path := writeConfigFileNamed(t, "i18n.yml", `
locales:
  source: en-US
  targets:
    - fr-FR
buckets:
  ui:
    files:
      - from: a.json
        to: b.json
llm:
  profiles:
    default:
      provider: openai
      model: x
spellcheck:
  dictionary_dir: .hyperlocalise/dictionaries
`)

	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if cfg.Spellcheck == nil || cfg.Spellcheck.DictionaryDir != ".hyperlocalise/dictionaries" {
		t.Fatalf("Spellcheck.DictionaryDir = %#v", cfg.Spellcheck)
	}

	configDir := filepath.Dir(path)
	resolved := ResolveSpellcheckDictionaryDir(cfg, "", configDir)
	if resolved != filepath.Join(configDir, ".hyperlocalise/dictionaries") {
		t.Fatalf("resolved dir = %q", resolved)
	}

	flagDir := filepath.Join(t.TempDir(), "override")
	if got := ResolveSpellcheckDictionaryDir(cfg, flagDir, configDir); got != flagDir {
		t.Fatalf("flag override = %q, want %q", got, flagDir)
	}
}

func TestValidateRejectsSpellcheckDictionaryTraversal(t *testing.T) {
	cfg := I18NConfig{
		Locales: LocaleConfig{Source: "en-US", Targets: []string{"fr-FR"}},
		Buckets: map[string]BucketConfig{
			"ui": {Files: []BucketFileMapping{{From: "a.json", To: "b.json"}}},
		},
		LLM:        LLMConfig{Profiles: map[string]LLMProfile{"default": {Provider: "openai", Model: "x"}}},
		Spellcheck: &SpellcheckConfig{DictionaryDir: "../secrets"},
	}
	if err := cfg.Validate(); err == nil {
		t.Fatal("expected spellcheck traversal to fail Validate")
	}

	path := writeConfigFileNamed(t, "i18n.yml", `
locales:
  source: en-US
  targets:
    - fr-FR
buckets:
  ui:
    files:
      - from: a.json
        to: b.json
llm:
  profiles:
    default:
      provider: openai
      model: x
spellcheck:
  dictionary_dir: ../outside
`)
	if _, err := Load(path); err == nil {
		t.Fatal("expected Load to reject dictionary_dir traversal")
	}
}

func TestValidateAcceptsMissingSpellcheckConfig(t *testing.T) {
	cfg := I18NConfig{
		Locales: LocaleConfig{Source: "en-US", Targets: []string{"fr-FR"}},
		Buckets: map[string]BucketConfig{
			"ui": {Files: []BucketFileMapping{{From: "a.json", To: "b.json"}}},
		},
		LLM: LLMConfig{Profiles: map[string]LLMProfile{"default": {Provider: "openai", Model: "x"}}},
	}
	if err := cfg.Validate(); err != nil {
		t.Fatalf("Validate without spellcheck: %v", err)
	}
}

func TestValidateRejectsUnknownNamedSRXWithoutFilesystem(t *testing.T) {
	cfg := I18NConfig{
		Locales: LocaleConfig{Source: "en-US", Targets: []string{"fr-FR"}},
		Buckets: map[string]BucketConfig{
			"ui": {Files: []BucketFileMapping{{From: "a.json", To: "b.json", SRX: "../x.srx"}}},
		},
		LLM: LLMConfig{Profiles: map[string]LLMProfile{"default": {Provider: "openai", Model: "x"}}},
	}
	if err := cfg.Validate(); err == nil {
		t.Fatal("expected traversal spec to fail Validate")
	}
}

func writeConfigFile(t *testing.T, content string) string {
	t.Helper()

	return writeConfigFileNamed(t, "config.jsonc", content)
}

func writeConfigFileNamed(t *testing.T, name, content string) string {
	t.Helper()

	dir := t.TempDir()
	path := filepath.Join(dir, name)

	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write config file: %v", err)
	}

	return path
}

func TestCloudSourcePathLengthValidation(t *testing.T) {
	short := strings.Repeat("a", MaxCloudSourcePathLength)
	if err := ValidateCloudSourcePathLength(short); err != nil {
		t.Fatal(err)
	}
	long := short + "b"
	longErr := ValidateCloudSourcePathLength(long)
	if longErr == nil {
		t.Fatal("expected length error")
	}
	if !strings.Contains(longErr.Error(), "2048") {
		t.Fatalf("unexpected error: %v", longErr)
	}
}

func TestCloudPathMappingValidation(t *testing.T) {
	for _, cloud := range []string{"../en.json", "/en.json", "C:/en.json", `lang\en.json`, "lang//en.json", "./en.json", "lang/{{target}}.json", "lang/[locale].json", "lang/{{unknown}}.json", "lang/en.md", "lang/*.json", " "} {
		t.Run(cloud, func(t *testing.T) {
			if err := ValidateCloudPathMapping(BucketFileMapping{From: "apps/web/en.json", CloudPath: cloud}); err == nil {
				t.Fatalf("accepted invalid cloud path %q", cloud)
			}
		})
	}
	for _, mapping := range []BucketFileMapping{
		{From: "apps/web/en.json"},
		{From: "apps/web/en.json", CloudPath: "lang/{{source}}.json"},
		{From: "apps/web/blog/**/*.md", CloudPath: "blog/**/*.md"},
	} {
		if err := ValidateCloudPathMapping(mapping); err != nil {
			t.Fatal(err)
		}
	}
}

func TestLoadCloudPathAlias(t *testing.T) {
	root := t.TempDir()
	configPath := filepath.Join(root, "i18n.yml")
	content := `locales:
  source: en
  targets: [fr]
buckets:
  web:
    files:
      - from: apps/web/lang/en.json
        to: apps/web/lang/{{target}}.json
        cloud_path: lang/{{source}}.json
llm:
  profiles:
    default:
      provider: openai
      model: test
`
	if err := os.WriteFile(configPath, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err := Load(configPath)
	if err != nil {
		t.Fatal(err)
	}
	if got := cfg.Buckets["web"].Files[0].CloudPath; got != "lang/{{source}}.json" {
		t.Fatalf("cloud_path = %q", got)
	}
	schema, err := JSONSchema()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(schema), `"cloud_path"`) {
		t.Fatal("schema missing cloud_path")
	}
}

func TestLoadQAAICheckConfig(t *testing.T) {
	path := writeConfigFileNamed(t, "i18n.yml", `
locales:
  source: en-US
  targets:
    - fr-FR
buckets:
  ui:
    files:
      - from: a.json
        to: b.json
llm:
  profiles:
    default:
      provider: openai
      model: x
qa:
  ai:
    provider: gemini
    model: google/gemini-decision-1
    checks: [mistranslation, quality]
    severity: error
    thresholds:
      mistranslation: 0.8
      quality: 0.6
`)
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	ai := cfg.QA.AI
	if ai == nil || ai.Provider != "gemini" || ai.Severity != "error" || ai.Thresholds["quality"] != 0.6 || len(ai.Checks) != 2 {
		t.Fatalf("qa.ai = %#v", ai)
	}
}

func TestValidateRejectsInvalidQAAICheckConfig(t *testing.T) {
	base := func(ai *AICheckConfig) I18NConfig {
		return I18NConfig{
			Locales: LocaleConfig{Source: "en-US", Targets: []string{"fr-FR"}},
			Buckets: map[string]BucketConfig{
				"ui": {Files: []BucketFileMapping{{From: "a.json", To: "b.json"}}},
			},
			LLM: LLMConfig{Profiles: map[string]LLMProfile{"default": {Provider: "openai", Model: "x"}}},
			QA:  &QAConfig{AI: ai},
		}
	}
	cases := map[string]*AICheckConfig{
		"provider":          {Provider: "openai"},
		"severity":          {Severity: "info"},
		"check":             {Checks: []string{"grammar"}},
		"threshold name":    {Thresholds: map[string]float64{"grammar": 0.5}},
		"threshold range":   {Thresholds: map[string]float64{"omission": 1.5}},
		"threshold not > 0": {Thresholds: map[string]float64{"omission": 0}},
	}
	for name, ai := range cases {
		t.Run(name, func(t *testing.T) {
			cfg := base(ai)
			if err := cfg.Validate(); err == nil {
				t.Fatal("expected Validate to fail")
			}
		})
	}
	cfg := base(&AICheckConfig{Provider: "auto", Thresholds: map[string]float64{"untranslated": 1}})
	if err := cfg.Validate(); err != nil {
		t.Fatalf("valid qa.ai: %v", err)
	}
}

func TestHyperlocalisePublicAPIBaseURLDefaults(t *testing.T) {
	tests := []struct {
		name string
		in   HyperlocaliseConfig
		want string
	}{
		{name: "unset api base url", in: HyperlocaliseConfig{}, want: DefaultHyperlocalisePublicAPIBaseURL},
		{name: "default api base url", in: HyperlocaliseConfig{APIBaseURL: "https://hyperlocalise.com/api/"}, want: DefaultHyperlocalisePublicAPIBaseURL},
		{name: "other api host keeps uploading there", in: HyperlocaliseConfig{APIBaseURL: "http://localhost:3000/api"}, want: "http://localhost:3000/api"},
		{name: "explicit public api base url", in: HyperlocaliseConfig{PublicAPIBaseURL: "https://staging-public-api.hyperlocalise.com"}, want: "https://staging-public-api.hyperlocalise.com"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cfg := tt.in
			cfg.applyDefaults()
			if cfg.PublicAPIBaseURL != tt.want {
				t.Fatalf("PublicAPIBaseURL = %q, want %q", cfg.PublicAPIBaseURL, tt.want)
			}
		})
	}
}

func TestValidateLocaleMappingCodeRejectsDotSegments(t *testing.T) {
	for _, code := range []string{".", "..", "a..b", "..pt", "pt.."} {
		if err := ValidateLocaleMappingCode(code); err == nil {
			t.Fatalf("ValidateLocaleMappingCode(%q) = nil, want error", code)
		}
	}
	for _, code := range []string{"pt_BR", "pt.BR", "zh-Hans", "b+es+419", ".pt"} {
		if err := ValidateLocaleMappingCode(code); err != nil {
			t.Fatalf("ValidateLocaleMappingCode(%q) = %v, want nil", code, err)
		}
	}
}
