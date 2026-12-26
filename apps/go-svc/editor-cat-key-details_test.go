package main

import (
	"errors"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/keymeta"
	"github.com/stretchr/testify/require"
)

func TestParseEditorCatKeyContext(t *testing.T) {
	note := func(value string) *string { return &value }
	failureCode := func(err error) string {
		var catErr *editorCatError
		require.True(t, errors.As(err, &catErr), err)
		return catErr.Code
	}

	saved, err := parseEditorCatKeyContext("key-1", editorCatKeyContextBody{
		ExternalStringID: " key-1 ",
		Context:          note("  Checkout button.\nKeep it under 20 characters.  "),
	})
	require.NoError(t, err)
	require.Equal(t, "Checkout button.\nKeep it under 20 characters.", *saved)

	saved, err = parseEditorCatKeyContext("key-1", editorCatKeyContextBody{ExternalStringID: "key-1"})
	require.NoError(t, err)
	require.Nil(t, saved, "null clears the note")

	saved, err = parseEditorCatKeyContext("key-1", editorCatKeyContextBody{ExternalStringID: "key-1", Context: note(" \n ")})
	require.NoError(t, err)
	require.Nil(t, saved, "a blank note clears it")

	saved, err = parseEditorCatKeyContext("key-1", editorCatKeyContextBody{
		ExternalStringID: "key-1",
		Context:          note(strings.Repeat("ü", keymeta.MaxContextLength)),
	})
	require.NoError(t, err)
	require.Len(t, []rune(*saved), keymeta.MaxContextLength)

	_, err = parseEditorCatKeyContext("key-1", editorCatKeyContextBody{
		ExternalStringID: "key-1",
		Context:          note(strings.Repeat("a", keymeta.MaxContextLength+1)),
	})
	require.Equal(t, "invalid_context", failureCode(err))

	_, err = parseEditorCatKeyContext("key-1", editorCatKeyContextBody{ExternalStringID: "key-2", Context: note("x")})
	require.Equal(t, "invalid_project_payload", failureCode(err))
}
