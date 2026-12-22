package main

import (
	"context"
	"errors"

	ddtracer "github.com/DataDog/dd-trace-go/v2/ddtrace/tracer"
)

// startSpan traces one operation on a connection as its own trace. Orchestrion starts the tracer
// and adds the queries and HTTP calls inside it.
func startSpan(ctx context.Context, operation string) (context.Context, func(error)) {
	span := ddtracer.StartSpan(operation, ddtracer.ResourceName(operation), ddtracer.SpanType("web"))
	return ddtracer.ContextWithSpan(ctx, span), func(err error) {
		if errors.Is(err, context.Canceled) {
			err = nil // the client left
		}
		span.Finish(ddtracer.WithError(err))
	}
}
