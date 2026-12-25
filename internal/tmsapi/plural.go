package tmsapi

import (
	"encoding/json"
	"strings"
)

// PluralForms reads the forms of a plural text that a pull stored as JSON, such
// as {"one":"%d file","other":"%d files"}. ok is false for any other text.
func PluralForms(value string) (forms map[string]string, ok bool) {
	value = strings.TrimSpace(value)
	if !strings.HasPrefix(value, "{") {
		return nil, false
	}
	if err := json.Unmarshal([]byte(value), &forms); err != nil || len(forms) == 0 {
		return nil, false
	}
	for name := range forms {
		switch name {
		case "zero", "one", "two", "few", "many", "other":
		default:
			return nil, false
		}
	}
	return forms, true
}

// EmptyPlural reports whether value is a plural text without any words, which a
// TMS answers for a plural nobody translated yet.
func EmptyPlural(value string) bool {
	forms, ok := PluralForms(value)
	if !ok {
		return false
	}
	for _, text := range forms {
		if strings.TrimSpace(text) != "" {
			return false
		}
	}
	return true
}
