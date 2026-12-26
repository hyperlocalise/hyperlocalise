package translationfileparser

import (
	"path/filepath"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/pluralrules"
)

// pluralCategoryOther is the form every language has.
const pluralCategoryOther = "other"

// pluralCategoryOrder is the CLDR order plural forms are written in.
var pluralCategoryOrder = []string{
	pluralrules.CategoryZero,
	pluralrules.CategoryOne,
	pluralrules.CategoryTwo,
	pluralrules.CategoryFew,
	pluralrules.CategoryMany,
	pluralCategoryOther,
}

func isPluralCategory(name string) bool {
	for _, category := range pluralCategoryOrder {
		if category == name {
			return true
		}
	}
	return false
}

// targetOnlyPluralCategories returns, in CLDR order, the categories a file's plural does
// not have but translated reports a value for.
func targetOnlyPluralCategories(present map[string]struct{}, translated func(category string) bool) []string {
	var out []string
	for _, category := range pluralCategoryOrder {
		if _, ok := present[category]; ok {
			continue
		}
		if translated(category) {
			out = append(out, category)
		}
	}
	return out
}

// targetPluralFormKeys returns the values whose key is a plural form the target locale
// uses and the source file lacks, such as "items.few" for Polish written from English.
// The source must have the same plural's "other" form, under one of the separators the
// writers use. Ingest creates those keys for the target's own forms; without this they
// would be dropped as keys the source file does not have.
func targetPluralFormKeys(entries, values map[string]string, targetLocale string) map[string]string {
	if strings.TrimSpace(targetLocale) == "" {
		return nil
	}
	categories := pluralrules.Categories(targetLocale, "plural")
	if len(categories) == 0 {
		return nil
	}
	var out map[string]string
	for key, value := range values {
		if _, ok := entries[key]; ok {
			continue
		}
		base, category, ok := splitPluralFormKey(key)
		if !ok {
			continue
		}
		if _, ok := categories[category]; !ok {
			continue
		}
		if _, ok := entries[base+"other"]; !ok {
			continue
		}
		if out == nil {
			out = map[string]string{}
		}
		out[key] = value
	}
	return out
}

// splitPluralFormKey splits "items.few" into "items." and "few", and "msgid||few" into
// "msgid||" and "few".
func splitPluralFormKey(key string) (string, string, bool) {
	cut := strings.LastIndexByte(key, '.')
	if index := strings.LastIndex(key, poKeySeparator); index >= 0 && index+len(poKeySeparator) > cut+1 {
		cut = index + len(poKeySeparator) - 1
	}
	if cut < 0 {
		return "", "", false
	}
	category := key[cut+1:]
	if !isPluralCategory(category) || category == "other" {
		return "", "", false
	}
	return key[:cut+1], category, true
}

// lineIndentBefore returns the spaces and tabs that start the line holding offset, when
// only whitespace comes before it on that line.
func lineIndentBefore(text string, offset int) string {
	if offset < 0 || offset > len(text) {
		return ""
	}
	lineStart := strings.LastIndexByte(text[:offset], '\n') + 1
	indent := text[lineStart:offset]
	if strings.TrimLeft(indent, " \t") != "" {
		return ""
	}
	return indent
}

// PluralForm says that a key is one form of a plural message: Base is the key without
// the category, separator included ("files." or "msgid||"), and Base+Category is the key.
type PluralForm struct {
	Base     string
	Category string
}

// PluralFormsForSource returns the keys of path that are forms of a plural message:
// Android <plurals> items, stringsdict plural rules and gettext msgid_plural messages.
// Other formats return none. Most keep plurals inside one ICU message; YAML does not mark
// them, so ingest finds a Rails file's by their keys (withYamlPluralForms in the web app).
func PluralFormsForSource(path string, content []byte) (map[string]PluralForm, error) {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(path)))
	switch {
	case ext == ".po" || ext == ".pot":
		return poPluralForms(content)
	case ext == ".stringsdict":
		doc, err := parseStringsdictDocument(content)
		if err != nil {
			return nil, err
		}
		return doc.pluralForms(), nil
	case ext == ".xml" && IsAndroidStringResourcePath(path):
		doc, err := parseAndroidResourceDocument(content)
		if err != nil {
			return nil, err
		}
		out := map[string]PluralForm{}
		for _, entry := range doc.entries {
			if entry.pluralName == "" {
				continue
			}
			out[entry.key] = PluralForm{Base: entry.pluralName + ".", Category: strings.TrimPrefix(entry.key, entry.pluralName+".")}
		}
		return out, nil
	}
	return nil, nil
}

func (d stringsdictDocument) pluralForms() map[string]PluralForm {
	values := make(map[string]string, len(d.entries))
	for _, entry := range d.entries {
		values[entry.key] = entry.sourceValue
	}
	out := map[string]PluralForm{}
	for _, entry := range d.entries {
		lastDot := strings.LastIndexByte(entry.key, '.')
		if lastDot < 0 || !isPluralCategory(entry.key[lastDot+1:]) {
			continue
		}
		base := entry.key[:lastDot+1]
		if strings.TrimSpace(values[base+"NSStringFormatSpecTypeKey"]) != "NSStringPluralRuleType" {
			continue
		}
		out[entry.key] = PluralForm{Base: base, Category: entry.key[lastDot+1:]}
	}
	return out
}
