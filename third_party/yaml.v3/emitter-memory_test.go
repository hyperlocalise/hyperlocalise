package yaml

import (
	"bytes"
	"fmt"
	"io"
	"strconv"
	"testing"
)

// The emitter must not keep the events it has already written: a 25 MB file has over a million.
func TestEmitterReusesWrittenEvents(t *testing.T) {
	root := &Node{Kind: MappingNode, Tag: "!!map"}
	for i := 0; i < 50000; i++ {
		root.Content = append(
			root.Content,
			&Node{Kind: ScalarNode, Tag: "!!str", Value: "key_" + strconv.Itoa(i)},
			&Node{Kind: SequenceNode, Tag: "!!seq", Content: []*Node{
				{Kind: ScalarNode, Tag: "!!str", Value: "text"},
			}},
		)
	}

	encoder := NewEncoder(io.Discard)
	if err := encoder.Encode(root); err != nil {
		t.Fatal(err)
	}
	if got, limit := cap(encoder.encoder.emitter.events), 4*maxWrittenEvents; got > limit {
		t.Errorf("the event queue grew to %d slots, want at most %d", got, limit)
	}
	if err := encoder.Close(); err != nil {
		t.Fatal(err)
	}
}

// Reusing the queue must not drop, reorder or change what is written.
func TestEmitterWritesLargeDocumentUnchanged(t *testing.T) {
	var source bytes.Buffer
	// Sections have different numbers of events, so the queue is reused at different places.
	for i := 0; i < 5000; i++ {
		fmt.Fprintf(&source, "# above %d\nsection_%d: # beside %d\n    title: Title %d\n", i, i, i, i)
		if i%2 == 0 {
			fmt.Fprintf(&source, "    steps:\n        - First %d\n        - name: Second %d\n          done: true\n        - []\n", i, i)
		}
		if i%3 == 0 {
			fmt.Fprintf(&source, "    empty: {}\n    text: |\n        Line one %d\n        Line two\n", i)
		}
	}
	var doc Node
	if err := Unmarshal(source.Bytes(), &doc); err != nil {
		t.Fatal(err)
	}
	out, err := Marshal(&doc)
	if err != nil {
		t.Fatal(err)
	}
	want, got := bytes.Split(source.Bytes(), []byte("\n")), bytes.Split(out, []byte("\n"))
	for i := 0; i < len(want) && i < len(got); i++ {
		if !bytes.Equal(want[i], got[i]) {
			t.Fatalf("line %d is %q, want %q", i+1, got[i], want[i])
		}
	}
	if len(want) != len(got) {
		t.Fatalf("wrote %d lines, want %d", len(got), len(want))
	}
}
