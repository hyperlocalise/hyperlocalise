package main

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCountsWithoutTheText(t *testing.T) {
	clean, stray := place{"org-1", "project-1", "de-DE"}, place{"org-1", "project-1", "vi-VN"}
	counts := map[place]*count{clean: {}, stray: {}}
	counts[clean].add("de-DE", "Save", "Speichern")
	counts[stray].add("vi-VN", "Save your changes", "Lưu các 변경")
	counts[stray].add("vi-VN", "Save", "Lưu")

	var out strings.Builder
	require.NoError(t, write(&out, counts))
	require.Equal(t, "organization_id,project_id,locale,translations,wrong_script,model_notes,stray_symbols\n"+
		"org-1,project-1,vi-VN,2,1,0,0\n", out.String(), "only places with a match, and no text")
}
