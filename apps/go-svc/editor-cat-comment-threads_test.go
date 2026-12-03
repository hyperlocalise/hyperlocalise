package main

import (
	"reflect"
	"testing"
)

func TestNormalizeEditorCatMentionIDs(t *testing.T) {
	first := "11111111-1111-4111-8111-111111111111"
	second := "22222222-2222-4222-8222-222222222222"
	got := normalizeEditorCatMentionIDs([]string{" " + first + " ", "not-a-uuid", first, second, ""})
	if want := []string{first, second}; !reflect.DeepEqual(got, want) {
		t.Fatalf("normalizeEditorCatMentionIDs() = %v, want %v", got, want)
	}

	many := make([]string, 0, editorCatMaxMentions+5)
	for i := 0; i < editorCatMaxMentions+5; i++ {
		many = append(many, "33333333-3333-4333-8333-"+leftPadInt(i, 12))
	}
	if got := normalizeEditorCatMentionIDs(many); len(got) != editorCatMaxMentions {
		t.Fatalf("kept %d mentions, want %d", len(got), editorCatMaxMentions)
	}
}

func leftPadInt(value, width int) string {
	digits := []byte{}
	for value > 0 || len(digits) == 0 {
		digits = append([]byte{byte('0' + value%10)}, digits...)
		value /= 10
	}
	for len(digits) < width {
		digits = append([]byte{'0'}, digits...)
	}
	return string(digits)
}

func TestDecodeEditorCatMentionIDs(t *testing.T) {
	if got := decodeEditorCatMentionIDs(nil); len(got) != 0 || got == nil {
		t.Fatalf("decode(nil) = %#v, want empty slice", got)
	}
	if got := decodeEditorCatMentionIDs([]byte(`["a","b"]`)); !reflect.DeepEqual(got, []string{"a", "b"}) {
		t.Fatalf("decode() = %v", got)
	}
	if got := decodeEditorCatMentionIDs([]byte(`{bad`)); len(got) != 0 {
		t.Fatalf("decode(bad) = %v, want empty", got)
	}
}

func TestThreadRootID(t *testing.T) {
	parent := "root"
	if got := threadRootID(&parent, "reply"); got != "root" {
		t.Fatalf("reply root = %q", got)
	}
	if got := threadRootID(nil, "root"); got != "root" {
		t.Fatalf("root comment root = %q", got)
	}
}

func TestValidNotificationPreferencesBody(t *testing.T) {
	on := true
	digest := "digest"
	weekly := "weekly"
	if !validNotificationPreferencesBody(notificationPreferencesBody{EmailEnabled: &on, EmailFormat: &digest}) {
		t.Fatal("body without directEmailEnabled should stay valid for older clients")
	}
	if validNotificationPreferencesBody(notificationPreferencesBody{EmailEnabled: &on, EmailFormat: &weekly}) {
		t.Fatal("unknown format accepted")
	}
	if validNotificationPreferencesBody(notificationPreferencesBody{EmailFormat: &digest}) {
		t.Fatal("missing emailEnabled accepted")
	}
}
