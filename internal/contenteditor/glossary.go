package contenteditor

import "time"

func FormatGlossaryTime(t time.Time) string {
	// Microsecond precision matches PostgreSQL timestamptz so page cursors
	// built from these strings do not skip same-millisecond rows.
	return t.UTC().Format("2006-01-02T15:04:05.000000Z")
}
