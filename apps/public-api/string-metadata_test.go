package main

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestValidCustomMetadataEntryCountsCharacters(t *testing.T) {
	for _, letter := range []string{"a", "é", "決"} {
		longest := strings.Repeat(letter, maxCustomMetadataValueRunes)
		assert.True(t, validCustomMetadataEntry("ticket", longest), letter)
		assert.False(t, validCustomMetadataEntry("ticket", longest+letter), letter)
	}
}
