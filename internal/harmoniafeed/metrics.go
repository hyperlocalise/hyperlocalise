package harmoniafeed

// Metrics receives the sync service's measurements. Durations are in seconds. Tags are bounded
// values such as a reason, never a person, project or organization.
type Metrics interface {
	Count(name string, value int64, tags ...string)
	Histogram(name string, value float64, tags ...string)
}

// NopMetrics drops every measurement.
type NopMetrics struct{}

func (NopMetrics) Count(string, int64, ...string)       {}
func (NopMetrics) Histogram(string, float64, ...string) {}
