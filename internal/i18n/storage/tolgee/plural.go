package tolgee

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/icuparser"
)

// NormalText is the same for a local text and for the way Tolgee writes it. Tolgee writes an ICU plural
// with a line for each form, moves the words around it into each form, and leaves out empty forms.
// Other texts it keeps as they are.
func (a *Adapter) NormalText(text string) string {
	parsed, ok := parsePlural(text)
	if !ok {
		return text
	}
	var out strings.Builder
	fmt.Fprintf(&out, "{%q, %s, offset:%d", parsed.argument, pluralKeyword(parsed.ordinal), parsed.offset)
	for _, selector := range slices.Sorted(maps.Keys(parsed.forms)) {
		fmt.Fprintf(&out, " %s ", selector)
		writeForm(&out, parsed.forms[selector])
	}
	out.WriteString("}")
	return out.String()
}

func pluralKeyword(ordinal bool) string {
	if ordinal {
		return "selectordinal"
	}
	return "plural"
}

func writeForm(out *strings.Builder, form []icuparser.Element) {
	out.WriteString("{")
	for _, element := range form {
		switch element := element.(type) {
		case icuparser.LiteralElement:
			fmt.Fprintf(out, "%q", element.Value)
		case icuparser.PoundElement:
			out.WriteString("#")
		case icuparser.ArgumentElement:
			fmt.Fprintf(out, "{%q}", element.Value)
		case icuparser.NumberElement:
			fmt.Fprintf(out, "{%q, number, %q}", element.Value, element.Style)
		case icuparser.DateElement:
			fmt.Fprintf(out, "{%q, date, %q}", element.Value, element.Style)
		case icuparser.TimeElement:
			fmt.Fprintf(out, "{%q, time, %q}", element.Value, element.Style)
		case icuparser.SelectElement:
			fmt.Fprintf(out, "{%q, select", element.Value)
			for _, option := range element.Options {
				fmt.Fprintf(out, " %s ", option.Selector)
				writeForm(out, option.Value)
			}
			out.WriteString("}")
		case icuparser.PluralElement:
			fmt.Fprintf(out, "{%q, %s, offset:%d", element.Value, pluralKeyword(element.Ordinal), element.Offset)
			for _, option := range element.Options {
				fmt.Fprintf(out, " %s ", option.Selector)
				writeForm(out, option.Value)
			}
			out.WriteString("}")
		}
	}
	out.WriteString("}")
}

type plural struct {
	argument string
	ordinal  bool
	offset   int
	forms    map[string][]icuparser.Element
}

func hasOffset(text string) bool {
	parsed, ok := parsePlural(text)
	return ok && parsed.offset != 0
}

// parsePlural reads a text with one plural in it, and maybe words around that.
func parsePlural(text string) (plural, bool) {
	elements, err := icuparser.Parse(text, &icuparser.ParseOptions{IgnoreTag: true})
	if err != nil {
		return plural{}, false
	}
	at := -1
	for i, element := range elements {
		if element.Type() != icuparser.TypePlural {
			continue
		}
		if at >= 0 {
			return plural{}, false
		}
		at = i
	}
	if at < 0 {
		return plural{}, false
	}
	found, ok := elements[at].(icuparser.PluralElement)
	if !ok {
		return plural{}, false
	}
	parsed := plural{argument: found.Value, ordinal: found.Ordinal, offset: found.Offset, forms: map[string][]icuparser.Element{}}
	for _, option := range found.Options {
		var form []icuparser.Element
		for _, part := range [][]icuparser.Element{elements[:at], option.Value, elements[at+1:]} {
			for _, element := range part {
				form = appendJoined(form, element)
			}
		}
		if len(form) > 0 {
			parsed.forms[option.Selector] = form
		}
	}
	return parsed, true
}

// appendJoined adds an element, and joins two literals next to each other.
func appendJoined(form []icuparser.Element, element icuparser.Element) []icuparser.Element {
	literal, ok := element.(icuparser.LiteralElement)
	if !ok {
		return append(form, element)
	}
	if literal.Value == "" {
		return form
	}
	if len(form) > 0 {
		if last, ok := form[len(form)-1].(icuparser.LiteralElement); ok {
			form[len(form)-1] = icuparser.LiteralElement{Value: last.Value + literal.Value}
			return form
		}
	}
	return append(form, literal)
}
