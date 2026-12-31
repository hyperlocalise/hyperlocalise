/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import {
  ACTIVITY_ACTOR_KINDS,
  ACTIVITY_TARGET_KINDS,
  assertSafeActivityLogPayload,
  FILE_SEGMENT_ACTIVITY_EVENT_TYPES,
  isV1ActivityEventType,
  LATER_ACTIVITY_EVENT_TYPES,
  ORGANIZATION_API_KEY_ACTIVITY_EVENT_TYPES,
  DICTIONARY_ACTIVITY_EVENT_TYPES,
  LINKED_DOMAIN_ACTIVITY_EVENT_TYPES,
  QUERY_ACTIVITY_EVENT_TYPES,
  V1_ACTIVITY_EVENT_TYPES,
  VISUAL_WORKFLOW_ACTIVITY_EVENT_TYPES,
} from "./activity-log-contract";

describe("activity log contract", () => {
  it("defines the four supported actor kinds", () => {
    expect(ACTIVITY_ACTOR_KINDS).toEqual(["user", "system", "agent", "api_key"]);
  });

  it("defines organization and resource targets", () => {
    expect(ACTIVITY_TARGET_KINDS).toEqual([
      "organization",
      "invitation",
      "membership",
      "personal_access_token",
      "organization_api_key",
      "integration",
      "project",
      "glossary",
      "translation_memory",
      "job",
      "automation",
      "visual_workflow",
      "query",
      "file",
      "string_segment",
      "dictionary",
      "linked_domain",
      "webhook_endpoint",
      "notification_email",
      "cdn_destination",
      "ota_distribution",
      "hyperlab_experiment",
      "team",
      "guideline_document",
      "project_template",
    ]);
  });

  it("keeps the v1 catalog separate from later and organization API key events", () => {
    expect(V1_ACTIVITY_EVENT_TYPES).toContain("personal_access_token_created");
    expect(V1_ACTIVITY_EVENT_TYPES).toContain("glossary_project_attached");
    expect(V1_ACTIVITY_EVENT_TYPES).not.toContain("glossary_ownership_changed");
    expect(V1_ACTIVITY_EVENT_TYPES).not.toContain("project_archived");
    expect(V1_ACTIVITY_EVENT_TYPES).not.toContain("organization_api_key_created");
    expect(ORGANIZATION_API_KEY_ACTIVITY_EVENT_TYPES).toEqual([
      "organization_api_key_created",
      "organization_api_key_revoked",
    ]);
    expect(LATER_ACTIVITY_EVENT_TYPES).toEqual([
      "job_created",
      "job_cancelled",
      "job_deleted",
      "job_failed",
      "job_updated",
      "job_retried",
      "job_completed",
      "job_opened",
      "job_reopened",
      "job_claimed",
      "job_released",
      "job_accepted",
      "job_declined",
      "job_reference_file_opened",
      "activity_log_exported",
      "automation_created",
      "automation_deleted",
      "automation_run_started",
      "automation_enabled",
      "automation_disabled",
    ]);
    expect(VISUAL_WORKFLOW_ACTIVITY_EVENT_TYPES).toEqual([
      "visual_workflow_created",
      "visual_workflow_deleted",
      "visual_workflow_published",
      "visual_workflow_enabled",
      "visual_workflow_disabled",
      "visual_workflow_run_started",
      "visual_workflow_approval_requested",
      "visual_workflow_approval_decided",
    ]);
    expect(QUERY_ACTIVITY_EVENT_TYPES).toEqual([
      "query_created",
      "query_deleted",
      "query_imported",
    ]);
    expect(FILE_SEGMENT_ACTIVITY_EVENT_TYPES).toEqual([
      "file_uploaded",
      "file_translations_imported",
      "string_segment_translation_updated",
      "string_segment_approved",
      "string_segment_status_changed",
      "string_segment_hidden",
      "string_segment_unhidden",
      "string_segment_source_approved",
      "string_segment_source_review_requested",
      "string_segment_locked",
      "string_segment_unlocked",
      "string_segment_commented",
      "string_segment_comments_deleted",
      "string_segment_qa_finding_ignored",
      "string_segment_qa_finding_reopened",
      "string_segment_qa_error_marked",
      "string_segment_qa_error_removed",
      "string_segment_qa_finding_reclassified",
    ]);
    expect(DICTIONARY_ACTIVITY_EVENT_TYPES).toEqual([
      "dictionary_created",
      "dictionary_deleted",
      "dictionary_imported",
      "dictionary_project_attached",
      "dictionary_words_added",
      "dictionary_words_removed",
      "dictionary_words_moved",
      "dictionary_word_match_case_changed",
      "dictionary_updated",
      "dictionary_status_changed",
    ]);
    expect(LINKED_DOMAIN_ACTIVITY_EVENT_TYPES).toEqual([
      "linked_domain_created",
      "linked_domain_verified",
      "linked_domain_cancelled",
      "linked_domain_markets_changed",
    ]);
  });

  it("recognizes only v1 event types for current writers", () => {
    expect(isV1ActivityEventType("member_invited")).toBe(true);
    expect(isV1ActivityEventType("organization_api_key_created")).toBe(false);
    expect(isV1ActivityEventType("job_created")).toBe(false);
  });

  it("rejects forbidden fields at any payload depth", () => {
    expect(() =>
      assertSafeActivityLogPayload({
        safe: { nested: [{ keyHash: "secret" }] },
      }),
    ).toThrow("activity_log_payload_contains_forbidden_field");

    expect(() =>
      assertSafeActivityLogPayload({
        email: "owner@example.com",
      }),
    ).toThrow("activity_log_payload_contains_forbidden_field");
  });

  it("allows approved opaque and safe metadata", () => {
    expect(() =>
      assertSafeActivityLogPayload({
        batchId: "batch_123",
        changedFields: ["name"],
        keyPrefix: "hl_AbCd",
        name: "Native TM",
        resourceId: "resource_123",
      }),
    ).not.toThrow();
  });
});
