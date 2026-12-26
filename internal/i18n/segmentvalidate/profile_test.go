package segmentvalidate

import "testing"

func TestExtractExtraPlaceholders(t *testing.T) {
	tests := []struct {
		text string
		want []string
	}{
		{"Hello %s", []string{"%s"}},
		{"%s and %s", []string{"%s", "%s"}},
		{"Item %1$d of %2$d", []string{"%1$d", "%2$d"}},
		{"Hello %(name)s", []string{"%(name)s"}},
		{"Path ${HOME}/file", []string{"${HOME}"}},
		{"Wrap $token$ here", []string{"$token$"}},
		{"Hello {name}", nil},
		{"step %i of %d", []string{"%d", "%i"}},
		{"Hello %1", []string{"%1"}},
		{"%n file(s)", []string{"%n"}},
		{"Amount %L1", []string{"%L1"}},
		{"%Ln items", []string{"%Ln"}},
		{"Size: %1px", []string{"%1"}},
		{"%Lnx", []string{"%Ln"}},
		{"Hello %1$s", []string{"%1$s"}},
		{"Non-standard object with width: %10@", nil},
	}
	for _, tt := range tests {
		got := extractExtraPlaceholders(tt.text)
		if !stringSlicesEqual(got, tt.want) {
			t.Fatalf("extractExtraPlaceholders(%q) = %v, want %v", tt.text, got, tt.want)
		}
	}
}

func TestValidateExtraPlaceholderParity(t *testing.T) {
	if err := validateExtraPlaceholderParity("Hello %s", "Bonjour %s"); err != nil {
		t.Fatalf("expected parity pass, got %v", err)
	}
	if err := validateExtraPlaceholderParity("Hello %s", "Bonjour"); err == nil {
		t.Fatal("expected missing placeholder to fail")
	}
	if err := validateExtraPlaceholderParity("%s %s", "%s"); err == nil {
		t.Fatal("expected missing duplicate placeholder to fail")
	}
	if err := validateExtraPlaceholderParity("%s %s", "%s %s"); err != nil {
		t.Fatalf("expected duplicate placeholder parity pass, got %v", err)
	}
	if err := validateExtraPlaceholderParity("Hello %1", "Bonjour %1"); err != nil {
		t.Fatalf("expected Qt %%1 parity pass, got %v", err)
	}
	if err := validateExtraPlaceholderParity("Hello %1", "Bonjour"); err == nil {
		t.Fatal("expected dropped Qt %1 to fail")
	}
	if err := validateExtraPlaceholderParity("%n file(s)", "%n fichiers"); err != nil {
		t.Fatalf("expected Qt %%n parity pass, got %v", err)
	}
	if err := validateExtraPlaceholderParity("Amount %L1", "Montant"); err == nil {
		t.Fatal("expected dropped Qt %L1 to fail")
	}
	if err := validateExtraPlaceholderParity("Size: %1px", "Taille : pixels"); err == nil {
		t.Fatal("expected dropped Qt %1 adjacent to text to fail")
	}
	if err := validateExtraPlaceholderParity("Size: %1px", "Taille : %1px"); err != nil {
		t.Fatalf("expected Qt %%1 adjacent to text parity pass, got %v", err)
	}
}

func TestValidateWhitespaceProfile(t *testing.T) {
	if err := validateWhitespaceProfile(" Hello ", " Bonjour "); err != nil {
		t.Fatalf("expected matching edge whitespace, got %v", err)
	}
	if err := validateWhitespaceProfile(" Hello ", "Bonjour "); err == nil {
		t.Fatal("expected leading whitespace mismatch")
	}
	if err := validateWhitespaceProfile("Hello&nbsp;world", "Hello world"); err == nil {
		t.Fatal("expected nbsp count mismatch")
	}
	if err := validateWhitespaceProfile("$2,000 per month AI credit", "2.000\u00a0$ KI-Guthaben pro Monat"); err != nil {
		t.Fatalf("expected an added nbsp to pass, got %v", err)
	}
	if err := validateWhitespaceProfile("Ready to publish?", "Prêt à publier\u00a0?"); err != nil {
		t.Fatalf("expected French nbsp before punctuation to pass, got %v", err)
	}
	if err := validateWhitespaceProfile("Hello\t", "Hello\t"); err != nil {
		t.Fatalf("expected trailing tab parity, got %v", err)
	}
	if err := validateWhitespaceProfile(
		"Lorem ipsum dolor sit amet consectetuer adipiscing elit sed do tempor incididunt ut labore et dolore magna aliqua. ",
		"Lorem ipsum dolor sit amet consectetuer adipiscing elit sed do tempor incididunt ut labore et dolore magna aliqua.",
	); err != nil {
		t.Fatalf("expected trailing regular space to be ignored, got %v", err)
	}
	if err := validateWhitespaceProfile("Hello\n", "Hello"); err == nil {
		t.Fatal("expected trailing newline mismatch")
	}
}

func TestProfileEdgeWhitespaceBoltFastPath(t *testing.T) {
	tests := []struct {
		name         string
		input        string
		wantLeading  string
		wantTrailing string
	}{
		{
			name:         "empty string",
			input:        "",
			wantLeading:  "",
			wantTrailing: "",
		},
		{
			name:         "plain ascii no whitespace (fast path)",
			input:        "Hello",
			wantLeading:  "",
			wantTrailing: "",
		},
		{
			name:         "ascii leading and trailing whitespace",
			input:        "  Hello \t\n",
			wantLeading:  "  ",
			wantTrailing: " \t\n",
		},
		{
			name:         "ascii leading whitespace only",
			input:        "\tHello",
			wantLeading:  "\t",
			wantTrailing: "",
		},
		{
			name:         "ascii trailing whitespace only",
			input:        "Hello\r\n",
			wantLeading:  "",
			wantTrailing: "\r\n",
		},
		{
			name:         "non-ascii leading whitespace (nbsp)",
			input:        "\u00a0Hello",
			wantLeading:  "\u00a0",
			wantTrailing: "",
		},
		{
			name:         "non-ascii trailing whitespace (nbsp)",
			input:        "Hello\u00a0",
			wantLeading:  "",
			wantTrailing: "\u00a0",
		},
		{
			name:         "mixed leading and trailing non-ascii",
			input:        "\u00a0 Hello \u00a0",
			wantLeading:  "\u00a0 ",
			wantTrailing: " \u00a0",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gotLeading, gotTrailing := profileEdgeWhitespace(tt.input)
			if gotLeading != tt.wantLeading || gotTrailing != tt.wantTrailing {
				t.Errorf("profileEdgeWhitespace(%q) = (%q, %q), want (%q, %q)",
					tt.input, gotLeading, gotTrailing, tt.wantLeading, tt.wantTrailing)
			}
		})
	}
}

func TestExtractSpecialCharLiterals(t *testing.T) {
	got := extractSpecialCharLiterals(`Line1\nLine2\tTab\r\nEnd \u00A0 \x1F`)
	want := []string{`\n`, `\r\n`, `\t`, `\u00A0`, `\x1F`}
	if !stringSlicesEqual(got, want) {
		t.Fatalf("extractSpecialCharLiterals() = %v, want %v", got, want)
	}
}

func TestReadSpecialCharLiteralEdgeCases(t *testing.T) {
	tests := []struct {
		name      string
		input     string
		wantToken string
		wantWidth int
		wantOK    bool
	}{
		{
			name:      "unicode escape",
			input:     `\u00A0`,
			wantToken: `\u00A0`,
			wantWidth: 6,
			wantOK:    true,
		},
		{
			name:      "wide unicode escape",
			input:     `\U0001F600`,
			wantToken: `\U0001F600`,
			wantWidth: 10,
			wantOK:    true,
		},
		{
			name:  "short unicode escape ignored",
			input: `\u123`,
		},
		{
			name:  "malformed unicode escape ignored",
			input: `\u12G4`,
		},
		{
			name:  "short wide unicode escape ignored",
			input: `\U0001F60`,
		},
		{
			name:  "malformed wide unicode escape ignored",
			input: `\U0001F60Z`,
		},
		{
			name:      "one digit hex escape",
			input:     `\x1`,
			wantToken: `\x1`,
			wantWidth: 3,
			wantOK:    true,
		},
		{
			name:      "two digit hex escape stops before next byte",
			input:     `\x1F2`,
			wantToken: `\x1F`,
			wantWidth: 4,
			wantOK:    true,
		},
		{
			name:  "empty hex escape ignored",
			input: `\x`,
		},
		{
			name:  "malformed hex escape ignored",
			input: `\xG1`,
		},
		{
			name:  "non literal backslash ignored",
			input: `\q`,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gotToken, gotWidth, gotOK := readSpecialCharLiteral(tt.input, 0)
			if gotToken != tt.wantToken || gotWidth != tt.wantWidth || gotOK != tt.wantOK {
				t.Fatalf(
					"readSpecialCharLiteral(%q) = (%q, %d, %t), want (%q, %d, %t)",
					tt.input,
					gotToken,
					gotWidth,
					gotOK,
					tt.wantToken,
					tt.wantWidth,
					tt.wantOK,
				)
			}
		})
	}
}

func TestExtractSpecialCharLiteralsEdgeCases(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  []string
	}{
		{
			name:  "empty fast path",
			input: "",
			want:  nil,
		},
		{
			name:  "no backslash fast path",
			input: "Plain text without escaped literals",
			want:  nil,
		},
		{
			name:  "malformed escapes ignored",
			input: `Bad \u12G4 short \u123 wide \U0001F60Z hex \x nope \xG1`,
			want:  nil,
		},
		{
			name:  "duplicates and unicode escapes sorted",
			input: `Emoji \U0001F600 nbsp \u00A0 newline \n again \n byte \x1F`,
			want:  []string{`\U0001F600`, `\n`, `\n`, `\u00A0`, `\x1F`},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := extractSpecialCharLiterals(tt.input)
			if !stringSlicesEqual(got, tt.want) {
				t.Fatalf("extractSpecialCharLiterals(%q) = %v, want %v", tt.input, got, tt.want)
			}
		})
	}
}

func TestIntroducedEscapedChars(t *testing.T) {
	tests := []struct {
		name   string
		source string
		target string
		want   []string
	}{
		{
			name:   "literal tab leftover after french badge",
			source: "Included",
			target: "Inclus\\tgranted",
			want:   []string{`\t`},
		},
		{
			name:   "decoded tab leftover after chinese activity label",
			source: "Created job",
			target: "已创建工作\tjob",
			want:   []string{`\t`},
		},
		{
			name:   "decoded tab leftover after vietnamese error",
			source: "Unable to add to Board",
			target: "Không thể thêm vào Bảng\tl",
			want:   []string{`\t`},
		},
		{
			name:   "literal newline and unicode escape introduced",
			source: "Save",
			target: "Enregistrer\\n\\u00A0",
			want:   []string{`\n`, `\u00A0`},
		},
		{
			name:   "matching literal escapes are not introduced",
			source: "Line1\\nLine2",
			target: "Ligne1\\nLigne2",
			want:   nil,
		},
		{
			name:   "matching decoded tabs are not introduced",
			source: "Col A\tCol B",
			target: "Col A\tCol B",
			want:   nil,
		},
		{
			name:   "identical strings",
			source: "Inclus\\tgranted",
			target: "Inclus\\tgranted",
			want:   nil,
		},
		{
			name:   "empty target",
			source: "Included",
			target: "",
			want:   nil,
		},
		{
			name:   "plain translation",
			source: "Included",
			target: "Inclus",
			want:   nil,
		},
		{
			name:   "extra decoded newline on otherwise matching text",
			source: "Hello",
			target: "Bonjour\n",
			want:   []string{`\n`},
		},
		{
			name:   "windows path backslash-t in both sides",
			source: `Path C:\tmp`,
			target: `Chemin C:\tmp`,
			want:   nil,
		},
		{
			name:   "windows path backslash-t only in target",
			source: "Temp folder",
			target: `Dossier C:\tmp`,
			want:   []string{`\t`},
		},
		{
			name:   "decoded NUL without backslash",
			source: "Included",
			target: "Inclus\u0000granted",
			want:   []string{`\u0000`},
		},
		{
			name:   "decoded backspace without backslash",
			source: "Included",
			target: "Inclus\bgranted",
			want:   []string{`\u0008`},
		},
		{
			name:   "decoded escape without backslash",
			source: "Included",
			target: "Inclus\u001bgranted",
			want:   []string{`\u001b`},
		},
		{
			name:   "decoded DEL and C1 NEL",
			source: "Included",
			target: "Inclus\u007f\u0085",
			want:   []string{`\u007f`, `\u0085`},
		},
		{
			name:   "matching decoded NUL is not introduced",
			source: "Col A\u0000Col B",
			target: "Col A\u0000Col B",
			want:   nil,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := IntroducedEscapedChars(tt.source, tt.target)
			if !stringSlicesEqual(got, tt.want) {
				t.Fatalf("IntroducedEscapedChars(%q, %q) = %v, want %v", tt.source, tt.target, got, tt.want)
			}
		})
	}
}

func TestValidateSpecialCharParity(t *testing.T) {
	if err := validateSpecialCharParity(`Save\n`, `Enregistrer\n`); err != nil {
		t.Fatalf("expected special char parity pass, got %v", err)
	}
	if err := validateSpecialCharParity(`Save\n`, `Enregistrer`); err == nil {
		t.Fatal("expected missing \\n literal to fail")
	}
	if err := validateSpecialCharParity(`Icon \U0001F600 and \x1F`, `Icône \U0001F600 and \x1F`); err != nil {
		t.Fatalf("expected unicode and hex parity pass, got %v", err)
	}
	if err := validateSpecialCharParity(`Bad \u12G4`, `Mauvais \u1234`); err == nil {
		t.Fatal("expected valid target unicode escape without source counterpart to fail")
	}
	if err := validateSpecialCharParity(`Bad \u12G4`, `Mauvais \u12G4`); err != nil {
		t.Fatalf("expected malformed unicode escapes to be ignored on both sides, got %v", err)
	}
}

func TestValidateProfileParityInSegmentValidation(t *testing.T) {
	checks := ValidateSegment(Request{
		SourceText: " Hello %s ",
		TargetText: " Bonjour %s ",
		SourcePath: "/messages/en.json",
	})
	if len(checks) != 1 || checks[0].Status != StatusPass {
		t.Fatalf("expected pass, got %+v", checks)
	}

	checks = ValidateSegment(Request{
		SourceText: " Hello %s ",
		TargetText: "Bonjour %s",
		SourcePath: "/messages/en.json",
	})
	if len(checks) != 1 || checks[0].ID != "format-whitespace-profile" {
		t.Fatalf("expected whitespace profile failure, got %+v", checks)
	}

	// A whitespace difference does not hide a dropped escape: the escape is a format error,
	// the whitespace only a warning.
	checks = ValidateSegment(Request{
		SourceText: `Path C:\tmp\n `,
		TargetText: `Chemin C:\tmp`,
		SourcePath: "/messages/en.json",
	})
	if len(checks) != 1 || checks[0].ID != "format-special-char-mismatch" {
		t.Fatalf("expected special character failure before whitespace, got %+v", checks)
	}

	checks = ValidateSegment(Request{
		SourceText: `Path C:\tmp\n`,
		TargetText: `Chemin C:\tmp`,
		SourcePath: "/messages/en.json",
	})
	if len(checks) != 1 || checks[0].ID != "format-special-char-mismatch" {
		t.Fatalf("expected special char failure, got %+v", checks)
	}

	checks = ValidateSegment(Request{
		SourceText: `Smile \U0001F600`,
		TargetText: `Sourire \U0001F60Z`,
		SourcePath: "/messages/en.json",
	})
	if len(checks) != 1 || checks[0].ID != "format-special-char-mismatch" {
		t.Fatalf("expected malformed wide unicode target to fail parity, got %+v", checks)
	}
}
