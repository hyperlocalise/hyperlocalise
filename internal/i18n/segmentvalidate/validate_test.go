package segmentvalidate

import (
	"strings"
	"testing"
)

var (
	testHLMDPHToken = "\x1eHLMDPH_ABCDEF0123456789_1\x1f"
	testHLUEPHToken = "\x1eHLUEPH_ABCDEF012345_0\x1f"
)

func TestKindForSourcePath(t *testing.T) {
	tests := []struct {
		path string
		want FormatKind
	}{
		{"/content/en/guide.md", FormatMarkdown},
		{`/docs\Page.mdx`, FormatMarkdown},
		{"C:\\docs\\en\\x.MDX", FormatMarkdown},
		{"/srv/page.html", FormatHTML},
		{"/srv/captions.srt", FormatHTML},
		{"/srv/captions.vtt", FormatWebVTT},
		{"/srv/captions.sbv", FormatHTML},
		{"/srv/icon.svg", FormatHTML},
		{"/pkg/messages.toml", FormatICUInvariant},
		{"/pkg/messages.tsv", FormatICUInvariant},
		{"/srv/sections/header.liquid", FormatLiquid},
		{"/pkg/messages.json", FormatICUInvariant},
		{"/pkg/MESSAGES.JSON", FormatICUInvariant},
		{"/pkg/strings.arb", FormatICUInvariant},
		{"/notes/readme.mdown", FormatMarkdown},
		{"/notes/README.MDOWN", FormatMarkdown},
		{"/docs/guide.adoc", FormatAsciiDoc},
		{"/docs/GUIDE.ASC", FormatAsciiDoc},
		{"/docs/guide.asciidoc", FormatAsciiDoc},
		{"/notes/readme.markdown", FormatMarkdown},
		{"/notes/README.MARKDOWN", FormatMarkdown},
		{"/notes/readme.mkdn", FormatMarkdown},
		{"/notes/readme.mdwn", FormatMarkdown},
		{"/notes/readme.mkd", FormatMarkdown},
		{"/srv/page.htm", FormatHTML},
		{"/srv/PAGE.HTM", FormatHTML},
		{"/srv/CAPTIONS.SRT", FormatHTML},
		{"/srv/CAPTIONS.VTT", FormatWebVTT},
		{"/srv/CAPTIONS.SBV", FormatHTML},
		{"/srv/ICON.SVG", FormatHTML},
		{"/pkg/strings.resx", FormatICUInvariant},
		{"/pkg/strings.resw", FormatICUInvariant},
		{"/pkg/strings.ini", FormatICUInvariant},
		{"/pkg/strings.ts", FormatICUInvariant},
		{"/pkg/strings.txt", FormatICUInvariant},
		{"/docs/brief.docx", FormatOffice},
		{"/decks/LAUNCH.PPTX", FormatOffice},
		{"/docs/handbook.pdf", FormatOffice},
		{"word/document.xml#12", FormatOffice},
		{"ppt/slides/slide1.xml#0", FormatOffice},
		{"page-2#3", FormatOffice},
		{"  spaced.md  ", FormatMarkdown},
		{"noext", FormatICUInvariant},
		{"", FormatICUInvariant},
	}
	for _, tt := range tests {
		if got := KindForSourcePath(tt.path); got != tt.want {
			t.Fatalf("KindForSourcePath(%q) = %v, want %v", tt.path, got, tt.want)
		}
	}
}

func TestFirstValidationErrorMatrix(t *testing.T) {
	tok := testHLMDPHToken
	tests := []struct {
		name        string
		path        string
		source      string
		translated  string
		wantErr     bool
		errContains string
	}{
		{
			name:       "markdown_hlmdph_ok",
			path:       "/en/a.md",
			source:     "A " + tok + " B",
			translated: "AA " + tok + " BB",
			wantErr:    false,
		},
		{
			name:        "markdown_hlmdph_mismatch",
			path:        "/en/a.md",
			source:      "A " + tok + " B",
			translated:  "A B",
			wantErr:     true,
			errContains: "placeholder",
		},
		{
			name:        "markdown_single_line_injected_heading",
			path:        "/en/a.md",
			source:      "Hello.",
			translated:  "Bonjour.\n\n# Bad",
			wantErr:     true,
			errContains: "structure",
		},
		{
			name:       "markdown_multiline_source_skips_block_heuristic",
			path:       "/en/a.md",
			source:     "Line1\nLine2",
			translated: "L1\n\n# X",
			wantErr:    false,
		},
		{
			name:        "markdown_raw_html_fragment",
			path:        "/en/a.md",
			source:      "Hello.",
			translated:  "Bonjour <img src=x onerror=alert(1)//",
			wantErr:     true,
			errContains: "raw HTML",
		},
		{
			name:       "markdown_code_span_with_tag_restored_in_target",
			path:       "/en/a.md",
			source:     "Engineers write messages in \x1eHLMDPH_0B933112DCEA_0\x1f and \x1eHLMDPH_F4A6ECDDDAD2_1\x1f.",
			translated: "Ingeniører skriver beskeder i `defineMessages` og `<FormattedMessage />`.",
			wantErr:    false,
		},
		{
			name:       "markdown_code_span_with_angle_path_restored_in_target",
			path:       "/en/a.md",
			source:     "Tag \x1eHLMDPH_37AB0F4842DD_0\x1f expects \x1eHLMDPH_47AD8E09B10A_1\x1f.",
			translated: "Tag `v1.8.0` forventer `release-notes/<locale>/v1.8.0.md`.",
			wantErr:    false,
		},
		{
			name:        "markdown_restored_code_spans_still_reject_bare_html",
			path:        "/en/a.md",
			source:      "Engineers write messages in \x1eHLMDPH_0B933112DCEA_0\x1f and \x1eHLMDPH_F4A6ECDDDAD2_1\x1f.",
			translated:  "Ingeniører skriver `defineMessages` og `<FormattedMessage />` <b>nu</b>.",
			wantErr:     true,
			errContains: "placeholder mismatch",
		},
		{
			name:        "markdown_tokens_kept_bare_html_added",
			path:        "/en/a.md",
			source:      "Engineers write messages in \x1eHLMDPH_0B933112DCEA_0\x1f and \x1eHLMDPH_F4A6ECDDDAD2_1\x1f.",
			translated:  "Ingeniører skriver \x1eHLMDPH_0B933112DCEA_0\x1f og \x1eHLMDPH_F4A6ECDDDAD2_1\x1f <b>nu</b>.",
			wantErr:     true,
			errContains: "raw HTML",
		},
		{
			name:        "markdown_icu_placeholder_mismatch",
			path:        "/en/a.md",
			source:      "Hello {name}",
			translated:  "Bonjour {user}",
			wantErr:     true,
			errContains: "placeholder parity",
		},
		{
			name:       "html_tags_ok_then_icu_ok",
			path:       "/en/a.html",
			source:     "<p>Hello {name}</p>",
			translated: "<p>Bonjour {name}</p>",
			wantErr:    false,
		},
		{
			name:        "html_tag_mismatch",
			path:        "/en/a.html",
			source:      "<p>x</p>",
			translated:  "x",
			wantErr:     true,
			errContains: "html tag",
		},
		{
			name:       "vtt_class_span_ok",
			path:       "/srv/captions.vtt",
			source:     "<c.red>Hello</c>",
			translated: "<c.red>Bonjour</c>",
			wantErr:    false,
		},
		{
			name:        "vtt_class_span_dropped",
			path:        "/srv/captions.vtt",
			source:      "<c.red>Hello</c>",
			translated:  "Bonjour",
			wantErr:     true,
			errContains: "webvtt cue markup",
		},
		{
			name:       "vtt_karaoke_timestamp_ok",
			path:       "/srv/captions.vtt",
			source:     "Hello <00:01.000>world",
			translated: "Bonjour <00:01.000>monde",
			wantErr:    false,
		},
		{
			name:        "vtt_karaoke_timestamp_dropped",
			path:        "/srv/captions.vtt",
			source:      "Hello <00:01.000>world",
			translated:  "Bonjour",
			wantErr:     true,
			errContains: "webvtt cue markup",
		},
		{
			name:        "srt_italic_mismatch",
			path:        "/srv/captions.srt",
			source:      "<i>Hello</i>",
			translated:  "Bonjour",
			wantErr:     true,
			errContains: "html tag",
		},
		{
			name:        "html_raw_html_fragment",
			path:        "/en/a.html",
			source:      "Hello",
			translated:  "Bonjour <img src=x onerror=alert(1)//",
			wantErr:     true,
			errContains: "raw HTML",
		},
		{
			name:        "html_tags_ok_icu_fails",
			path:        "/en/a.html",
			source:      "<p>Hello {name}</p>",
			translated:  "<p>Bonjour {wrong}</p>",
			wantErr:     true,
			errContains: "placeholder parity",
		},
		{
			name:       "liquid_placeholders_ok_then_icu_ok",
			path:       "/en/a.liquid",
			source:     "Hello \x1eHLLQPH_ABCDEF123456_0\x1f {name}",
			translated: "Bonjour \x1eHLLQPH_ABCDEF123456_0\x1f {name}",
			wantErr:    false,
		},
		{
			name:        "liquid_placeholder_mismatch",
			path:        "/en/a.liquid",
			source:      "Hello \x1eHLLQPH_ABCDEF123456_0\x1f",
			translated:  "Bonjour",
			wantErr:     true,
			errContains: "liquid internal placeholder",
		},
		{
			name:        "liquid_raw_html_fragment",
			path:        "/en/a.liquid",
			source:      "Hello \x1eHLLQPH_ABCDEF123456_0\x1f",
			translated:  "Bonjour \x1eHLLQPH_ABCDEF123456_0\x1f <img src=x onerror=alert(1)//",
			wantErr:     true,
			errContains: "raw HTML",
		},
		{
			name:        "liquid_placeholders_ok_icu_fails",
			path:        "/en/a.liquid",
			source:      "Hello \x1eHLLQPH_ABCDEF123456_0\x1f {name}",
			translated:  "Bonjour \x1eHLLQPH_ABCDEF123456_0\x1f {wrong}",
			wantErr:     true,
			errContains: "placeholder parity",
		},
		{
			name:       "json_icu_ok",
			path:       "/pkg/en.json",
			source:     "Hello {name}",
			translated: "Hi {name}",
			wantErr:    false,
		},
		{
			name:       "markdown_skips_profile_parity_whitespace",
			path:       "/en/a.md",
			source:     " Hello ",
			translated: "Bonjour ",
			wantErr:    false,
		},
		{
			name:       "markdown_skips_profile_parity_special_chars",
			path:       "/en/a.md",
			source:     `Save\n`,
			translated: `Enregistrer`,
			wantErr:    false,
		},
		{
			name:       "json_skips_profile_parity_whitespace",
			path:       "/pkg/en.json",
			source:     " Hello %s ",
			translated: "Bonjour %s",
			wantErr:    false,
		},
		{
			name:        "json_icu_placeholder_mismatch",
			path:        "/pkg/en.json",
			source:      "Hello {name}",
			translated:  "Hi {user}",
			wantErr:     true,
			errContains: "placeholder parity",
		},
		{
			// Exercises the dual-string fast-path in validateICUInvariant because
			// neither source ("plain") nor translated ("texte") contains '{' or '<'.
			name:       "json_plain_no_icu_structure",
			path:       "/pkg/en.json",
			source:     "plain",
			translated: "texte",
			wantErr:    false,
		},
		{
			// Bypasses the dual-string fast-path because translated contains '{'.
			// Instead, it exercises the pre-existing early-exit logic:
			// (len(srcInv.Placeholders) == 0 && len(srcInv.ICUBlocks) == 0).
			name:       "json_plain_source_translated_adds_icu_ignored",
			path:       "/pkg/en.json",
			source:     "plain",
			translated: "texte {extra}",
			wantErr:    false,
		},
		{
			// Bypasses the dual-string fast-path because translated contains '{'.
			// Instead, it exercises the pre-existing early-exit logic:
			// (len(srcInv.Placeholders) == 0 && len(srcInv.ICUBlocks) == 0).
			name:       "json_plain_source_translated_has_malformed_icu_ignored",
			path:       "/pkg/en.json",
			source:     "plain",
			translated: "texte {invalid",
			wantErr:    false,
		},
		{
			name:       "po_unreal_rich_text_ok",
			path:       "/locales/en-US/messages.po",
			source:     "A " + testHLUEPHToken + " B",
			translated: "AA " + testHLUEPHToken + " BB",
			wantErr:    false,
		},
		{
			name:        "po_unreal_rich_text_mismatch",
			path:        "/locales/en-US/messages.po",
			source:      "A " + testHLUEPHToken + " B",
			translated:  "A B",
			wantErr:     true,
			errContains: "unreal",
		},
		{
			name:       "json_i18next_placeholder_ok",
			path:       "/pkg/en.json",
			source:     "Hello {{name}}",
			translated: "Bonjour {{name}}",
			wantErr:    false,
		},
		{
			name:       "json_i18next_format_ok",
			path:       "/pkg/en.json",
			source:     "Hello {{name, uppercase}}",
			translated: "Bonjour {{name, uppercase}}",
			wantErr:    false,
		},
		{
			name:        "json_i18next_placeholder_mismatch",
			path:        "/pkg/en.json",
			source:      "Hello {{name}}",
			translated:  "Bonjour",
			wantErr:     true,
			errContains: "placeholder parity",
		},
		{
			name:       "json_i18next_nesting_ok",
			path:       "/pkg/en.json",
			source:     "See $t(help.link)",
			translated: "Voir $t(help.link)",
			wantErr:    false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := FirstValidationError(tt.path, tt.source, tt.translated)
			if tt.wantErr {
				if err == nil {
					t.Fatal("expected error")
				}
				if tt.errContains != "" && !strings.Contains(strings.ToLower(err.Error()), strings.ToLower(tt.errContains)) {
					t.Fatalf("error = %v, want substring %q", err, tt.errContains)
				}
			} else if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
}

func TestValidateSegmentPassAndFail(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText: "Hello {name}",
		TargetText: "Hi {name}",
		SourcePath: "/pkg/en.json",
	})
	if len(checks) != 1 || checks[0].Status != StatusPass {
		t.Fatalf("expected pass check, got %+v", checks)
	}

	checks = ValidateSegment(Request{
		SourceText: "Hello {name}",
		TargetText: "Hi {user}",
		SourcePath: "/pkg/en.json",
	})
	if len(checks) != 1 || checks[0].Status != StatusFail {
		t.Fatalf("expected fail check, got %+v", checks)
	}

	checks = ValidateSegment(Request{
		SourceText: "Hello",
		TargetText: "Hello world!",
		SourcePath: "/pkg/en.json",
		MaxLength:  5,
	})
	if len(checks) != 2 {
		t.Fatalf("expected length + format checks, got %+v", checks)
	}
	if checks[0].ID != "length" || checks[0].Status != StatusFail {
		t.Fatalf("expected length failure first, got %+v", checks[0])
	}

	// MaxLength counts Unicode characters, not UTF-8 bytes.
	checks = ValidateSegment(Request{
		SourceText: "你好",
		TargetText: "你好世界啊", // 5 runes, 15 UTF-8 bytes
		SourcePath: "/pkg/zh.json",
		MaxLength:  4,
	})
	if len(checks) != 2 || checks[0].ID != "length" || checks[0].Status != StatusFail {
		t.Fatalf("expected rune-based length failure, got %+v", checks)
	}
	checks = ValidateSegment(Request{
		SourceText: "你好",
		TargetText: "你好",
		SourcePath: "/pkg/zh.json",
		MaxLength:  2,
	})
	if len(checks) != 1 || checks[0].Status != StatusPass {
		t.Fatalf("expected pass within rune limit, got %+v", checks)
	}
}

func TestValidateForKindDispatches(t *testing.T) {
	tok := testHLMDPHToken
	if err := validateForKind(FormatMarkdown, "a"+tok, "a"); err == nil {
		t.Fatal("expected markdown mismatch error")
	}
	if err := validateForKind(FormatMarkdown, "a", "a"); err != nil {
		t.Fatalf("unexpected %v", err)
	}
	if err := validateForKind(FormatHTML, "<p>a</p>", "<p>b</p>"); err != nil {
		t.Fatalf("unexpected %v", err)
	}
	if err := validateForKind(FormatLiquid, "a \x1eHLLQPH_ABCDEF123456_0\x1f", "b \x1eHLLQPH_ABCDEF123456_0\x1f"); err != nil {
		t.Fatalf("unexpected %v", err)
	}
	if err := validateForKind(FormatWebVTT, "<c.red>a</c>", "<c.red>b</c>"); err != nil {
		t.Fatalf("unexpected %v", err)
	}
	if err := validateForKind(FormatICUInvariant, "x {n}", "y {n}"); err != nil {
		t.Fatalf("unexpected %v", err)
	}
}

func TestFirstValidationErrorOfficePlaceholders(t *testing.T) {
	open := "\x1eHLOXPH_6F30_0\x1f"
	closeToken := "\x1eHLOXPH_6330_1\x1f"
	source := "Read the " + open + "terms" + closeToken
	if err := FirstValidationError("docs/brief.docx", source, "Lisez les "+open+"conditions"+closeToken); err != nil {
		t.Fatalf("expected valid office translation, got %v", err)
	}
	err := FirstValidationError("docs/brief.docx", source, "Lisez les conditions")
	if err == nil || !strings.Contains(err.Error(), "office placeholder mismatch") {
		t.Fatalf("expected office placeholder mismatch, got %v", err)
	}
}

func TestValidateSegmentIgnoresTrailingRegularSpace(t *testing.T) {
	source := "Lorem ipsum dolor sit amet consectetuer adipiscing elit sed do tempor incididunt ut labore et dolore magna aliqua. "
	target := "Lorem ipsum dolor sit amet consectetuer adipiscing elit sed do tempor incididunt ut labore et dolore magna aliqua."
	checks := ValidateSegment(Request{
		SourceText: source,
		TargetText: target,
		SourcePath: "messages.json",
	})
	for _, check := range checks {
		if check.Status == StatusFail {
			t.Fatalf("unexpected fail %+v", check)
		}
	}
}

func TestValidateSegmentOfficeIgnoresTrailingWhitespace(t *testing.T) {
	open := "\x1eHLOXPH_6F30_0\x1f"
	closeToken := "\x1eHLOXPH_6330_1\x1f"
	source := open + "Lorem ipsum dolor sit amet" + closeToken + " consectetuer adipiscing elit. "
	target := open + "Lorem ipsum dolor sit amet" + closeToken + " エリートの成長を促し、労働と大きな苦痛を伴う時間を費やす。"
	for _, path := range []string{"docs/brief.docx", "word/document.xml#12"} {
		checks := ValidateSegment(Request{
			SourceText: source,
			TargetText: target,
			SourcePath: path,
		})
		for _, check := range checks {
			if check.Status == StatusFail {
				t.Fatalf("%s: unexpected fail %+v", path, check)
			}
		}
	}
}
