package syncsvc

import (
	"context"
	"strings"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

// loudAdapter is a TMS that keeps every text in capitals.
type loudAdapter struct{ fakeAdapter }

func (*loudAdapter) NormalText(text string) string { return strings.ToUpper(text) }

func TestPushAcceptsTheSpellingOfTheTMS(t *testing.T) {
	entry := frenchTitle("Panier", "")
	adapter := &loudAdapter{fakeAdapter{
		pullResults: []storage.PullResult{{}, {Snapshot: snapshotOf(frenchTitle("PANIER", ""))}},
		pushResult:  storage.PushResult{Applied: []storage.EntryID{entry.ID()}},
	}}
	local := &fakeLocalStore{readSnapshot: snapshotOf(entry)}

	report, err := New().Push(context.Background(), PushInput{Adapter: adapter, Local: local})
	if err != nil || len(report.Conflicts) > 0 {
		t.Fatalf("push = %+v, %v", report, err)
	}
	if len(local.synced) != 1 || local.synced[0].SyncedHash != SyncedHash("PANIER") {
		t.Fatalf("recorded %+v, want the hash of the text that the TMS and the file share", local.synced)
	}

	adapter.pullResult = storage.PullResult{Snapshot: snapshotOf(frenchTitle("PANIER", ""))}
	report, err = New().Pull(context.Background(), PullInput{Adapter: adapter, Local: local})
	if err != nil || len(report.Unchanged) != 1 || len(report.Updates) > 0 {
		t.Fatalf("pull = %+v, %v; want the local spelling to stay", report, err)
	}
}

func TestSyncComparesTheSharedTextWithTheLastSync(t *testing.T) {
	curated := storage.EntryProvenance{Origin: storage.OriginHuman, State: storage.StateCurated}
	local := frenchTitle("Mon panier", "PANIER")
	local.Provenance = curated
	remote := snapshotOf(frenchTitle("PANIER", ""))
	normal := normalText(&loudAdapter{})

	report, _ := buildPushReport(snapshotOf(local), remote, PushOptions{}, normal)
	if len(report.Updates) != 1 || len(report.Conflicts) > 0 {
		t.Errorf("push = %+v; only the local text changed, so it is sent", report)
	}

	local.Value = "panier"
	report = buildPullReport(snapshotOf(local), snapshotOf(frenchTitle("MON PANIER", "")), PullOptions{}, normal)
	if len(report.Updates) != 1 || len(report.Conflicts) > 0 {
		t.Errorf("pull = %+v; only the TMS's text changed, so it is taken", report)
	}
}
