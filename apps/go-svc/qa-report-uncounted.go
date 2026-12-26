package main

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/google/uuid"
)

// qaUncountedCacheLimit is how many findings the cache holds for all runs together, at roughly
// 100 bytes each.
const qaUncountedCacheLimit = 300_000

// qaUncountedCache keeps which findings of recently opened runs cost nothing because another
// finding of the run already counts. That depends on all findings of a run, so without the cache
// each page of a long list reads the whole run again.
//
// An entry is only used for the same scoring rules, and while the run still has the updated_at
// that it had before its findings were read. Every change to the findings of a finished run must
// therefore set the run's updated_at, in the same transaction.
type qaUncountedCache struct {
	mu      sync.Mutex
	entries map[uuid.UUID]*qaUncountedEntry
	size    int
	clock   int
}

type qaUncountedEntry struct {
	version  string
	statuses map[string]string
	usedAt   int
}

func (cache *qaUncountedCache) get(runID uuid.UUID, version string) (map[string]string, bool) {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	entry := cache.entries[runID]
	if entry == nil || entry.version != version {
		return nil, false
	}
	cache.clock++
	entry.usedAt = cache.clock
	return entry.statuses, true
}

// put stores the statuses, which nobody may change afterwards, and drops the runs that were not
// used for the longest time when the cache is full. A run that is too large by itself is not kept.
func (cache *qaUncountedCache) put(runID uuid.UUID, version string, statuses map[string]string) {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if cache.entries == nil {
		cache.entries = map[uuid.UUID]*qaUncountedEntry{}
	}
	cache.remove(runID)
	if qaUncountedSize(statuses) > qaUncountedCacheLimit {
		return
	}
	cache.clock++
	cache.entries[runID] = &qaUncountedEntry{version: version, statuses: statuses, usedAt: cache.clock}
	cache.size += qaUncountedSize(statuses)
	for cache.size > qaUncountedCacheLimit {
		var oldest uuid.UUID
		usedAt := cache.clock + 1
		for id, entry := range cache.entries {
			if entry.usedAt < usedAt {
				oldest, usedAt = id, entry.usedAt
			}
		}
		cache.remove(oldest)
	}
}

func (cache *qaUncountedCache) remove(runID uuid.UUID) {
	if entry := cache.entries[runID]; entry != nil {
		cache.size -= qaUncountedSize(entry.statuses)
		delete(cache.entries, runID)
	}
}

// qaUncountedSize counts a run as one more than its findings, so that runs without any also
// fill the cache.
func qaUncountedSize(statuses map[string]string) int {
	return len(statuses) + 1
}

// uncountedQaFindings returns the repeats and duplicates of a scored run, by finding ID.
// updatedAt is the run's, read before this call.
func (api *qaReportAPI) uncountedQaFindings(ctx context.Context, runID uuid.UUID, updatedAt time.Time, rules qaScoringRules) (map[string]string, error) {
	version := qaUncountedVersion(updatedAt, rules)
	if statuses, ok := api.uncounted.get(runID, version); ok {
		return statuses, nil
	}
	findings, err := loadQaScoringFindings(ctx, api.pool, runID)
	if err != nil {
		return nil, err
	}
	statuses := qaUncountedFindings(findings, qaChargeFindings(findings, rules))
	api.uncounted.put(runID, version, statuses)
	return statuses, nil
}

// qaUncountedVersion includes the rules because a run without its own penalties follows the
// project's policy, which can change without the run.
func qaUncountedVersion(updatedAt time.Time, rules qaScoringRules) string {
	// fmt prints maps in key order.
	return fmt.Sprintf("%d %v", updatedAt.UnixMicro(), rules)
}

func qaUncountedFindings(findings []qaScoringFinding, charges []qaFindingCharge) map[string]string {
	statuses := map[string]string{}
	for i, charge := range charges {
		if charge.Status == qaChargeRepeat || charge.Status == qaChargeDuplicate {
			statuses[findings[i].ID] = charge.Status
		}
	}
	return statuses
}
