package segmentvalidate

import (
	"reflect"
	"testing"
)

func TestExtractExtraPlaceholdersObjectiveC(t *testing.T) {
	tests := []struct {
		text string
		want []string
	}{
		{
			text: "Hello %@!",
			want: []string{"%@"},
		},
		{
			text: "Hello %s!",
			want: []string{"%s"},
		},
		{
			text: "Value is %d",
			want: []string{"%d"},
		},
		{
			text: "Objective-C object: %@",
			want: []string{"%@"},
		},
		{
			text: "%@ is at the start",
			want: []string{"%@"},
		},
		{
			text: "Double %@ and %@",
			want: []string{"%@", "%@"},
		},
		{
			text: "Mixed %@ and %s",
			want: []string{"%@", "%s"},
		},
		{
			text: "Literal %%@",
			want: nil,
		},
		{
			text: "Escaped then real %%%@",
			want: []string{"%@"},
		},
		{
			text: "Real then escaped %@ and %%@",
			want: []string{"%@"},
		},
		{
			text: "Only escaped %%s and %%@",
			want: nil,
		},
	}

	for _, tt := range tests {
		t.Run(tt.text, func(t *testing.T) {
			got := extractExtraPlaceholders(tt.text)
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("extractExtraPlaceholders(%q) = %v, want %v", tt.text, got, tt.want)
			}
		})
	}
}

func TestValidateExtraPlaceholderParityEscapedPercentAt(t *testing.T) {
	if err := validateExtraPlaceholderParity("Show %%@", "Afficher %%@"); err != nil {
		t.Fatalf("expected escaped %%@ parity pass, got %v", err)
	}
	if err := validateExtraPlaceholderParity("Hello", "Bonjour %%@"); err != nil {
		t.Fatalf("expected one-sided escaped %%@ to pass, got %v", err)
	}
	if err := validateExtraPlaceholderParity("Hello %@", "Bonjour %%@"); err == nil {
		t.Fatal("expected real %@ vs escaped %%@ to fail")
	}
	if err := validateExtraPlaceholderParity("Hello %%%@", "Bonjour %@"); err != nil {
		t.Fatalf("expected %%%%@ and %%@ parity pass, got %v", err)
	}
}

func TestExtractExtraPlaceholdersIgnoresLiteralPercentBeforeWord(t *testing.T) {
	tests := []struct {
		text string
		want []string
	}{
		{text: "giảm đến 80% gói Growth", want: nil},
		{text: "Économisez 50% d'argent", want: nil},
		{text: "Rabatt 20% für alle", want: nil},
		{text: "Progress: % d items", want: []string{"% d"}},
		{text: "Total %d", want: []string{"%d"}},
		{text: "80% %s", want: []string{"%s"}},
		{text: "Économisez 50 % d'argent", want: nil},
		{text: "Économisez 50\u00a0% d'argent", want: nil},
		{text: "%d개 항목", want: []string{"%d"}},
		{text: "%sの設定", want: []string{"%s"}},
		{text: "%d件のエラー", want: []string{"%d"}},
	}
	for _, tt := range tests {
		got := extractExtraPlaceholders(tt.text)
		if !reflect.DeepEqual(got, tt.want) {
			t.Errorf("extractExtraPlaceholders(%q) = %q, want %q", tt.text, got, tt.want)
		}
	}
}

func TestValidateExtraPlaceholderParityVietnamesePercent(t *testing.T) {
	source := "Apply for the Hyperlocalise Startup Program — up to 80% off Growth for early-stage teams."
	translated := "Đăng ký Chương trình Startup của Hyperlocalise — giảm đến 80% gói Growth dành cho các đội ngũ."
	if err := ValidateExtraPlaceholderParity(source, translated); err != nil {
		t.Fatalf("unexpected parity error: %v", err)
	}
}
