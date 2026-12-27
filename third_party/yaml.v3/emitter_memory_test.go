package yaml

import (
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
	if got, limit := cap(encoder.encoder.emitter.events), 4*max_written_events; got > limit {
		t.Errorf("the event queue grew to %d slots, want at most %d", got, limit)
	}
	if err := encoder.Close(); err != nil {
		t.Fatal(err)
	}
}
