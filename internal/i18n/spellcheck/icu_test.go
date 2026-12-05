package spellcheck

import (
	"slices"
	"strings"
	"testing"
)

func TestStripPlaceholders(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want []string
	}{
		{
			name: "no braces returns the text unchanged",
			in:   "Hello world",
			want: []string{"Hello", "world"},
		},
		{
			name: "empty string",
			in:   "",
			want: nil,
		},
		{
			name: "simple ICU argument is removed",
			in:   "{name}",
			want: nil,
		},
		{
			name: "padded ICU argument is removed",
			in:   "Hi { name }!",
			want: []string{"Hi", "!"},
		},
		{
			name: "dotted and numeric arguments are removed",
			in:   "Hi {user.name}, file {0} of {1}",
			want: []string{"Hi", ",", "file", "of"},
		},
		{
			name: "ICU formatters are removed",
			in:   "{count, number} files on {d, date, short} at {t, time, ::jmm}",
			want: []string{"files", "on", "at"},
		},
		{
			name: ".NET format item with format spec is removed",
			in:   "Total {0:N2} due",
			want: []string{"Total", "due"},
		},
		{
			name: "plural keeps branch text and drops argument, keyword and selectors",
			in:   "{count, plural, one {item} other {items}}",
			want: []string{"item", "items"},
		},
		{
			name: "plural with offset and exact selectors",
			in:   "{n, plural, offset:1 =0 {nobody} =1 {just you} other {you and # others}}",
			want: []string{"nobody", "just", "you", "you", "and", "0", "others"},
		},
		{
			name: "pound outside a plural is kept as text",
			in:   "Ticket #42 {status, select, open {is open} other {is closed}}",
			want: []string{"Ticket", "#42", "is", "open", "is", "closed"},
		},
		{
			name: "nested plural inside select, order preserved",
			in:   "{gender, select, male {{count, plural, one {one item} other {# items}}} other {{count, plural, one {one item} other {# items}}}}",
			want: []string{"one", "item", "0", "items", "one", "item", "0", "items"},
		},
		{
			name: "i18next / mustache double brace interpolation is removed",
			in:   "You have {{ count }} new {{count, number}} messages",
			want: []string{"You", "have", "new", "messages"},
		},
		{
			name: "handlebars triple brace and block helpers are removed",
			in:   "{{{html}}} {{#if admin}}Admin panel{{/if}}",
			want: []string{"Admin", "panel"},
		},
		{
			name: "angular pipes and vue calls inside double braces are removed",
			in:   "Due {{ date | shortDate }} by {{ $t('owner') }}",
			want: []string{"Due", "by"},
		},
		{
			name: "mixed ICU plural and i18next interpolation",
			in:   "Hi {{name}}, {count, plural, one {# item} other {# items}}",
			want: []string{"Hi", ",", "0", "item", "0", "items"},
		},
		{
			name: "unbalanced braces still strip placeholders",
			in:   "Hello {name, you have {count, plural, one {item} other {items}}",
			want: []string{"Hello", "name,", "you", "have", "item", "items"},
		},
		{
			name: "braces around prose are kept as text",
			in:   "Use {literal brace} here",
			want: []string{"Use", "literal", "brace", "here"},
		},
		{
			name: "prose braces inside a branch do not close the branch early",
			in:   "{n, plural, one {a {literal text} b} other {c}}",
			want: []string{"a", "literal", "text", "b", "c"},
		},
		{
			name: "stray closing brace inside ICU text is blanked",
			in:   "{name} oops } here",
			want: []string{"oops", "here"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := strings.Fields(stripPlaceholders(tt.in))
			if !slices.Equal(got, tt.want) {
				t.Errorf("stripPlaceholders(%q) fields = %#v, want %#v", tt.in, got, tt.want)
			}
		})
	}
}
