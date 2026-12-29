package translator

import "context"

// ResponseInfo is what a provider said about its last answer, apart from the text and the tokens.
// Fields it did not report are empty.
type ResponseInfo struct {
	// Model is the model that answered. It can be a dated version of the one that was asked for,
	// or another one when a gateway falls back.
	Model string
	// StopReason is why the model stopped, such as "stop" or "length".
	StopReason string
}

type responseInfoKey struct{}

// WithResponseInfo returns a context whose calls write to info. An answer without usable text
// writes to it too.
func WithResponseInfo(ctx context.Context, info *ResponseInfo) context.Context {
	return context.WithValue(ctx, responseInfoKey{}, info)
}

func setResponseInfo(ctx context.Context, info ResponseInfo) {
	if collector, ok := ctx.Value(responseInfoKey{}).(*ResponseInfo); ok && collector != nil {
		*collector = info
	}
}
