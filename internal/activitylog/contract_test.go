package activitylog

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func validMessage() Message {
	return Message{
		Event: Event{
			ActorKind:      "system",
			CreatedAt:      "2026-09-25T00:00:00.000Z",
			EventType:      "project_created",
			ID:             "55555555-5555-4555-8555-555555555555",
			OrganizationID: "66666666-6666-4666-8666-666666666666",
			Payload:        json.RawMessage(`{"name":"Project","resourceId":"project-1"}`),
			TargetID:       "project-1",
			TargetKind:     "project",
		},
		MessageType:   MessageType,
		SchemaVersion: SchemaVersion,
	}
}

func TestDecodeMessage(t *testing.T) {
	body, err := json.Marshal(validMessage())
	require.NoError(t, err)

	decoded, err := DecodeMessage(body)
	require.NoError(t, err)
	require.Equal(t, validMessage(), decoded)
}

func TestValidateMessageRejectsUnsafePayload(t *testing.T) {
	message := validMessage()
	message.Event.Payload = json.RawMessage(`{"nested":[{"sourceText":"private"}]}`)

	err := ValidateMessage(message)
	require.EqualError(t, err, "activity_log_payload_contains_forbidden_field")
}

func TestValidateMessageRejectsMismatchedTarget(t *testing.T) {
	message := validMessage()
	message.Event.TargetKind = "glossary"

	err := ValidateMessage(message)
	require.EqualError(t, err, "invalid_activity_log_event_type")
}

func TestIsImplementedEventType(t *testing.T) {
	require.True(t, IsImplementedEventType("project_created"))
	require.True(t, IsImplementedEventType("member_left"))
	require.True(t, IsImplementedEventType("string_segment_translation_updated"))
	require.True(t, IsImplementedEventType("automation_created"))
	require.True(t, IsImplementedEventType("visual_workflow_published"))
	require.True(t, IsImplementedEventType("query_created"))
	require.True(t, IsImplementedEventType("organization_api_key_created"))
	require.True(t, IsImplementedEventType("organization_api_key_revoked"))
	require.True(t, IsImplementedEventType("dictionary_created"))
	require.True(t, IsImplementedEventType("linked_domain_verified"))
}

func TestValidateMessageAcceptsOrganizationAPIKeyCreated(t *testing.T) {
	message := validMessage()
	message.Event.EventType = "organization_api_key_created"
	message.Event.TargetKind = "organization_api_key"
	message.Event.Payload = json.RawMessage(`{"apiKeyId":"key-1","keyPrefix":"hl_AbCd","name":"CI deploy","permissions":["jobs:read"]}`)

	require.NoError(t, ValidateMessage(message))
}

func TestValidateMessageAcceptsDictionaryAndLinkedDomainEvents(t *testing.T) {
	cases := []struct {
		eventType  string
		targetKind string
		payload    string
	}{
		{"dictionary_created", "dictionary", `{"name":"Brand names","resourceId":"dict-1"}`},
		{"dictionary_imported", "dictionary", `{"itemCount":12,"locale":"en-US","resourceId":"dict-1"}`},
		{"dictionary_project_attached", "project", `{"projectId":"project-1","resourceId":"dict-1"}`},
		{"dictionary_words_added", "dictionary", `{"itemCount":1,"locale":"en-US","resourceId":"dict-1","words":["Iris"]}`},
		{"dictionary_words_removed", "dictionary", `{"itemCount":1,"locale":"en-US","resourceId":"dict-1","words":["Iris"]}`},
		{"dictionary_words_moved", "dictionary", `{"fromLocales":["en-US"],"itemCount":2,"locale":"en-GB","resourceId":"dict-1"}`},
		{"dictionary_word_match_case_changed", "dictionary", `{"locale":"en-US","matchCase":true,"resourceId":"dict-1","word":"iPhone"}`},
		{"dictionary_updated", "dictionary", `{"fields":["name"],"name":"Brand names","resourceId":"dict-1"}`},
		{"dictionary_status_changed", "dictionary", `{"from":"draft","resourceId":"dict-1","to":"active"}`},
		{"linked_domain_created", "linked_domain", `{"name":"example.com","resourceId":"domain-1","status":"pending_verification"}`},
		{"linked_domain_verified", "linked_domain", `{"name":"example.com","resourceId":"domain-1","status":"verified","verifiedMethod":"dns_txt"}`},
		{"linked_domain_cancelled", "linked_domain", `{"name":"example.com","resourceId":"domain-1","status":"cancelled"}`},
		{"linked_domain_markets_changed", "linked_domain", `{"name":"example.com","nextMarketIds":["germany-de"],"previousMarketIds":["france-fr"],"resourceId":"domain-1"}`},
	}
	for _, tc := range cases {
		t.Run(tc.eventType, func(t *testing.T) {
			message := validMessage()
			message.Event.EventType = tc.eventType
			message.Event.TargetKind = tc.targetKind
			message.Event.Payload = json.RawMessage(tc.payload)
			require.NoError(t, ValidateMessage(message))
		})
	}
}

func TestValidateMessageAcceptsQueryCreated(t *testing.T) {
	message := validMessage()
	message.Event.EventType = "query_created"
	message.Event.TargetKind = "query"
	message.Event.Payload = json.RawMessage(`{"identifier":"WEB-21","name":"WEB-21","projectId":"project-1","queryId":"query-1","source":"manual"}`)

	require.NoError(t, ValidateMessage(message))
}

func TestValidateMessageAcceptsTranslationUpdated(t *testing.T) {
	message := validMessage()
	message.Event.EventType = "string_segment_translation_updated"
	message.Event.TargetKind = "string_segment"
	message.Event.Payload = json.RawMessage(`{"fileName":"en.json","name":"en.json","projectId":"project-1","segmentId":"seg-1","sourcePath":"locales/en.json"}`)

	require.NoError(t, ValidateMessage(message))
}

func TestValidateMessageAcceptsJobDeleted(t *testing.T) {
	message := validMessage()
	message.Event.EventType = "job_deleted"
	message.Event.TargetKind = "job"
	message.Event.Payload = json.RawMessage(`{"jobId":"job-1","kind":"translation","projectId":"project-1"}`)

	require.NoError(t, ValidateMessage(message))
	message.Event.TargetKind = "project"
	require.Error(t, ValidateMessage(message))
}

func TestPublicAPIEventTypes(t *testing.T) {
	for eventType, targetKind := range map[string]string{
		"job_updated":             "job",
		"project_strings_updated": "project",
	} {
		message := validMessage()
		message.Event.EventType = eventType
		message.Event.TargetKind = targetKind
		message.Event.ActorKind = "api_key"
		require.NoError(t, ValidateMessage(message), eventType)
		message.Event.TargetKind = "organization"
		require.Error(t, ValidateMessage(message), eventType)
	}
}

func TestValidateMessageAcceptsVisualWorkflowApprovalEvents(t *testing.T) {
	cases := []struct {
		eventType string
		payload   string
	}{
		{"visual_workflow_approval_requested", `{"approvalRequestId":"approval-1","nodeId":"node-1","reviewerId":"user-1","reviewerType":"user","runId":"run-1","status":"pending","visualWorkflowId":"workflow-1"}`},
		{"visual_workflow_approval_decided", `{"approvalRequestId":"approval-1","decision":"approved","nodeId":"node-1","runId":"run-1","visualWorkflowId":"workflow-1"}`},
	}
	for _, tc := range cases {
		t.Run(tc.eventType, func(t *testing.T) {
			message := validMessage()
			message.Event.EventType = tc.eventType
			message.Event.TargetKind = "visual_workflow"
			message.Event.TargetID = "workflow-1"
			message.Event.Payload = json.RawMessage(tc.payload)
			require.NoError(t, ValidateMessage(message))
		})
	}
}

func TestValidateMessageAcceptsJobLifecycleEvents(t *testing.T) {
	cases := []struct {
		eventType string
		payload   string
	}{
		{"job_retried", `{"jobId":"job-1","kind":"translation","projectId":"project-1","status":"queued"}`},
		{"job_completed", `{"jobId":"job-1","kind":"review","projectId":"project-1","status":"succeeded"}`},
		{"job_completed", `{"jobId":"job-1","kind":"proofread","projectId":"project-1","status":"succeeded","taskStep":"edit"}`},
		{"job_opened", `{"afterJobId":"job-0","jobId":"job-1","kind":"proofread","projectId":"project-1","status":"waiting_for_review","taskStep":"proofread"}`},
		{"job_reopened", `{"jobId":"job-1","kind":"translation","projectId":"project-1","status":"waiting_for_review","taskStep":"translate","externalStringId":"key-1","targetLocale":"fr-FR"}`},
		{"job_claimed", `{"jobId":"job-1","kind":"proofread","projectId":"project-1","taskStep":"proofread"}`},
		{"job_released", `{"jobId":"job-1","kind":"proofread","projectId":"project-1","taskStep":"edit"}`},
		{"job_accepted", `{"jobId":"job-1","kind":"proofread","projectId":"project-1","taskStep":"edit"}`},
		{"job_declined", `{"jobId":"job-1","kind":"proofread","projectId":"project-1","taskStep":"edit"}`},
		{"job_reference_file_opened", `{"fileId":"file-1","fileName":"brief.pdf","jobId":"job-1","kind":"proofread","projectId":"project-1"}`},
	}
	for _, tc := range cases {
		t.Run(tc.eventType, func(t *testing.T) {
			message := validMessage()
			message.Event.EventType = tc.eventType
			message.Event.TargetKind = "job"
			message.Event.TargetID = "job-1"
			message.Event.Payload = json.RawMessage(tc.payload)
			require.NoError(t, ValidateMessage(message))
		})
	}
}

func TestValidateMessageAcceptsConfigurationEvents(t *testing.T) {
	cases := []struct {
		eventType  string
		targetKind string
	}{
		{"webhook_endpoint_created", "webhook_endpoint"},
		{"webhook_endpoint_secret_rotated", "webhook_endpoint"},
		{"cdn_destination_updated", "cdn_destination"},
		{"ota_distribution_revoked", "ota_distribution"},
		{"tms_agent_automation_updated", "organization"},
		{"team_member_added", "team"},
		{"dictionary_project_detached", "project"},
		{"guideline_document_uploaded", "guideline_document"},
		{"guideline_document_linked", "guideline_document"},
		{"guideline_document_source_failed", "guideline_document"},
		{"guideline_document_project_attached", "project"},
		{"project_branch_merged", "project"},
		{"project_template_deleted", "project_template"},
		{"linked_domain_project_changed", "linked_domain"},
	}
	for _, tc := range cases {
		t.Run(tc.eventType, func(t *testing.T) {
			message := validMessage()
			message.Event.EventType = tc.eventType
			message.Event.TargetKind = tc.targetKind
			message.Event.Payload = json.RawMessage(`{"resourceId":"resource-1"}`)
			require.NoError(t, ValidateMessage(message))
			message.Event.TargetKind = "glossary"
			require.Error(t, ValidateMessage(message))
		})
	}
}
