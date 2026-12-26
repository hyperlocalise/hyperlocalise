package pipeline

import (
	"errors"
	"testing"
)

func TestMessagesRoundTripAndRejectBadInput(t *testing.T) {
	body, err := Encode(ChunkMessage{Version: MessageVersion, JobID: "j", ChunkID: "c", RunID: "r"})
	if err != nil || body != `{"version":1,"jobId":"j","chunkId":"c","workflowRunId":"r"}` {
		t.Fatalf("chunk body: %s %v", body, err)
	}
	if got, err := DecodeChunk(body); err != nil || got.RunID != "r" {
		t.Fatalf("decode chunk: %+v %v", got, err)
	}
	if got, err := DecodePrepare(`{"version":1,"jobId":"j","runId":"r"}`); err != nil || got.RunID != "r" {
		t.Fatalf("decode prepare: %+v %v", got, err)
	}
	if got, err := DecodePrepare(`{"version":1,"jobId":"j","runId":"r","targetLocales":["de-DE"]}`); err != nil ||
		len(got.TargetLocales) != 1 || got.TargetLocales[0] != "de-DE" {
		t.Fatalf("decode prepare with languages: %+v %v", got, err)
	}
	if got, err := DecodeFinish(`{"version":1,"jobId":"j","runId":"r"}`); err != nil || got.JobID != "j" {
		t.Fatalf("decode finish: %+v %v", got, err)
	}
	for _, body := range []string{"nope", `{"version":2,"jobId":"j","runId":"r"}`, `{"version":1,"jobId":"j"}`} {
		if _, err := DecodeFinish(body); !errors.Is(err, ErrInvalidMessage) {
			t.Fatalf("%q: expected ErrInvalidMessage, got %v", body, err)
		}
	}
}

func TestHoldsLease(t *testing.T) {
	if !HoldsLease("r", RunTranslating, "running", "r", "r", RunTranslating) {
		t.Fatal("the owning run holds the lease")
	}
	if HoldsLease("r", RunFinishing, "running", "r", "r", RunTranslating) {
		t.Fatal("a run in another status does not")
	}
	if HoldsLease("r", RunTranslating, "running", "other", "r", RunTranslating) {
		t.Fatal("a job claimed by another run does not")
	}
	if HoldsLease("r", RunTranslating, "cancelled", "r", "r", RunTranslating) {
		t.Fatal("a cancelled job does not")
	}
	if HoldsLease("old", RunTranslating, "running", "r", "r", RunTranslating) {
		t.Fatal("a message for an older run does not")
	}
}
