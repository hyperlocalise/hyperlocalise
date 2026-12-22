package contenteditor

import (
	"net/url"
	"strings"
)

func NormalizeDictionaryProjectID(raw string) string {
	value := TrimDictionaryInput(raw)
	for i := 0; i < 2 && strings.Contains(value, "%"); i++ {
		decoded, err := url.PathUnescape(value)
		if err != nil || decoded == value {
			break
		}
		value = decoded
	}
	return TrimDictionaryInput(value)
}
