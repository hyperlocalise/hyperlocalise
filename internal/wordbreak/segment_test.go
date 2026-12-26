package wordbreak

import (
	"encoding/json"
	"os"
	"testing"
)

// testdata/segments.json is written by the web app's word-segmentation-golden.test.ts from
// Intl.Segmenter in Node: each text's segments as [end, isWordLike], in UTF-16 code units.
func TestSegmentsMatchIntlSegmenter(t *testing.T) {
	raw, err := os.ReadFile("testdata/segments.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Text     string   `json:"text"`
		Segments [][2]int `json:"segments"`
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases) < 2000 {
		t.Fatalf("golden has %d cases; want at least 2000", len(cases))
	}
	for _, c := range cases {
		got := Segments(c.Text)
		want := make([]Segment, len(c.Segments))
		start := 0
		wantWords := 0
		for i, s := range c.Segments {
			want[i] = Segment{Start: start, End: s[0], WordLike: s[1] == 1}
			start = s[0]
			wantWords += s[1]
		}
		if !equalSegments(got, want) {
			t.Errorf("segments of %q\n got  %v\n want %v", c.Text, got, want)
			continue
		}
		if words := CountWords(c.Text); words != wantWords {
			t.Errorf("CountWords(%q) = %d; want %d", c.Text, words, wantWords)
		}
	}
}

func equalSegments(a, b []Segment) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestCountWords(t *testing.T) {
	cases := []struct {
		text string
		want int
	}{
		{"", 0},
		{"Hello world", 2},
		{"你好世界", 2},
		{"こんにちはカタカナ", 2},
		{"สวัสดีครับ", 2},
		{"안녕하세요 세계", 2},
	}
	for _, c := range cases {
		if got := CountWords(c.text); got != c.want {
			t.Errorf("CountWords(%q) = %d; want %d", c.text, got, c.want)
		}
	}
}

func BenchmarkCountWordsJapanese(b *testing.B) {
	text := "このボタンを押すとファイルがダウンロードされます。新しいバージョンが利用可能です"
	for b.Loop() {
		CountWords(text)
	}
}

func BenchmarkCountWordsEnglish(b *testing.B) {
	text := "Press this button to download the file. A new version is available."
	for b.Loop() {
		CountWords(text)
	}
}
