package reporting

import (
	"fmt"
	"slices"
)

// Weeks in a report start on Monday unless the caller asks for another day with `weekStart`, so
// a customer whose reporting week ends on a Thursday can ask for weeks from Friday.

const reportingDefaultWeekStart = "monday"

// reportingWeekdays are the days a week may start on, in ISO order: Monday is 1, Sunday 7.
var reportingWeekdays = []string{"monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"}

// weekStart is the optional day weeks start on, Monday when not given.
func (q *reportingQuery) weekStart() string {
	return q.choice("weekStart", reportingDefaultWeekStart, reportingWeekdays...)
}

// reportingISOWeekday is a week start's ISO day number, Monday 1 to Sunday 7. It panics on a day
// that was not validated, since the number goes into SQL text.
func reportingISOWeekday(weekStart string) int {
	if weekStart == "" {
		weekStart = reportingDefaultWeekStart
	}
	index := slices.Index(reportingWeekdays, weekStart)
	if index < 0 {
		panic("reporting week start not validated: " + weekStart)
	}
	return index + 1
}

// reportingWeekSQL is the first day of the week a date expression falls in, as a date.
func reportingWeekSQL(day, weekStart string) string {
	return fmt.Sprintf("(%[1]s::date - ((extract(isodow from %[1]s::date)::integer - %[2]d + 7) %% 7))", day, reportingISOWeekday(weekStart))
}

// reportingWeekOf is the first day of the week a YYYY-MM-DD day falls in.
func reportingWeekOf(day, weekStart string) string {
	isoDay := (int(reportingDayTime(day).Weekday())+6)%7 + 1
	back := (isoDay - reportingISOWeekday(weekStart) + 7) % 7
	return reportingAddDays(day, -back)
}

// withWeekStart is the period with weeks starting on the given day; Monday is left unsaid, so
// answers that never asked for another day are unchanged.
func (p reportingPeriod) withWeekStart(weekStart string) reportingPeriod {
	if weekStart == reportingDefaultWeekStart {
		weekStart = ""
	}
	p.WeekStart = weekStart
	return p
}
