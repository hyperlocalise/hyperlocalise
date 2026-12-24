package segmentvalidate

import "testing"

func TestQAModesSameAsSource(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText: "Hello",
		TargetText: "Hello",
		SourcePath: "/pkg/en.json",
		Modes:      []string{QAModeSameAsSource},
	})
	if len(checks) != 2 {
		t.Fatalf("expected format pass + same-as-source, got %+v", checks)
	}
	if checks[1].ID != "qa-same-as-source" || checks[1].Status != StatusWarn {
		t.Fatalf("unexpected same-as-source check: %+v", checks[1])
	}

	checks = ValidateSegment(Request{
		SourceText: "Hello",
		TargetText: "Bonjour",
		SourcePath: "/pkg/en.json",
		Modes:      []string{QAModeSameAsSource},
	})
	if len(checks) != 1 || checks[0].ID != "format-parity" {
		t.Fatalf("expected only format pass, got %+v", checks)
	}
}

func TestQAModesReportABlankTargetOnce(t *testing.T) {
	blankModes := []string{QAModeNotLocalized, QAModeWhitespaceOnly}
	tests := []struct {
		name       string
		source     string
		target     string
		modes      []string
		maxLength  int
		patterns   []string
		wantID     string
		wantStatus string
	}{
		{name: "empty", source: "Hello", modes: KnownQAModes(), wantID: "qa-not-localized", wantStatus: StatusFail},
		{name: "only spaces", source: "Hello", target: "   ", modes: KnownQAModes(), wantID: "qa-whitespace-only", wantStatus: StatusWarn},
		{name: "a tab and a line break", source: "Hello", target: " \t\n", modes: KnownQAModes(), wantID: "qa-whitespace-only", wantStatus: StatusWarn},
		{name: "only spaces, longer than the limit", source: "Hello", target: "   ", modes: KnownQAModes(), maxLength: 2, wantID: "qa-whitespace-only", wantStatus: StatusWarn},
		{name: "empty, with a placeholder in the source", source: "Hello {name}", modes: blankModes, wantID: "qa-not-localized", wantStatus: StatusFail},
		{name: "empty, with a custom placeholder in the source", source: "Hello [[name]]", modes: blankModes, patterns: []string{`\[\[\w+\]\]`}, wantID: "qa-not-localized", wantStatus: StatusFail},
		{name: "only spaces, with the check for only spaces off", source: "Hello", target: "   ", modes: []string{QAModeNotLocalized}, wantID: "qa-not-localized", wantStatus: StatusFail},
		{name: "only spaces, with the check for missing translations off", source: "Hello", target: "   ", modes: []string{QAModeWhitespaceOnly}, wantID: "qa-whitespace-only", wantStatus: StatusWarn},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			checks := ValidateSegment(Request{
				SourceText:          tt.source,
				TargetText:          tt.target,
				SourcePath:          "/pkg/en.json",
				TargetLocale:        "fr-FR",
				MaxLength:           tt.maxLength,
				PlaceholderPatterns: tt.patterns,
				Modes:               tt.modes,
			})
			if len(checks) != 1 || checks[0].ID != tt.wantID || checks[0].Status != tt.wantStatus {
				t.Fatalf("expected only %s (%s), got %+v", tt.wantID, tt.wantStatus, checks)
			}
		})
	}
}

func TestABlankTargetKeepsTheOtherChecksWhenNoModeCoversIt(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText: "Hello {name}",
		SourcePath: "/pkg/en.json",
		Modes:      []string{QAModeWhitespaceOnly, QAModeSameAsSource},
	})
	if len(checks) != 1 || checks[0].Status != StatusFail || checks[0].Category != "placeholder" {
		t.Fatalf("expected the missing placeholder, got %+v", checks)
	}
}

func TestQAModesEscapedChar(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText: "Included",
		TargetText: "Inclus\\tgranted",
		SourcePath: "/pkg/en.json",
		Modes:      []string{QAModeEscapedChar},
	})
	if len(checks) != 2 {
		t.Fatalf("expected format fail + escaped-char warning, got %+v", checks)
	}
	if checks[0].ID != "format-special-char-mismatch" {
		t.Fatalf("expected special char format failure first, got %+v", checks[0])
	}
	if checks[1].ID != "qa-escaped-char-mismatch" || checks[1].Status != StatusWarn {
		t.Fatalf("unexpected escaped-char check: %+v", checks[1])
	}
	if checks[1].Message != "Target introduces escaped characters (\\t) that are not in the source." {
		t.Fatalf("unexpected escaped-char message: %q", checks[1].Message)
	}

	checks = ValidateSegment(Request{
		SourceText: "Created job",
		TargetText: "已创建工作\tjob",
		SourcePath: "/pkg/en.json",
		Modes:      []string{QAModeEscapedChar},
	})
	if len(checks) != 2 {
		t.Fatalf("expected format pass + escaped-char warning for decoded tab, got %+v", checks)
	}
	if checks[0].ID != "format-parity" || checks[1].ID != "qa-escaped-char-mismatch" {
		t.Fatalf("unexpected checks for decoded tab: %+v", checks)
	}

	checks = ValidateSegment(Request{
		SourceText: "Included",
		TargetText: "Inclus\u0000granted",
		SourcePath: "/pkg/en.json",
		Modes:      []string{QAModeEscapedChar},
	})
	if len(checks) != 2 {
		t.Fatalf("expected format pass + escaped-char warning for decoded NUL, got %+v", checks)
	}
	if checks[1].ID != "qa-escaped-char-mismatch" || len(checks[1].RelatedTokens) != 1 || checks[1].RelatedTokens[0] != `\u0000` {
		t.Fatalf("unexpected decoded NUL check: %+v", checks[1])
	}

	checks = ValidateSegment(Request{
		SourceText: "Included",
		TargetText: "Inclus",
		SourcePath: "/pkg/en.json",
		Modes:      []string{QAModeEscapedChar},
	})
	if len(checks) != 1 || checks[0].ID != "format-parity" {
		t.Fatalf("expected only format pass, got %+v", checks)
	}
}

func TestKnownQAModes(t *testing.T) {
	modes := KnownQAModes()
	if len(modes) != 8 {
		t.Fatalf("expected 8 known QA modes, got %v", modes)
	}
	found := false
	for _, mode := range modes {
		if mode == QAModeEscapedChar {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("expected %q in known QA modes, got %v", QAModeEscapedChar, modes)
	}
}

func TestQAModesIgnoredWhenEmpty(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText: "Hello",
		TargetText: "Hello",
		SourcePath: "/pkg/en.json",
	})
	if len(checks) != 1 || checks[0].ID != "format-parity" {
		t.Fatalf("expected format-only checks without modes, got %+v", checks)
	}
}
