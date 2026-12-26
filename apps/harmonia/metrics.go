package main

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/DataDog/datadog-go/v5/statsd"
	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/cloudwatch"
	"github.com/aws/aws-sdk-go-v2/service/cloudwatch/types"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniafeed"
	"github.com/hyperlocalise/hyperlocalise/internal/harmoniagateway"
)

const (
	loadInterval              = 10 * time.Second
	connectionMetricInterval  = time.Minute
	connectionMetricTimeout   = 10 * time.Second
	connectionMetricDimension = "ServiceName"
)

// metrics sends the service's measurements to the Datadog agent beside it. The client adds the
// service, env and version tags from DD_SERVICE, DD_ENV and DD_VERSION.
type metrics struct{ client statsd.ClientInterface }

func newMetrics(url string) (metrics, error) {
	if url == "" {
		slog.Info("harmonia metrics disabled", "reason", "DD_DOGSTATSD_URL not configured")
		return metrics{&statsd.NoOpClient{}}, nil
	}
	// The client parses a udp:// URL only when it reads the variable itself.
	client, err := statsd.New(strings.TrimPrefix(url, "udp://"))
	return metrics{client}, err
}

func (m metrics) Count(name string, value int64, tags ...string) {
	_ = m.client.Count(name, value, tags, 1)
}

func (m metrics) Histogram(name string, value float64, tags ...string) {
	_ = m.client.Histogram(name, value, tags, 1)
}

// close sends what is buffered. It gives up after timeout, so an agent that has already stopped
// cannot hold up the task.
func (m metrics) close(timeout time.Duration) {
	closed := make(chan struct{})
	go func() {
		defer close(closed)
		_ = m.client.Close()
	}()
	select {
	case <-closed:
	case <-time.After(timeout):
	}
}

// reportLoad sends the gauges. It does not depend on the feed loop, so the age of the last poll
// keeps growing when that loop is stuck.
func (m metrics) reportLoad(ctx context.Context, gateway *harmoniagateway.Gateway, feed *harmoniafeed.Feed) {
	ticker := time.NewTicker(loadInterval)
	defer ticker.Stop()
	for {
		stats := gateway.Stats()
		_ = m.client.Gauge("harmonia.connections", float64(stats.Connections), nil, 1)
		_ = m.client.Gauge("harmonia.subscriptions", float64(stats.Subscriptions), nil, 1)
		_ = m.client.Gauge("harmonia.feed.poll_age", feed.PollAge().Seconds(), nil, 1)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

type metricPutter interface {
	PutMetricData(ctx context.Context, input *cloudwatch.PutMetricDataInput, options ...func(*cloudwatch.Options)) (*cloudwatch.PutMetricDataOutput, error)
}

// connectionPublisher sends this task's connection count to CloudWatch, where ECS scales the
// service on the average across tasks. The one dimension must match the scaling policy's.
type connectionPublisher struct {
	client          metricPutter
	namespace, name string
}

func newConnectionPublisher(ctx context.Context, namespace, name string) (*connectionPublisher, error) {
	config, err := awsconfig.LoadDefaultConfig(ctx)
	if err != nil {
		return nil, fmt.Errorf("load AWS configuration: %w", err)
	}
	return &connectionPublisher{client: cloudwatch.NewFromConfig(config), namespace: namespace, name: name}, nil
}

func (p *connectionPublisher) run(ctx context.Context, connections func() int) {
	ticker := time.NewTicker(connectionMetricInterval)
	defer ticker.Stop()
	for {
		if err := p.publish(ctx, connections()); err != nil && ctx.Err() == nil {
			slog.WarnContext(ctx, "harmonia_connection_metric_failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (p *connectionPublisher) publish(ctx context.Context, connections int) error {
	ctx, cancel := context.WithTimeout(ctx, connectionMetricTimeout)
	defer cancel()
	_, err := p.client.PutMetricData(ctx, &cloudwatch.PutMetricDataInput{
		Namespace: aws.String(p.namespace),
		MetricData: []types.MetricDatum{{
			MetricName: aws.String(p.name),
			Dimensions: []types.Dimension{{Name: aws.String(connectionMetricDimension), Value: aws.String(serviceName)}},
			Timestamp:  aws.Time(time.Now()),
			Unit:       types.StandardUnitCount,
			Value:      aws.Float64(float64(connections)),
		}},
	})
	return err
}
