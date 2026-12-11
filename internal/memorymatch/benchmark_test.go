package memorymatch

import (
	"encoding/json"
	"math/rand/v2"
	"os"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"
)

// sentenceMemory builds sentence-length entries (about 6 to 18 words) from a fixed vocabulary.
func sentenceMemory(size int, seed uint64) []string {
	random := rand.New(rand.NewPCG(seed, seed+1))
	words := strings.Fields("the a your project file memory translation could not be saved loaded " +
		"review approve invite member team billing plan update changes settings account open " +
		"delete cancel language download upload please try again later is are was were this that " +
		"with for from into new old more less every each only after before when while")
	sources := make([]string, size)
	for i := range sources {
		parts := make([]string, 6+random.IntN(13))
		for j := range parts {
			parts[j] = words[random.IntN(len(words))]
		}
		parts[0] = strings.ToUpper(parts[0][:1]) + parts[0][1:]
		sources[i] = strings.Join(parts, " ") + " " + strconv.Itoa(random.IntN(1000)) + "."
	}
	return sources
}

// TestReportMemoryAtScale prints peak heap and time per string for a large memory. Run with
// MEMORYMATCH_SCALE=300000 go test -run TestReportMemoryAtScale -v ./internal/memorymatch
func TestReportMemoryAtScale(t *testing.T) {
	size, _ := strconv.Atoi(os.Getenv("MEMORYMATCH_SCALE"))
	if size == 0 {
		t.Skip("set MEMORYMATCH_SCALE to run")
	}
	sources := sentenceMemory(size, 7)
	queries := sentenceMemory(500, 99)
	for i := 0; i < len(queries); i += 2 {
		queries[i] = sources[i*97%len(sources)] + " x"
	}
	runtime.GC()
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	started := time.Now()
	index := NewIndexForQueries(sources, queries)
	built := time.Since(started)
	runtime.GC()
	runtime.ReadMemStats(&after)
	t.Logf("entries %d (distinct %d): build %s, retained heap %.1f MB (sources %.1f MB)",
		size, index.Size(), built, float64(after.HeapAlloc-before.HeapAlloc)/1e6, float64(textBytes(sources))/1e6)
	started = time.Now()
	for _, query := range queries {
		index.BestMatch(query)
	}
	serial := time.Since(started)
	started = time.Now()
	index.BestMatches(queries, 0)
	parallel := time.Since(started)
	t.Logf("per string: %.2f ms serial, %.2f ms on %d cores", float64(serial.Microseconds())/1000/float64(len(queries)),
		float64(parallel.Microseconds())/1000/float64(len(queries)), runtime.GOMAXPROCS(0))
}

func textBytes(texts []string) int {
	total := 0
	for _, text := range texts {
		total += len(text)
	}
	return total
}

func BenchmarkIndexBestMatch50k(b *testing.B) {
	sources := sentenceMemory(50_000, 7)
	queries := sentenceMemory(200, 99)
	index := NewIndex(sources)
	b.ResetTimer()
	for i := range b.N {
		index.BestMatch(queries[i%len(queries)])
	}
}

// TestWriteScaleData writes the scale test's memory and queries for the JS comparison.
func TestWriteScaleData(t *testing.T) {
	path := os.Getenv("MEMORYMATCH_SCALE_OUT")
	if path == "" {
		t.Skip("set MEMORYMATCH_SCALE_OUT to run")
	}
	sources := sentenceMemory(300_000, 7)
	queries := sentenceMemory(500, 99)
	for i := 0; i < len(queries); i += 2 {
		queries[i] = sources[i*97%len(sources)] + " x"
	}
	data, _ := json.Marshal(map[string][]string{"sources": sources, "queries": queries})
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}
}
