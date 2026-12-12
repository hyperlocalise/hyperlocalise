package harmonia

import (
	"errors"
	"fmt"
	"strings"
)

// cursorPrefix versions the cursor layout. Clients treat cursors as opaque strings, so the layout
// can change without a protocol bump as long as the server still reads old cursors or answers
// them with a reset.
const cursorPrefix = "c1"

// cursorSeparator cannot occur in an epoch or in a Postgres snapshot ("xmin:xmax:xip,...").
const cursorSeparator = "."

// ErrInvalidCursor reports a cursor the server cannot read. Answer it with RESET_REASON_INVALID_CURSOR.
var ErrInvalidCursor = errors.New("harmonia: invalid cursor")

// Cursor is a position in the change log: the Postgres snapshot (pg_current_snapshot()) the client
// has seen, and the database epoch it was taken in. Transaction ids restart after a restore or a
// replication cutover, so a cursor from another epoch must be answered with
// RESET_REASON_EPOCH_CHANGED.
type Cursor struct {
	Epoch    string
	Snapshot string
}

// Encode returns the opaque string sent to clients.
func (c Cursor) Encode() (string, error) {
	if err := validateEpoch(c.Epoch); err != nil {
		return "", err
	}
	if err := validateSnapshot(c.Snapshot); err != nil {
		return "", err
	}
	return cursorPrefix + cursorSeparator + c.Epoch + cursorSeparator + c.Snapshot, nil
}

// DecodeCursor reads a cursor sent by a client.
func DecodeCursor(value string) (Cursor, error) {
	parts := strings.Split(value, cursorSeparator)
	if len(parts) != 3 || parts[0] != cursorPrefix {
		return Cursor{}, ErrInvalidCursor
	}
	cursor := Cursor{Epoch: parts[1], Snapshot: parts[2]}
	if validateEpoch(cursor.Epoch) != nil || validateSnapshot(cursor.Snapshot) != nil {
		return Cursor{}, ErrInvalidCursor
	}
	return cursor, nil
}

func validateEpoch(epoch string) error {
	if epoch == "" {
		return fmt.Errorf("harmonia: empty cursor epoch")
	}
	for _, r := range epoch {
		if !isAlphanumeric(r) && r != '-' && r != '_' {
			return fmt.Errorf("harmonia: cursor epoch %q has a character outside [A-Za-z0-9_-]", epoch)
		}
	}
	return nil
}

// validateSnapshot checks the text form of pg_snapshot: "xmin:xmax:xip,xip,...", where the
// in-progress list may be empty.
func validateSnapshot(snapshot string) error {
	parts := strings.Split(snapshot, ":")
	if len(parts) != 3 || !isDigits(parts[0]) || !isDigits(parts[1]) {
		return fmt.Errorf("harmonia: cursor snapshot %q is not a Postgres snapshot", snapshot)
	}
	if parts[2] == "" {
		return nil
	}
	for _, xid := range strings.Split(parts[2], ",") {
		if !isDigits(xid) {
			return fmt.Errorf("harmonia: cursor snapshot %q is not a Postgres snapshot", snapshot)
		}
	}
	return nil
}

func isDigits(value string) bool {
	if value == "" {
		return false
	}
	for _, r := range value {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func isAlphanumeric(r rune) bool {
	return (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')
}
