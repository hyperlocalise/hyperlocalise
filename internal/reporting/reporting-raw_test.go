package reporting

import (
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestReportingWeekOfStartsOnTheAskedDay(t *testing.T) {
	// Thursday 4 June 2026.
	require.Equal(t, "2026-06-01", reportingWeekOf("2026-06-04", ""))
	require.Equal(t, "2026-06-01", reportingWeekOf("2026-06-04", "monday"))
	require.Equal(t, "2026-05-29", reportingWeekOf("2026-06-04", "friday"))
	require.Equal(t, "2026-06-04", reportingWeekOf("2026-06-04", "thursday"))
	require.Equal(t, "2026-05-31", reportingWeekOf("2026-06-04", "sunday"))
	require.Panics(t, func() { reportingWeekSQL("s.day", "funday") })
}

func TestReportingPeriodLeavesMondayUnsaid(t *testing.T) {
	period := resolveReportingPeriod("2026-06-01", "2026-06-30", "2026-07-01", "")
	require.Equal(t, "", period.withWeekStart("monday").WeekStart)
	require.Equal(t, "friday", period.withWeekStart("friday").WeekStart)
}

func TestDeliveryStatus(t *testing.T) {
	due := time.Date(2026, 6, 5, 0, 0, 0, 0, time.UTC)
	before, after := due.Add(-time.Hour), due.Add(time.Hour)
	status := func(value *string) string {
		if value == nil {
			return "none"
		}
		return *value
	}
	require.Equal(t, "none", status(DeliveryStatus("succeeded", nil, &before, nil, after)))
	require.Equal(t, "on_time", status(DeliveryStatus("succeeded", &due, &before, nil, after)))
	require.Equal(t, "on_time", status(DeliveryStatus("succeeded", &due, &due, nil, after)), "finished at the due time is on time")
	require.Equal(t, "late", status(DeliveryStatus("succeeded", &due, &after, nil, after)))
	require.Equal(t, "late", status(DeliveryStatus("succeeded", &due, nil, &after, after)), "updatedAt stands in for completedAt")
	require.Equal(t, "pending", status(DeliveryStatus("waiting_for_review", &due, nil, nil, before)))
	require.Equal(t, "overdue", status(DeliveryStatus("running", &due, nil, nil, after)))
	require.Equal(t, "none", status(DeliveryStatus("failed", &due, nil, nil, after)))
	require.Equal(t, "none", status(DeliveryStatus("cancelled", &due, nil, nil, after)))
}

func rawQueryOf(t *testing.T, query string) (reportingRawQuery, map[string]float64, error) {
	t.Helper()
	q := readReportingQuery(httptest.NewRequest("GET", "/?"+query, nil))
	raw := q.rawQuery(reportingVolumeBreakdowns, reportingVolumeDefaultGroupBy)
	weights := q.stepWeights()
	return raw, weights, q.err()
}

func TestReportingRawQuery(t *testing.T) {
	raw, weights, err := rawQueryOf(t, "")
	require.NoError(t, err)
	require.Equal(t, reportingVolumeDefaultGroupBy, raw.groupBy)
	require.Equal(t, "day", raw.interval)
	require.Equal(t, "monday", raw.weekStart)
	require.Empty(t, weights)

	raw, weights, err = rawQueryOf(t, "groupBy=targetLocale,%20person&interval=week&weekStart=friday&stepWeights=post_edit:1,translate:0.5")
	require.NoError(t, err)
	require.Equal(t, []string{"targetLocale", "person"}, raw.groupBy)
	require.Equal(t, "friday", raw.weekStart)
	require.Equal(t, map[string]float64{"post_edit": 1, "translate": 0.5}, weights)

	raw, _, err = rawQueryOf(t, "groupBy=")
	require.NoError(t, err)
	require.Empty(t, raw.groupBy, "an empty groupBy is rows by date alone")

	for _, bad := range []string{
		"groupBy=engine", "groupBy=person,person", "groupBy=client", "clientField=Client",
		"interval=year", "weekStart=funday", "stepWeights=post_edit", "stepWeights=post_edit:-1",
		"stepWeights=post_edit:1,post_edit:2", "stepWeights=review:1",
	} {
		_, _, err := rawQueryOf(t, bad)
		require.Error(t, err, bad)
	}
}
