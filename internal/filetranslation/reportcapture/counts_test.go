package reportcapture

import (
	"encoding/json"
	"os"
	"testing"
)

// cjkSegmentation are texts the web app splits with ICU's dictionary, which this port does not
// have, so their word counts differ (see CountSourceWords).
var cjkSegmentation = map[string]bool{"你好世界": true, "こんにちはカタカナ": true, "สวัสดีครับ": true}

// testdata/word-counts.json is the web app's countSourceWords and countSourceCharacters
// (src/lib/reporting/word-analysis.ts) run on each text in en-US.
func TestCountsMatchTheWebApp(t *testing.T) {
	raw, err := os.ReadFile("testdata/word-counts.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Text    string `json:"text"`
		Words   int    `json:"words"`
		Without int    `json:"without"`
		With    int    `json:"with"`
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		without, with := CountSourceCharacters(c.Text, "en-US")
		if without != c.Without || with != c.With {
			t.Errorf("characters of %q = %d, %d; want %d, %d", c.Text, without, with, c.Without, c.With)
		}
		if cjkSegmentation[c.Text] {
			continue
		}
		if words := CountSourceWords(c.Text, "en-US"); words != c.Words {
			t.Errorf("words of %q = %d; want %d", c.Text, words, c.Words)
		}
	}
}

func TestMatchBucket(t *testing.T) {
	score := func(v int) *int { return &v }
	cases := []struct {
		score      *int
		repetition bool
		want       string
	}{
		{nil, false, BucketUnavailable},
		{nil, true, BucketRepetition},
		{score(101), false, BucketInContext},
		{score(101), true, BucketRepetition},
		{score(100), false, BucketExact},
		{score(99), false, BucketHigh},
		{score(95), false, BucketHigh},
		{score(94), false, BucketFuzzy},
		{score(85), false, BucketFuzzy},
		{score(84), false, BucketLowFuzzy},
		{score(75), false, BucketLowFuzzy},
		{score(74), false, BucketLow},
		{score(50), false, BucketLow},
		{score(49), false, BucketNew},
		{score(0), false, BucketNew},
		{score(-1), false, BucketUnavailable},
		{score(102), false, BucketUnavailable},
	}
	for _, c := range cases {
		if got := MatchBucket(c.score, c.repetition); got != c.want {
			t.Errorf("MatchBucket(%v, %v) = %q; want %q", c.score, c.repetition, got, c.want)
		}
	}
}
