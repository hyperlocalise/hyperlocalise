package main

import "github.com/hyperlocalise/hyperlocalise/internal/webhookendpoint"

// validateWebhookEndpointURL accepts HTTPS on a public host only. DNS is checked again on send.
func validateWebhookEndpointURL(value string) (string, error) {
	return webhookendpoint.ValidateURL(value)
}
