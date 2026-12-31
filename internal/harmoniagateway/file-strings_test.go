package harmoniagateway

import (
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	harmoniav1 "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
)

const (
	keyA = "00000000-0000-4000-8000-00000000000a"
	keyB = "00000000-0000-4000-8000-00000000000b"
	keyC = "00000000-0000-4000-8000-00000000000c"
)

func partOfFile(kind harmoniav1.ScopeKind, keyIDs ...string) *harmoniav1.Scope {
	scope := proto.CloneOf(testScope)
	scope.Kind, scope.KeyIds = kind, keyIDs
	return scope
}

func fileKinds() []harmoniafeed.EntityKind {
	return []harmoniafeed.EntityKind{
		harmoniafeed.KindTranslation, harmoniafeed.KindTranslationKey,
		harmoniafeed.KindTranslationComment, harmoniafeed.KindSegmentLock,
	}
}

func withFileParts(cfg *Config) {
	source := ScopeSource{Authorizer: cfg.Authorizer, Store: fakeStore{}, Kinds: fileKinds(), Family: harmoniafeed.FamilyEditor}
	cfg.Scopes = map[harmoniav1.ScopeKind]ScopeSource{kindFileStrings: source, kindFileActivity: source}
}

func TestFileStringsScopeKeyIDs(t *testing.T) {
	h := newHarness(t, withFileParts)
	tooMany := make([]string, maxScopeKeys+1)
	for i := range tooMany {
		tooMany[i] = benchmarkKeyID(i)
	}
	for _, test := range []struct {
		name  string
		scope *harmoniav1.Scope
		want  string
	}{
		{"some strings", partOfFile(kindFileStrings, keyA, keyB), ""},
		{"as many as fit", partOfFile(kindFileStrings, tooMany[:maxScopeKeys]...), ""},
		{"activity", partOfFile(kindFileActivity), ""},
		{"none", partOfFile(kindFileStrings), "scope.key_ids is required"},
		{"too many", partOfFile(kindFileStrings, tooMany...), "more than 500"},
		{"out of order", partOfFile(kindFileStrings, keyB, keyA), "ascending order"},
		{"twice", partOfFile(kindFileStrings, keyA, keyA), "ascending order"},
		{"capitals", partOfFile(kindFileStrings, "00000000-0000-4000-8000-00000000000A"), "lower case"},
		{"not an id", partOfFile(kindFileStrings, "a"), "UUIDs"},
		{"whole file", partOfFile(kindFile, keyA), "scope.key_ids does not belong"},
		{"activity with strings", partOfFile(kindFileActivity, keyA), "scope.key_ids does not belong"},
	} {
		_, err := h.gateway.source(test.scope)
		if test.want == "" {
			require.NoError(t, err, test.name)
		} else {
			require.ErrorContains(t, err, test.want, test.name)
		}
	}
}

func TestFilePartsHaveTheirOwnKeys(t *testing.T) {
	keys := map[string]bool{}
	scopes := []*harmoniav1.Scope{
		testScope, partOfFile(kindFileActivity), partOfFile(kindFileStrings, keyA),
		partOfFile(kindFileStrings, keyB), partOfFile(kindFileStrings, keyA, keyB),
	}
	for _, scope := range scopes {
		keys[scopeKey(scope)] = true
	}
	require.Len(t, keys, len(scopes))
	require.Equal(t, scopeKey(testScope), presenceScopeKey(partOfFile(kindFileActivity)), "everyone in the file sees each other")
}

func TestSplitBatchOfFileStrings(t *testing.T) {
	h := newHarness(t, withFileParts)
	scope := partOfFile(kindFileStrings, keyA, keyC)
	split := func(change harmoniafeed.Change) (int, bool) {
		out, reset := splitBatch(h.gateway.sources[kindFileStrings], scope, []harmoniafeed.Change{change})
		return len(out), reset
	}
	for _, test := range []struct {
		name   string
		change harmoniafeed.Change
		want   int
	}{
		{"its string", harmoniafeed.Change{Kind: harmoniafeed.KindTranslationKey, EntityID: keyA}, 1},
		{"another string", harmoniafeed.Change{Kind: harmoniafeed.KindTranslationKey, EntityID: keyB}, 0},
		{"its string deleted", harmoniafeed.Change{Kind: harmoniafeed.KindTranslationKey, EntityID: keyC, Deleted: true}, 1},
		{"its translation", harmoniafeed.Change{Kind: harmoniafeed.KindTranslation, EntityID: "t", KeyID: keyC, Locale: "fr"}, 1},
		{"its translation in another language", harmoniafeed.Change{Kind: harmoniafeed.KindTranslation, EntityID: "t", KeyID: keyC, Locale: "de"}, 0},
		{"another translation", harmoniafeed.Change{Kind: harmoniafeed.KindTranslation, EntityID: "t", KeyID: keyB, Locale: "fr"}, 0},
		{"its comment", harmoniafeed.Change{Kind: harmoniafeed.KindTranslationComment, EntityID: "c", KeyID: keyA, Locale: "fr"}, 1},
		{"a lock that does not name its string", harmoniafeed.Change{Kind: harmoniafeed.KindSegmentLock, EntityID: "l", Locale: "fr", Deleted: true}, 1},
	} {
		count, reset := split(test.change)
		require.Equal(t, test.want, count, test.name)
		require.False(t, reset, test.name)
	}
	_, reset := split(harmoniafeed.Change{Kind: harmoniafeed.KindReset, ResetFamily: harmoniafeed.FamilyEditor, ResetFileIDs: []string{"file-1"}})
	require.True(t, reset, "a bulk write to the file")
	_, reset = split(harmoniafeed.Change{Kind: harmoniafeed.KindReset, ResetFamily: harmoniafeed.FamilyEditor, ResetFileIDs: []string{"file-2"}})
	require.False(t, reset, "a bulk write to another file")
}

// One connection follows several parts of a file, and is in the file's presence once.
func TestFollowingPartsOfAFile(t *testing.T) {
	presence := newFakePresence()
	h := newHarness(t, func(cfg *Config) {
		withFileParts(cfg)
		cfg.Presence, cfg.People = presence, fakePeople{}
	})
	c := h.connect(t, testToken)
	c.write(subscribeTo(2, "one", partOfFile(kindFileStrings, keyA), cursor(t, testCursorA)))
	h.feed.next(t)
	require.Equal(t, "one", c.next().GetDelta().GetSubscriptionId())
	c.write(subscribeTo(3, "two", partOfFile(kindFileStrings, keyB), cursor(t, testCursorA)))
	h.feed.next(t)
	require.Equal(t, "two", c.next().GetDelta().GetSubscriptionId())
	require.Empty(t, presence.only(scopeKey(testScope)).ConnectionID, "strings alone have no presence")

	c.write(subscribeTo(4, "activity", partOfFile(kindFileActivity), cursor(t, testCursorA)))
	h.feed.next(t)
	require.Eventually(t, func() bool { return presence.only(scopeKey(testScope)).ConnectionID != "" }, 2*time.Second, 5*time.Millisecond)

	c.write(subscribeTo(5, "again", partOfFile(kindFileStrings, keyA), ""))
	for {
		message := c.next()
		if failure := message.GetError(); failure != nil {
			require.Equal(t, "again", failure.GetSubscriptionId())
			require.Equal(t, harmoniav1.ErrorCode_ERROR_CODE_INVALID_ARGUMENT, failure.GetCode())
			return
		}
	}
}

func benchmarkKeyID(i int) string {
	return uuid.UUID{0: byte(i >> 24), 1: byte(i >> 16), 2: byte(i >> 8), 3: byte(i), 6: 0x40, 8: 0x80}.String()
}

func benchmarkRecords(ids []string) []*harmoniav1.Record {
	updated := timestamppb.New(time.Unix(1_700_000_000, 0))
	records := make([]*harmoniav1.Record, 0, 2*len(ids))
	for i, id := range ids {
		text := fmt.Sprintf("Save the changes to item %d before you leave this page", i)
		records = append(records,
			&harmoniav1.Record{Entity: &harmoniav1.Record_Key{Key: &harmoniav1.Key{
				Id: id, ProjectId: "project-1", Branch: "main", FileId: keyA, Name: fmt.Sprintf("checkout.section.item_%d.label", i),
				SourceText: text, Version: 1, UpdatedAt: updated, Position: int32(i + 1),
			}}},
			&harmoniav1.Record{Entity: &harmoniav1.Record_Translation{Translation: &harmoniav1.Translation{
				Id: id, KeyId: id, Locale: "fr", Text: text, Version: 2, UpdatedAt: updated,
				Status: harmoniav1.TranslationStatus_TRANSLATION_STATUS_APPROVED,
			}}})
	}
	return records
}

const (
	benchmarkFileStrings   = 200_000
	benchmarkLoadedStrings = 1_000
)

// Someone has loaded 1,000 strings of a file with 200,000, in scopes of some size. "open" is the
// gateway's work to check, name and encode those scopes, and "delta" its work to find what a busy
// moment, 500 changes all over the file, means to each of them. "whole" is the file as one scope.
// What the database does is in BenchmarkDatabaseHarmoniaFileStrings.
func BenchmarkFileStringsScope(b *testing.B) {
	ids := make([]string, benchmarkFileStrings)
	for i := range ids {
		ids[i] = benchmarkKeyID(i)
	}
	source := ScopeSource{Store: fakeStore{}, Kinds: fileKinds(), Family: harmoniafeed.FamilyEditor}
	changes := make([]harmoniafeed.Change, 500)
	for i := range changes {
		changes[i] = harmoniafeed.Change{Kind: harmoniafeed.KindTranslation, EntityID: "t", KeyID: ids[i*benchmarkFileStrings/len(changes)], Locale: "fr"}
	}
	run := func(name string, scopes []*harmoniav1.Scope, loaded []string) {
		records := benchmarkRecords(loaded)
		b.Run("open/"+name, func(b *testing.B) {
			b.ReportAllocs()
			bytes := 0
			for b.Loop() {
				bytes = 0
				perScope := len(records) / len(scopes)
				for i, scope := range scopes {
					part := records[i*perScope : (i+1)*perScope]
					if err := checkKeyIDs(scope); err != nil {
						b.Fatal(err)
					}
					_ = scopeKey(scope)
					for page := range slices.Chunk(part, DefaultSnapshotPageSize) {
						data, err := proto.Marshal(&harmoniav1.Snapshot{Records: page})
						if err != nil {
							b.Fatal(err)
						}
						bytes += len(data)
					}
				}
				for _, scope := range scopes {
					bytes += proto.Size(scope)
				}
			}
			b.ReportMetric(float64(bytes)/1024, "KB/op")
			b.ReportMetric(float64(len(scopes)), "scopes")
		})
		b.Run("delta/"+name, func(b *testing.B) {
			b.ReportAllocs()
			reads, rows := 0, 0
			for b.Loop() {
				reads, rows = 0, 0
				for _, scope := range scopes {
					out, _ := splitBatch(source, scope, changes)
					if len(out) > 0 {
						_ = changeReadKey{scopeKey(scope), testCursorA}
						reads++
						rows += len(out)
					}
				}
			}
			b.ReportMetric(float64(reads), "db-reads/op")
			b.ReportMetric(float64(rows), "rows/op")
		})
	}
	loaded := ids[:benchmarkLoadedStrings]
	for _, size := range []int{50, 100, 250, 500} {
		var scopes []*harmoniav1.Scope
		for part := range slices.Chunk(loaded, size) {
			scopes = append(scopes, partOfFile(kindFileStrings, part...))
		}
		run(fmt.Sprintf("strings=%d", size), scopes, loaded)
	}
	run("whole", []*harmoniav1.Scope{testScope}, ids)
}
