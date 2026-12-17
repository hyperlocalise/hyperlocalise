package reportcapture

import (
	"reflect"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
)

func TestObjectOrderIsJavaScriptObjectOrder(t *testing.T) {
	got := objectOrder([]Entry{{"b", "1"}, {"10", "2"}, {"a", "3"}, {"2", "4"}, {"b", "5"}, {"01", "6"}, {"4294967295", "7"}})
	want := []Entry{{"2", "4"}, {"10", "2"}, {"b", "5"}, {"a", "3"}, {"01", "6"}, {"4294967295", "7"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("objectOrder = %v; want %v", got, want)
	}
}

func TestContextKeyMatchesMemoryEntries(t *testing.T) {
	for _, key := range []string{"greet", "a.b.c", "日本"} {
		if got, want := contextKey(key), memoryinterchange.ContextKey(key, ""); got != want {
			t.Errorf("contextKey(%q) = %q; want %q", key, got, want)
		}
	}
	if contextKey("") != "" {
		t.Error("an empty key has no context")
	}
}

func TestAnalysisScopeLockKeyIsTheWebAppKey(t *testing.T) {
	// analysisScopeLockKey({ organizationId: "org", projectId: "p", jobId: "job", targetLocale: "fr-FR", step: "translation" })
	if got := AnalysisScopeLockKey("org", "job", "fr-FR"); got != "reporting-analysis:org:job:job:fr-FR:translation" {
		t.Fatalf("lock key = %q", got)
	}
}
