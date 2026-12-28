package joblifecycle

import "testing"

func TestFailureCountsMain(t *testing.T) {
	cases := map[string]struct {
		counts FailureCounts
		want   string
	}{
		"none":  {FailureCounts{}, ""},
		"most":  {FailureCounts{"b": 3, "a": 1}, "b"},
		"equal": {FailureCounts{"b": 2, "a": 2, "c": 1}, "a"},
	}
	for name, tc := range cases {
		if got := tc.counts.Main(); got != tc.want {
			t.Errorf("%s: got %q, want %q", name, got, tc.want)
		}
	}
}

func TestLocaleFailedEventsSayWhy(t *testing.T) {
	events := LocaleOutcomeEvents(nil, []string{"fr-FR", "de-DE"}, map[string]LocaleFailure{
		"fr-FR": {Cause: "model_timeout", Counts: FailureCounts{"model_timeout": 2}},
	}, nil)
	fr := events[0].Payload.(map[string]any)
	if fr["cause"] != "model_timeout" || fr["failureCounts"].(FailureCounts)["model_timeout"] != 2 {
		t.Fatalf("fr-FR: %+v", fr)
	}
	if de := events[1].Payload.(map[string]any); len(de) != 0 {
		t.Fatalf("a locale without a known cause keeps an empty payload: %+v", de)
	}
}

func TestLocaleCompletedEventsCountStringsLeftForPeople(t *testing.T) {
	events := LocaleOutcomeEvents([]OutputFile{{FileID: "file_fr", Locale: "fr-FR"}, {FileID: "file_de", Locale: "de-DE"}}, nil, nil,
		map[string]int{"fr-FR": 3, "de-DE": 0})
	if fr := events[0].Payload.(map[string]any); fr["heldCount"] != 3 || fr["fileId"] != "file_fr" {
		t.Fatalf("fr-FR: %+v", fr)
	}
	if de := events[1].Payload.(map[string]any); len(de) != 1 || de["fileId"] != "file_de" {
		t.Fatalf("a locale with nothing left over only names its file: %+v", de)
	}
}

func TestAllowsIncompleteFile(t *testing.T) {
	for _, tc := range []struct {
		failed, total int
		want          bool
	}{
		{0, 100, false}, {1, 100, true}, {5, 100, true}, {6, 100, false}, {1, 20, true}, {1, 19, false}, {0, 0, false}, {1, 0, false},
	} {
		if got := AllowsIncompleteFile(tc.failed, tc.total); got != tc.want {
			t.Errorf("%d of %d failed: %t", tc.failed, tc.total, got)
		}
	}
}
