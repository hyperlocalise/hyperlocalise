package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
)

// qaValidateSchemaVersion is the version of the request the web app sends. Bump it, and keep
// reading the old one until the web app no longer sends it, when the request changes shape. A new
// field or check needs no new version: this Lambda ignores and logs the ones it does not know.
const qaValidateSchemaVersion = 1

// maxSegments bounds one invocation. A page of a scan holds about 2,000.
const maxSegments = 20_000

// qaValidateRequest asks for the findings of these segments. It is the payload of a synchronous
// (RequestResponse) invocation. The response is a qavalidate.Report, with one result per segment
// in the order they were sent.
type qaValidateRequest struct {
	SchemaVersion int                  `json:"schemaVersion"`
	Policy        qavalidate.Policy    `json:"policy"`
	Segments      []qavalidate.Segment `json:"segments"`
	// What the check is for. These are only logged.
	OrganizationID string `json:"organizationId,omitempty"`
	ProjectID      string `json:"projectId,omitempty"`
	RunID          string `json:"runId,omitempty"`
	Page           *int   `json:"page,omitempty"`
}

// decodeRequest reads a request. unknownField describes a field this version does not have, which
// a newer web app may send while the two are being deployed.
func decodeRequest(payload []byte) (request qaValidateRequest, unknownField string, err error) {
	strict := json.NewDecoder(bytes.NewReader(payload))
	strict.DisallowUnknownFields()
	strictErr := strict.Decode(&request)
	if strictErr == nil {
		return request, "", nil
	}
	request = qaValidateRequest{}
	if err := json.Unmarshal(payload, &request); err != nil {
		// The error can quote the request, which holds the customer's text.
		return qaValidateRequest{}, "", errors.New("the request is not valid JSON of the expected shape")
	}
	return request, strictErr.Error(), nil
}

func (request qaValidateRequest) validate() error {
	if request.SchemaVersion != qaValidateSchemaVersion {
		return fmt.Errorf("unsupported schemaVersion %d", request.SchemaVersion)
	}
	if len(request.Segments) > maxSegments {
		return fmt.Errorf("at most %d segments", maxSegments)
	}
	if err := request.Policy.Validate(); err != nil {
		return err
	}
	return qavalidate.CheckSegments(request.Segments)
}
