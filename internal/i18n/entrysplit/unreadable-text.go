package entrysplit

import (
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

// errNotUTF8 is shown to the person who uploaded the file. The web app's NOT_UTF8_REASON says
// the same.
var errNotUTF8 = errors.New("the file is not saved as UTF-8. Save it as UTF-8 (in Excel, as “CSV UTF-8”) and upload it again")

// binaryExts are the files whose bytes are not text.
var binaryExts = []string{".xlsx", ".docx", ".pptx", ".pdf", ".lottie", ".mqxlz"}

// checkReadableText refuses a text file saved in an encoding the parsers do not read, such as
// Windows-1252, when one of its strings lost letters. Saving those strings would damage them for
// good. A stray byte outside the strings, such as in a code comment, does no harm.
func checkReadableText(path string, content []byte, entries map[string]translationfileparser.EntriesCommandOutputValue) error {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(path)))
	if utf8.Valid(content) || slices.Contains(binaryExts, ext) {
		return nil
	}
	for key, value := range entries {
		if lostLetters(key) || lostLetters(entryText(value)) {
			return fmt.Errorf("translation file parser: parse %q: %w", path, errNotUTF8)
		}
	}
	return nil
}

func entryText(value translationfileparser.EntriesCommandOutputValue) string {
	switch typed := value.(type) {
	case string:
		return typed
	case map[string]any:
		text, _ := typed["text"].(string)
		return text
	}
	return ""
}

// lostLetters reports whether text holds bytes that are not UTF-8, or the character some
// decoders put in their place.
func lostLetters(text string) bool {
	return !utf8.ValidString(text) || strings.ContainsRune(text, utf8.RuneError)
}
