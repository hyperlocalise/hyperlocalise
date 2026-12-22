package meter

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

type fakeRow struct {
	mode string
	err  error
}

func (r fakeRow) QueryRow(context.Context, string, ...any) pgx.Row { return r }

func (r fakeRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	*dest[0].(*Mode) = Mode(r.mode)
	return nil
}

func TestModeFor(t *testing.T) {
	tests := map[string]struct {
		row                    fakeRow
		records, chargesOldWay bool
	}{
		"off":    {row: fakeRow{mode: "off"}, chargesOldWay: true},
		"shadow": {row: fakeRow{mode: "shadow"}, records: true, chargesOldWay: true},
		"live":   {row: fakeRow{mode: "live"}, records: true},
		"no row": {row: fakeRow{err: pgx.ErrNoRows}, chargesOldWay: true},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			mode, err := ModeFor(t.Context(), test.row, "")
			require.NoError(t, err)
			require.Equal(t, test.records, mode.Records())
			require.Equal(t, test.chargesOldWay, mode.ChargesOldWay())
		})
	}

	_, err := ModeFor(t.Context(), fakeRow{mode: "on"}, "")
	require.Error(t, err)
	_, err = ModeFor(t.Context(), fakeRow{err: errors.New("connection lost")}, "")
	require.Error(t, err)
}
