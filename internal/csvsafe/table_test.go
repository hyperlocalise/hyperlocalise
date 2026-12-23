package csvsafe

import (
	"strings"
	"testing"
)

func TestUnescapeFormulaReversesEscape(t *testing.T) {
	for _, value := range []string{"", "plain", "=SUM(A1)", "+1", "-1", "@cmd", "'quoted'", "'", "''", "it's", "'=Acme", "''=Acme", "'\tx"} {
		if got := UnescapeFormula(EscapeFormula(value)); got != value {
			t.Errorf("round trip %q = %q", value, got)
		}
	}
}

func TestReadTable(t *testing.T) {
	tests := []struct {
		name, in string
	}{
		{"comma", "Term,Description\n'=x,a;b\n"},
		{"semicolon", "Term;Description\n'=x;\"a;b\"\n"},
		{"bom and crlf", "\uFEFFTerm,Description\r\n'=x,a;b\r\n"},
		{"no trailing newline", "Term,Description\n'=x,a;b"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			table, err := ReadTable(strings.NewReader(tt.in))
			if err != nil {
				t.Fatal(err)
			}
			if len(table.Rows) != 1 || table.Value(table.Rows[0], "term") != "=x" || table.Value(table.Rows[0], "DESCRIPTION") != "a;b" {
				t.Fatalf("table = %#v", table)
			}
			if !table.Has("Term") || table.Has("missing") || table.Value(table.Rows[0], "missing") != "" {
				t.Fatalf("column lookup is wrong: %#v", table)
			}
		})
	}
}

func TestTableTextKeepsWhitespace(t *testing.T) {
	table, err := ReadTable(strings.NewReader("term\n\" panier \"\n"))
	if err != nil {
		t.Fatal(err)
	}
	if text, value := table.Text(table.Rows[0], "Term"), table.Value(table.Rows[0], "Term"); text != " panier " || value != "panier" {
		t.Fatalf("text = %q, value = %q", text, value)
	}
}

func TestReadTableRejectsBrokenFiles(t *testing.T) {
	tests := map[string]struct{ in, want string }{
		"empty":            {"", "no header row"},
		"blank header":     {"\nterm\n", "no header row"},
		"duplicate column": {"term,Term\na,b\n", "more than once"},
		"ragged row":       {"term,description\na\n", "wrong number of fields"},
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			if _, err := ReadTable(strings.NewReader(tt.in)); err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("err = %v, want %q", err, tt.want)
			}
		})
	}
}
