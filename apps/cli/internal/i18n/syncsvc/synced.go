package syncsvc

import (
	"crypto/sha256"
	"encoding/hex"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage"
)

const conflictReasonRemoteChanged = "remote_changed_since_sync"

// SyncedHash identifies the text of an entry when the local file and the TMS last had the same one.
// Local stores keep it instead of the text, so that the sidecar is not a second copy of it.
func SyncedHash(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

// normalText returns what to compare texts by: the text itself, unless the TMS writes some texts in
// its own way.
func normalText(adapter storage.StorageAdapter) func(string) string {
	if normalizer, ok := adapter.(storage.TextNormalizer); ok {
		return normalizer.NormalText
	}
	return func(text string) string { return text }
}

// keepLocalSpelling gives a remote entry the local text where both are the same in another spelling,
// so that it doesn't look like a text that people changed.
func keepLocalSpelling(normal func(string) string, local, remote []storage.Entry) {
	index := indexEntries(local)
	for i := range remote {
		entry, exists := index[remote[i].ID()]
		if exists && entry.Value != remote[i].Value && normal(entry.Value) == normal(remote[i].Value) {
			remote[i].Value = entry.Value
		}
	}
}

// withSyncedHash returns the entries with the hash that a local store has to keep for them.
func withSyncedHash(entries []storage.Entry, normal func(string) string) []storage.Entry {
	hashed := make([]storage.Entry, len(entries))
	for i, entry := range entries {
		entry.SyncedHash = SyncedHash(normal(entry.Value))
		hashed[i] = entry
	}
	return hashed
}

// changedSinceSync reports whether value differs from the text of the last sync. It is false for an
// entry that was never synced, because nobody knows then which side changed.
func changedSinceSync(syncedHash, value string) bool {
	return syncedHash != "" && SyncedHash(value) != syncedHash
}

// onlyRemoteChanged reports whether the TMS has a new text while the local one is as it was synced.
func onlyRemoteChanged(local, remote storage.Entry, normal func(string) string) bool {
	return local.SyncedHash != "" &&
		!changedSinceSync(local.SyncedHash, normal(local.Value)) &&
		changedSinceSync(local.SyncedHash, normal(remote.Value))
}

// pushedEntries returns the entries that the TMS now has as they are in the local file.
func pushedEntries(local storage.CatalogSnapshot, unchanged, applied []storage.EntryID) []storage.Entry {
	index := indexEntries(local.Entries)
	entries := make([]storage.Entry, 0, len(unchanged)+len(applied))
	for _, ids := range [][]storage.EntryID{unchanged, applied} {
		for _, id := range ids {
			if entry, ok := index[id]; ok {
				entries = append(entries, entry)
			}
		}
	}
	return entries
}
