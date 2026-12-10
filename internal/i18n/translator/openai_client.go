package translator

import (
	"github.com/openai/openai-go/v4"
	"github.com/openai/openai-go/v4/option"
)

// newOpenAIClient builds a client for any OpenAI-compatible provider.
// openai-go v4 refuses credentials over plain HTTP; WithUnsafeAllowHTTP permits
// it only for loopback base URLs, which local providers such as Ollama and
// LM Studio use by default. Remote endpoints still require HTTPS.
//
// Release note (breaking, openai-go v3 → v4): a base URL that uses plain HTTP
// to a non-loopback host, such as Ollama on another machine at
// http://192.168.1.10:11434/v1, now fails with "authenticated requests require
// HTTPS". The SDK offers no opt-out; put the server behind HTTPS (for example a
// reverse proxy) or run it on the same machine.
func newOpenAIClient(opts ...option.RequestOption) openai.Client {
	return openai.NewClient(append([]option.RequestOption{option.WithUnsafeAllowHTTP()}, opts...)...)
}
