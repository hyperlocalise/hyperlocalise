package main

import (
	"fmt"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/testenv"
	"github.com/stretchr/testify/require"
)

// "make bench-database" runs this. A repeated import finds every entry in the memory already.
func BenchmarkDatabaseMemoryImport(b *testing.B) {
	testenv.QuietLogs(b)
	for _, rows := range []int{1_000, 10_000} {
		units := make([]string, rows)
		for i := range units {
			units[i] = tmxUnit(fmt.Sprintf("unit-%d", i), fmt.Sprintf("Open the settings of product %d", i), fmt.Sprintf("Mở cài đặt của sản phẩm %d", i))
		}
		body := tmxDocument(units...)
		for _, repeated := range []bool{false, true} {
			b.Run(fmt.Sprintf("rows=%d/repeated=%t", rows, repeated), func(b *testing.B) {
				f := newMemoryFixture(b)
				f.pool, _ = testenv.PoolWithConnections(b, 2)
				if repeated {
					require.NoError(b, f.run(b, f.importFile(b, "apply", "tmx", body, `{}`), "import"))
				}
				for b.Loop() {
					b.StopTimer()
					if !repeated {
						f.exec(b, `delete from memory_entries where memory_id = $1`, f.memoryID)
					}
					attemptID := f.importFile(b, "apply", "tmx", body, `{}`)
					b.StartTimer()

					require.NoError(b, f.run(b, attemptID, "import"))

					b.StopTimer()
					require.Equal(b, "completed", f.state(b, attemptID).Status)
					require.Equal(b, rows, f.entryCount(b))
					b.StartTimer()
				}
			})
		}
	}
}
