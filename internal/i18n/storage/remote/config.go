package remote

import (
	"bytes"
	"cmp"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

// DecodeConfig reads the settings of an adapter. A field that the adapter doesn't know is an error,
// which also keeps API tokens out of the file.
func DecodeConfig(raw json.RawMessage, out any) error {
	if len(raw) == 0 {
		return fmt.Errorf("must not be empty")
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(out); err != nil {
		return fmt.Errorf("decode: %w", err)
	}
	return nil
}

// Token reads the API token from the variable that the settings name, or from the usual one.
func Token(configured, usual string) (string, error) {
	for _, name := range []string{strings.TrimSpace(configured), usual} {
		if name == "" {
			continue
		}
		if token := strings.TrimSpace(os.Getenv(name)); token != "" {
			return token, nil
		}
	}
	return "", fmt.Errorf("API token is required (%s)", cmp.Or(strings.TrimSpace(configured), usual))
}

// ServerURL checks the address of a server that people can host themselves.
func ServerURL(configured, usual string) (string, error) {
	address := strings.TrimRight(cmp.Or(strings.TrimSpace(configured), usual), "/")
	parsed, err := url.Parse(address)
	if err != nil || parsed.Host == "" || parsed.Scheme != "https" && parsed.Scheme != "http" {
		return "", fmt.Errorf("serverURL %q must be an address such as %s", configured, usual)
	}
	if parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", fmt.Errorf("serverURL must have no user name, query or fragment")
	}
	return address, nil
}

// MatchLocale finds the server's code of a locale. The mapping of the settings goes first. fr_FR and
// fr-FR are the same, and a locale without a region also fits one with a region and the other way
// round, but fr-CA never fits fr-FR.
func MatchLocale(locale string, mapping map[string]string, available []string) (string, error) {
	normalize := func(tag string) string {
		return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(tag), "_", "-"))
	}
	language := func(tag string) string {
		base, _, _ := strings.Cut(tag, "-")
		return base
	}
	mapped, isMapped := mapping[locale]
	wanted := normalize(cmp.Or(mapped, locale))
	var related []string
	for _, code := range available {
		tag := normalize(code)
		if tag == wanted {
			return code, nil
		}
		if !isMapped && language(tag) == language(wanted) && (tag == language(tag) || wanted == language(wanted)) {
			related = append(related, code)
		}
	}
	if len(related) == 1 {
		return related[0], nil
	}
	known := slices.Sorted(slices.Values(available))
	if len(related) > 1 {
		return "", fmt.Errorf("locale %s fits %s; choose one in localeMapping", locale, strings.Join(related, " and "))
	}
	return "", fmt.Errorf("locale %s is not in the project, which has %s; add the language there, or set its code in localeMapping", locale, strings.Join(known, ", "))
}

// MatchLocales is MatchLocale for several locales. Two that fit the same language are an error,
// because they would overwrite each other.
func MatchLocales(locales []string, mapping map[string]string, available []string) (map[string]string, error) {
	codes := make(map[string]string, len(locales))
	owners := make(map[string]string, len(locales))
	for _, locale := range locales {
		code, err := MatchLocale(locale, mapping, available)
		if err != nil {
			return nil, err
		}
		if owner, taken := owners[code]; taken && owner != locale {
			return nil, fmt.Errorf("locales %s and %s both fit %s; set their codes in localeMapping", owner, locale, code)
		}
		owners[code] = locale
		codes[locale] = code
	}
	return codes, nil
}

// HasPrefix reports whether a pull asks for the key.
func HasPrefix(key string, prefixes []string) bool {
	return len(prefixes) == 0 || slices.ContainsFunc(prefixes, func(prefix string) bool {
		prefix = strings.TrimSpace(prefix)
		return prefix != "" && strings.HasPrefix(key, prefix)
	})
}

// Usable groups the entries that can be sent by locale, and returns the others.
func Usable(entries []storage.Entry) (map[string][]storage.Entry, []storage.EntryID) {
	byLocale := map[string][]storage.Entry{}
	var skipped []storage.EntryID
	for _, entry := range entries {
		if strings.TrimSpace(entry.Key) == "" || strings.TrimSpace(entry.Locale) == "" ||
			strings.TrimSpace(entry.Value) == "" || entry.Context != "" {
			skipped = append(skipped, entry.ID())
			continue
		}
		byLocale[entry.Locale] = append(byLocale[entry.Locale], entry)
	}
	for _, group := range byLocale {
		slices.SortFunc(group, func(a, b storage.Entry) int { return CompareIDs(a.ID(), b.ID()) })
	}
	return byLocale, skipped
}

// CompareIDs orders entries by locale, key and context.
func CompareIDs(a, b storage.EntryID) int {
	return cmp.Or(strings.Compare(a.Locale, b.Locale), strings.Compare(a.Key, b.Key), strings.Compare(a.Context, b.Context))
}

// Warnings counts the strings that each problem holds back, in the order they were found.
type Warnings struct {
	codes    []string
	counts   map[string]int
	messages map[string]string
}

// Add counts one string. The first message of a code is the one that is shown.
func (w *Warnings) Add(code, message string) {
	if w.counts == nil {
		w.counts, w.messages = map[string]int{}, map[string]string{}
	}
	if w.counts[code] == 0 {
		w.codes = append(w.codes, code)
		w.messages[code] = message
	}
	w.counts[code]++
}

// List returns one warning for each code.
func (w *Warnings) List() []storage.Warning {
	var warnings []storage.Warning
	for _, code := range w.codes {
		warnings = append(warnings, storage.Warning{
			Code:    code,
			Message: fmt.Sprintf("%d string(s): %s", w.counts[code], w.messages[code]),
		})
	}
	return warnings
}
