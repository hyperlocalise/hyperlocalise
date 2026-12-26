package main

import (
	"context"

	ddotel "github.com/DataDog/dd-trace-go/v2/ddtrace/opentelemetry"
	ddtracer "github.com/DataDog/dd-trace-go/v2/ddtrace/tracer"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/propagation"
)

const (
	otelServiceName     = "go-svc"
	otelInstrumentation = "github.com/hyperlocalise/hyperlocalise/apps/go-svc"
)

// initTelemetry starts Datadog's tracer and installs its OpenTelemetry bridge.
// The bridge keeps the existing route-safe custom middleware on the OTel API,
// while Orchestrion-instrumented dependencies use the native Datadog API.
func initTelemetry(ctx context.Context) (shutdown func(context.Context) error, err error) {
	_ = ctx
	provider := ddotel.NewTracerProvider(ddtracer.WithService(servicelog.LoadResource(otelServiceName).Name))
	otel.SetTracerProvider(provider)
	otel.SetTextMapPropagator(propagation.NewCompositeTextMapPropagator(
		propagation.TraceContext{},
		propagation.Baggage{},
	))

	return func(context.Context) error {
		return provider.Shutdown()
	}, nil
}
