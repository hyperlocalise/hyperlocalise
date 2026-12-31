package activitylog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	SchemaVersion = 1
	MessageType   = "activity_log"
)

var implementedEventTypes = map[string]string{
	"member_invited":                         "invitation",
	"member_invite_resent":                   "invitation",
	"member_invite_revoked":                  "invitation",
	"member_joined":                          "membership",
	"member_role_changed":                    "membership",
	"member_removed":                         "membership",
	"member_left":                            "membership",
	"workspace_updated":                      "organization",
	"workspace_archived":                     "organization",
	"activity_log_exported":                  "organization",
	"personal_access_token_created":          "personal_access_token",
	"personal_access_token_revoked":          "personal_access_token",
	"organization_api_key_created":           "organization_api_key",
	"organization_api_key_revoked":           "organization_api_key",
	"integration_connected":                  "integration",
	"integration_disconnected":               "integration",
	"integration_credential_revealed":        "integration",
	"integration_credential_rotated":         "integration",
	"project_created":                        "project",
	"project_deleted":                        "project",
	"project_settings_changed":               "project",
	"glossary_created":                       "glossary",
	"glossary_deleted":                       "glossary",
	"glossary_imported":                      "glossary",
	"glossary_exported":                      "glossary",
	"glossary_project_attached":              "project",
	"glossary_project_detached":              "project",
	"translation_memory_created":             "translation_memory",
	"translation_memory_deleted":             "translation_memory",
	"translation_memory_imported":            "translation_memory",
	"translation_memory_exported":            "translation_memory",
	"translation_memory_entries_deleted":     "translation_memory",
	"translation_memory_project_attached":    "project",
	"translation_memory_project_detached":    "project",
	"translation_memory_promoted":            "translation_memory",
	"translation_memory_action_rejected":     "translation_memory",
	"dictionary_created":                     "dictionary",
	"dictionary_deleted":                     "dictionary",
	"dictionary_imported":                    "dictionary",
	"dictionary_project_attached":            "project",
	"dictionary_words_added":                 "dictionary",
	"dictionary_words_removed":               "dictionary",
	"dictionary_words_moved":                 "dictionary",
	"dictionary_word_match_case_changed":     "dictionary",
	"dictionary_updated":                     "dictionary",
	"dictionary_status_changed":              "dictionary",
	"linked_domain_created":                  "linked_domain",
	"linked_domain_verified":                 "linked_domain",
	"linked_domain_cancelled":                "linked_domain",
	"linked_domain_markets_changed":          "linked_domain",
	"job_created":                            "job",
	"job_cancelled":                          "job",
	"job_deleted":                            "job",
	"job_failed":                             "job",
	"job_updated":                            "job",
	"job_retried":                            "job",
	"job_completed":                          "job",
	"job_opened":                             "job",
	"job_reopened":                           "job",
	"job_claimed":                            "job",
	"job_released":                           "job",
	"job_accepted":                           "job",
	"job_declined":                           "job",
	"job_reference_file_opened":              "job",
	"project_strings_updated":                "project",
	"automation_created":                     "automation",
	"automation_deleted":                     "automation",
	"automation_run_started":                 "automation",
	"automation_enabled":                     "automation",
	"automation_disabled":                    "automation",
	"visual_workflow_created":                "visual_workflow",
	"visual_workflow_deleted":                "visual_workflow",
	"visual_workflow_published":              "visual_workflow",
	"visual_workflow_enabled":                "visual_workflow",
	"visual_workflow_disabled":               "visual_workflow",
	"visual_workflow_run_started":            "visual_workflow",
	"visual_workflow_approval_requested":     "visual_workflow",
	"visual_workflow_approval_decided":       "visual_workflow",
	"query_created":                          "query",
	"query_deleted":                          "query",
	"query_imported":                         "project",
	"file_uploaded":                          "file",
	"file_translations_imported":             "file",
	"string_segment_translation_updated":     "string_segment",
	"string_segment_approved":                "string_segment",
	"string_segment_status_changed":          "string_segment",
	"string_segment_hidden":                  "string_segment",
	"string_segment_unhidden":                "string_segment",
	"string_segment_source_approved":         "string_segment",
	"string_segment_source_review_requested": "string_segment",
	"string_segment_locked":                  "string_segment",
	"string_segment_unlocked":                "string_segment",
	"string_segment_commented":               "string_segment",
	"string_segment_comments_deleted":        "string_segment",
	"string_segment_qa_finding_ignored":      "string_segment",
	"string_segment_qa_finding_reopened":     "string_segment",
	"string_segment_qa_error_marked":         "string_segment",
	"string_segment_qa_error_removed":        "string_segment",
	"string_segment_qa_finding_reclassified": "string_segment",
	"webhook_endpoint_created":               "webhook_endpoint",
	"webhook_endpoint_updated":               "webhook_endpoint",
	"webhook_endpoint_deleted":               "webhook_endpoint",
	"webhook_endpoint_secret_rotated":        "webhook_endpoint",
	"notification_email_updated":             "notification_email",
	"cdn_destination_created":                "cdn_destination",
	"cdn_destination_updated":                "cdn_destination",
	"cdn_destination_deleted":                "cdn_destination",
	"ota_distribution_created":               "ota_distribution",
	"ota_distribution_updated":               "ota_distribution",
	"ota_distribution_released":              "ota_distribution",
	"ota_distribution_rotated":               "ota_distribution",
	"ota_distribution_moved":                 "ota_distribution",
	"ota_distribution_revoked":               "ota_distribution",
	"hyperlab_experiment_created":            "hyperlab_experiment",
	"hyperlab_experiment_updated":            "hyperlab_experiment",
	"hyperlab_experiment_status_changed":     "hyperlab_experiment",
	"hyperlab_experiment_deleted":            "hyperlab_experiment",
	"tms_agent_automation_updated":           "organization",
	"tms_agent_automation_removed":           "organization",
	"team_created":                           "team",
	"team_updated":                           "team",
	"team_deleted":                           "team",
	"team_member_added":                      "team",
	"team_member_removed":                    "team",
	"project_access_granted":                 "project",
	"project_access_updated":                 "project",
	"project_access_revoked":                 "project",
	"dictionary_project_detached":            "project",
	"guideline_document_uploaded":            "guideline_document",
	"guideline_document_updated":             "guideline_document",
	"guideline_document_deleted":             "guideline_document",
	"guideline_document_linked":              "guideline_document",
	"guideline_document_unlinked":            "guideline_document",
	"guideline_document_source_changed":      "guideline_document",
	"guideline_document_source_failed":       "guideline_document",
	"guideline_document_project_attached":    "project",
	"guideline_document_project_detached":    "project",
	"project_branch_created":                 "project",
	"project_branch_updated":                 "project",
	"project_branch_deleted":                 "project",
	"project_branch_merged":                  "project",
	"project_branch_synced":                  "project",
	"translations_reverted":                  "project",
	"project_template_created":               "project_template",
	"project_template_updated":               "project_template",
	"project_template_deleted":               "project_template",
	"linked_domain_project_changed":          "linked_domain",
}

var forbiddenPayloadKeys = map[string]struct{}{
	"authorization": {}, "body": {}, "ciphertext": {}, "email": {},
	"emailAddress": {}, "fileBody": {}, "fileContents": {}, "hash": {},
	"keyHash": {}, "key_hash": {}, "prompt": {}, "rawSecret": {},
	"rawToken": {}, "requestBody": {}, "request_body": {}, "secret": {},
	"sourceText": {}, "targetText": {}, "beforeText": {}, "afterText": {}, "groupSourceText": {},
	"token": {}, "transcript": {},
	"x-api-key": {},
}

type Event struct {
	ActorCredentialID *string         `json:"actorCredentialId"`
	ActorKind         string          `json:"actorKind"`
	ActorUserID       *string         `json:"actorUserId"`
	CreatedAt         string          `json:"createdAt"`
	EventType         string          `json:"eventType"`
	ID                string          `json:"id"`
	OrganizationID    string          `json:"organizationId"`
	Payload           json.RawMessage `json:"payload"`
	TargetID          string          `json:"targetId"`
	TargetKind        string          `json:"targetKind"`
}

type Message struct {
	Event         Event  `json:"event"`
	MessageType   string `json:"messageType"`
	SchemaVersion int    `json:"schemaVersion"`
}

func (e Event) CreatedTime() (time.Time, error) {
	return time.Parse(time.RFC3339Nano, e.CreatedAt)
}

func ValidateMessage(message Message) error {
	if message.SchemaVersion != SchemaVersion || message.MessageType != MessageType {
		return errors.New("invalid_activity_log_message_version")
	}

	event := message.Event
	if uuid.Validate(event.ID) != nil || uuid.Validate(event.OrganizationID) != nil {
		return errors.New("invalid_activity_log_event_id")
	}
	if event.TargetID == "" || event.ActorKind == "" {
		return errors.New("invalid_activity_log_event_fields")
	}
	if event.ActorKind != "user" && event.ActorKind != "system" && event.ActorKind != "agent" && event.ActorKind != "api_key" {
		return errors.New("invalid_activity_log_actor_kind")
	}
	if event.ActorUserID != nil && uuid.Validate(*event.ActorUserID) != nil {
		return errors.New("invalid_activity_log_actor_user_id")
	}

	wantTargetKind, ok := implementedEventTypes[event.EventType]
	if !ok || wantTargetKind != event.TargetKind {
		return errors.New("invalid_activity_log_event_type")
	}
	if _, err := event.CreatedTime(); err != nil {
		return errors.New("invalid_activity_log_created_at")
	}

	var payload map[string]any
	if err := json.Unmarshal(event.Payload, &payload); err != nil || payload == nil {
		return errors.New("invalid_activity_log_payload")
	}
	if err := validatePayload(payload); err != nil {
		return err
	}
	return nil
}

func validatePayload(value any) error {
	switch value := value.(type) {
	case map[string]any:
		for key, nested := range value {
			if _, forbidden := forbiddenPayloadKeys[key]; forbidden {
				return errors.New("activity_log_payload_contains_forbidden_field")
			}
			if err := validatePayload(nested); err != nil {
				return err
			}
		}
	case []any:
		for _, nested := range value {
			if err := validatePayload(nested); err != nil {
				return err
			}
		}
	}
	return nil
}

func DecodeMessage(body []byte) (Message, error) {
	var message Message
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&message); err != nil {
		return Message{}, fmt.Errorf("invalid_activity_log_message: %w", err)
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return Message{}, errors.New("invalid_activity_log_message_trailing_data")
	}
	if err := ValidateMessage(message); err != nil {
		return Message{}, err
	}
	return message, nil
}

func IsImplementedEventType(eventType string) bool {
	_, ok := implementedEventTypes[strings.TrimSpace(eventType)]
	return ok
}

// IsTargetKind reports whether some implemented event type targets kind.
func IsTargetKind(kind string) bool {
	for _, targetKind := range implementedEventTypes {
		if targetKind == kind {
			return true
		}
	}
	return false
}
