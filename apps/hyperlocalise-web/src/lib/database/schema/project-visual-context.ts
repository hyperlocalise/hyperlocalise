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
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { repositorySourceFiles, storedFiles } from "./files";
import { organizations, users } from "./organizations";
import { projectBranches } from "./project-branches";
import { projects } from "./projects";
import { projectTranslationKeys } from "./project-strings";

/**
 * Stores uploaded screenshots used as CAT visual context for native projects.
 * Bytes live in object storage; `stored_file_id` is set after the upload is finalized.
 */
export const projectVisualContextScreenshots = pgTable(
  "project_visual_context_screenshots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    storedFileId: text("stored_file_id").references(() => storedFiles.id, {
      onDelete: "cascade",
    }),
    /**
     * The version branch the screenshot belongs to. Null is the default branch (`main`).
     * A branch shows its own screenshots and main's; merging moves them to the target
     * branch and deleting the branch deletes them.
     */
    branchId: uuid("branch_id").references(() => projectBranches.id, { onDelete: "cascade" }),
    name: text("name"),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    objectLocation: text("object_location").notNull(),
    objectKey: text("object_key").notNull(),
    status: text("status").notNull().default("upload_pending"),
    /**
     * Where the screenshot came from: `upload` (web app), `figma` (Figma plugin sync),
     * `api` (public API) or `capture` (a client that captured the screen itself).
     */
    source: text("source").notNull().default("upload"),
    width: integer("width"),
    height: integer("height"),
    /**
     * Set when the Figma plugin synced this screenshot from a frame. A re-sync of the same
     * frame replaces the row, so linguists always see the current design.
     */
    figmaFileKey: text("figma_file_key"),
    figmaNodeId: text("figma_node_id"),
    figmaUrl: text("figma_url"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_visual_context_screenshots_object").on(
      table.objectLocation,
      table.objectKey,
    ),
    index("idx_project_visual_context_screenshots_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_project_visual_context_screenshots_stored_file").on(table.storedFileId),
    index("idx_project_visual_context_screenshots_branch").on(table.branchId),
    uniqueIndex("project_visual_context_screenshots_figma_frame")
      .on(table.projectId, table.figmaFileKey, table.figmaNodeId)
      .where(sql`${table.figmaFileKey} is not null`),
    check(
      "project_visual_context_screenshots_figma_check",
      sql`(${table.figmaFileKey} is null) = (${table.figmaNodeId} is null)`,
    ),
    check(
      "project_visual_context_screenshots_status_check",
      sql`${table.status} in ('upload_pending', 'ready')`,
    ),
    check(
      "project_visual_context_screenshots_ready_file_check",
      sql`(${table.status} = 'upload_pending' and ${table.storedFileId} is null) or (${table.status} = 'ready' and ${table.storedFileId} is not null)`,
    ),
    check(
      "project_visual_context_screenshots_source_check",
      sql`${table.source} in ('upload', 'figma', 'api', 'capture')`,
    ),
    check(
      "project_visual_context_screenshots_content_type_check",
      sql`${table.contentType} in ('image/png', 'image/jpeg', 'image/webp')`,
    ),
  ],
);

/**
 * Async OCR match runs that bind strings to a screenshot, modelled on Smartling's
 * context match processes. Scope is a source file, explicit keys, or (both null)
 * the whole project. Processed by `apps/visual-context-match-lambda`.
 */
export const projectVisualContextMatchProcesses = pgTable(
  "project_visual_context_match_processes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    screenshotId: uuid("screenshot_id")
      .notNull()
      .references(() => projectVisualContextScreenshots.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("queued"),
    repositorySourceFileId: uuid("repository_source_file_id").references(
      () => repositorySourceFiles.id,
      { onDelete: "cascade" },
    ),
    translationKeyIds: uuid("translation_key_ids").array(),
    overrideContextOlderThanDays: integer("override_context_older_than_days"),
    /**
     * Set when the screenshot's image was replaced: every string already bound to it is a
     * candidate, kept bindings (manual too) move to where their text now sits, and the
     * ones whose text is gone get `missing_from_image`.
     */
    relocateBindings: boolean("relocate_bindings").notNull().default(false),
    checkedStringsCount: integer("checked_strings_count"),
    boundStringsCount: integer("bound_strings_count"),
    /** For a relocation run: kept bindings whose text was not found on the new image. */
    missingStringsCount: integer("missing_strings_count"),
    errorCode: text("error_code"),
    attempts: integer("attempts").notNull().default(0),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_project_visual_context_match_processes_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    uniqueIndex("project_visual_context_match_processes_active_screenshot")
      .on(table.screenshotId)
      .where(sql`${table.status} in ('queued', 'in_progress')`),
    check(
      "project_visual_context_match_processes_status_check",
      sql`${table.status} in ('queued', 'in_progress', 'completed', 'failed')`,
    ),
    check(
      "project_visual_context_match_processes_scope_check",
      sql`${table.repositorySourceFileId} is null or ${table.translationKeyIds} is null`,
    ),
    check(
      "project_visual_context_match_processes_override_check",
      sql`${table.overrideContextOlderThanDays} is null or ${table.overrideContextOlderThanDays} >= 1`,
    ),
  ],
);

/**
 * Binds a visual-context screenshot to a native translation key, with optional
 * percent-based markers that highlight the string on the image. `source` is
 * `auto` for OCR matches; auto matches never overwrite manual bindings.
 */
export const projectVisualContextBindings = pgTable(
  "project_visual_context_bindings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    screenshotId: uuid("screenshot_id")
      .notNull()
      .references(() => projectVisualContextScreenshots.id, { onDelete: "cascade" }),
    translationKeyId: uuid("translation_key_id")
      .notNull()
      .references(() => projectTranslationKeys.id, { onDelete: "cascade" }),
    markerLeft: doublePrecision("marker_left"),
    markerTop: doublePrecision("marker_top"),
    markerWidth: doublePrecision("marker_width"),
    markerHeight: doublePrecision("marker_height"),
    source: text("source").notNull().default("manual"),
    /**
     * Set when the image was replaced and matching no longer finds this string on it.
     * The marker still holds the old box. Moving the marker or binding again clears it.
     */
    missingFromImage: boolean("missing_from_image").notNull().default(false),
    matchProcessId: uuid("match_process_id").references(
      () => projectVisualContextMatchProcesses.id,
      { onDelete: "set null" },
    ),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_visual_context_bindings_screenshot_key").on(
      table.screenshotId,
      table.translationKeyId,
    ),
    index("idx_project_visual_context_bindings_key").on(
      table.organizationId,
      table.projectId,
      table.translationKeyId,
    ),
    index("idx_project_visual_context_bindings_match_process").on(table.matchProcessId),
    // Cascade when a key is deleted.
    index("idx_project_visual_context_bindings_translation_key").on(table.translationKeyId),
    check(
      "project_visual_context_bindings_source_check",
      sql`${table.source} in ('manual', 'auto')`,
    ),
    check(
      "project_visual_context_bindings_marker_check",
      sql`(
        ${table.markerLeft} is null
        and ${table.markerTop} is null
        and ${table.markerWidth} is null
        and ${table.markerHeight} is null
      ) or (
        ${table.markerLeft} is not null
        and ${table.markerTop} is not null
        and ${table.markerWidth} is not null
        and ${table.markerHeight} is not null
        and ${table.markerLeft} >= 0 and ${table.markerLeft} <= 100
        and ${table.markerTop} >= 0 and ${table.markerTop} <= 100
        and ${table.markerWidth} > 0 and ${table.markerWidth} <= 100
        and ${table.markerHeight} > 0 and ${table.markerHeight} <= 100
        and ${table.markerLeft} + ${table.markerWidth} <= 100.000001
        and ${table.markerTop} + ${table.markerHeight} <= 100.000001
      )`,
    ),
  ],
);

/**
 * A stable place visual context is captured from, such as one Storybook story at one
 * viewport, locale and variant. A re-capture adds a revision instead of a new capture, so
 * bindings and history follow the screen. `title` is display metadata only: renaming a
 * story keeps its capture. `branch_id` null is the default branch, as for screenshots.
 */
export const projectVisualContextCaptures = pgTable(
  "project_visual_context_captures",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").references(() => projectBranches.id, { onDelete: "cascade" }),
    /** What produced the capture: `storybook`, `upload`, `figma`, `extension` or `api`. */
    source: text("source").notNull(),
    /** Which Storybook, Figma file or site the screen belongs to, so two instances never collide. */
    sourceInstance: text("source_instance").notNull(),
    /** The stable screen ID within the instance. For Storybook this is the story ID. */
    screenId: text("screen_id").notNull(),
    locale: text("locale").notNull(),
    viewportWidth: integer("viewport_width").notNull(),
    viewportHeight: integer("viewport_height").notNull(),
    /** A named state of the screen, such as `dark` or `error`. `default` when there is one. */
    variant: text("variant").notNull().default("default"),
    title: text("title"),
    /**
     * Videos: the SRT or WebVTT source file whose cues caption the recording. It belongs to the
     * capture, so a new recording keeps it. Cue times are read from the file, never copied.
     */
    captionSourceFileId: uuid("caption_source_file_id").references(() => repositorySourceFiles.id, {
      onDelete: "set null",
    }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    unique("project_visual_context_captures_identity")
      .on(
        table.projectId,
        table.branchId,
        table.sourceInstance,
        table.screenId,
        table.locale,
        table.viewportWidth,
        table.viewportHeight,
        table.variant,
      )
      .nullsNotDistinct(),
    index("idx_project_visual_context_captures_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_project_visual_context_captures_branch").on(table.branchId),
    index("idx_project_visual_context_captures_caption_file").on(table.captionSourceFileId),
    check(
      "project_visual_context_captures_source_check",
      sql`${table.source} in ('storybook', 'upload', 'figma', 'extension', 'api')`,
    ),
    check(
      "project_visual_context_captures_viewport_check",
      sql`${table.viewportWidth} between 1 and 10000 and ${table.viewportHeight} between 1 and 10000`,
    ),
  ],
);

/**
 * An immutable version of a capture's asset: an image, a portable HTML bundle or a video.
 * Bytes live privately in object storage. A retry with the same content returns the same
 * revision (`content_sha256` is unique per capture); new content gets the next number.
 * `fallback_screenshot_id` is the image shown when the asset cannot render.
 */
export const projectVisualContextAssetRevisions = pgTable(
  "project_visual_context_asset_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    captureId: uuid("capture_id")
      .notNull()
      .references(() => projectVisualContextCaptures.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    mediaType: text("media_type").notNull(),
    contentType: text("content_type").notNull(),
    contentSha256: text("content_sha256").notNull(),
    byteSize: integer("byte_size").notNull(),
    objectLocation: text("object_location").notNull(),
    objectKey: text("object_key").notNull(),
    status: text("status").notNull().default("upload_pending"),
    fallbackScreenshotId: uuid("fallback_screenshot_id").references(
      () => projectVisualContextScreenshots.id,
      { onDelete: "set null" },
    ),
    /** Video length. Null for images and HTML. */
    durationMs: integer("duration_ms"),
    /**
     * HTML bundles: the digest of the validated content (`sha256:<hex>`), without capture
     * timestamps, so clients can skip uploading an unchanged capture. Set when the
     * revision is ready.
     */
    contentDigest: text("content_digest"),
    /** HTML bundles: the sanitized bundle the editor loads, at `object_location`. */
    previewObjectKey: text("preview_object_key"),
    /** HTML bundles: the validated `manifest.json`. */
    previewManifest: jsonb("preview_manifest"),
    /**
     * HTML bundles: the bundle's own fallback screenshot, copied out of the archive so the
     * Screenshots library can show it as a thumbnail. Videos: the poster frame. At
     * `object_location`.
     */
    thumbnailObjectKey: text("thumbnail_object_key"),
    /**
     * Why the last upload of this pending revision was refused, as the `problems` list
     * finalize returned. Cleared when the revision becomes ready.
     */
    validationProblems: jsonb("validation_problems"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_visual_context_asset_revisions_number").on(
      table.captureId,
      table.revision,
    ),
    uniqueIndex("project_visual_context_asset_revisions_content").on(
      table.captureId,
      table.contentSha256,
    ),
    uniqueIndex("project_visual_context_asset_revisions_object").on(
      table.objectLocation,
      table.objectKey,
    ),
    index("idx_project_visual_context_asset_revisions_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_project_visual_context_asset_revisions_fallback").on(table.fallbackScreenshotId),
    check(
      "project_visual_context_asset_revisions_media_type_check",
      sql`${table.mediaType} in ('image', 'html', 'video')`,
    ),
    check(
      "project_visual_context_asset_revisions_status_check",
      sql`${table.status} in ('upload_pending', 'ready')`,
    ),
    check("project_visual_context_asset_revisions_revision_check", sql`${table.revision} >= 1`),
    check(
      "project_visual_context_asset_revisions_sha_check",
      sql`${table.contentSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check("project_visual_context_asset_revisions_size_check", sql`${table.byteSize} > 0`),
    check(
      "project_visual_context_asset_revisions_digest_check",
      sql`${table.contentDigest} is null or ${table.contentDigest} ~ '^sha256:[0-9a-f]{64}$'`,
    ),
    check(
      "project_visual_context_asset_revisions_preview_check",
      sql`(${table.previewObjectKey} is null and ${table.previewManifest} is null) or (${table.mediaType} = 'html' and ${table.previewObjectKey} is not null and ${table.previewManifest} is not null and ${table.contentDigest} is not null)`,
    ),
    check(
      "project_visual_context_asset_revisions_duration_check",
      sql`(${table.mediaType} = 'video' and ${table.durationMs} > 0) or (${table.mediaType} <> 'video' and ${table.durationMs} is null)`,
    ),
  ],
);

/**
 * Where a string appears in an asset revision. One string can appear many times: an image
 * rectangle (percent of the image), an HTML node ID from the bundle, or a video time range.
 */
export const projectVisualContextOccurrences = pgTable(
  "project_visual_context_occurrences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    revisionId: uuid("revision_id")
      .notNull()
      .references(() => projectVisualContextAssetRevisions.id, { onDelete: "cascade" }),
    translationKeyId: uuid("translation_key_id")
      .notNull()
      .references(() => projectTranslationKeys.id, { onDelete: "cascade" }),
    /** Order of the occurrence within the revision. */
    position: integer("position").notNull(),
    kind: text("kind").notNull(),
    regionLeft: doublePrecision("region_left"),
    regionTop: doublePrecision("region_top"),
    regionWidth: doublePrecision("region_width"),
    regionHeight: doublePrecision("region_height"),
    nodeId: text("node_id"),
    startMs: integer("start_ms"),
    endMs: integer("end_ms"),
    /**
     * Set when a person chose this string for the node in the Screenshots library (or the
     * choice was carried to a later revision): the key the bundle manifest gave the node.
     * The string can have another key; finalize requires the node to still show this one.
     */
    chosenForKey: text("chosen_for_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("project_visual_context_occurrences_position").on(table.revisionId, table.position),
    index("idx_project_visual_context_occurrences_key").on(
      table.organizationId,
      table.projectId,
      table.translationKeyId,
    ),
    // Cascade when a key is deleted.
    index("idx_project_visual_context_occurrences_translation_key").on(table.translationKeyId),
    check(
      "project_visual_context_occurrences_kind_check",
      sql`(
        ${table.kind} = 'image_region'
        and ${table.nodeId} is null and ${table.startMs} is null and ${table.endMs} is null
        and ${table.regionLeft} >= 0 and ${table.regionTop} >= 0
        and ${table.regionWidth} > 0 and ${table.regionHeight} > 0
        and ${table.regionLeft} + ${table.regionWidth} <= 100.000001
        and ${table.regionTop} + ${table.regionHeight} <= 100.000001
      ) or (
        ${table.kind} = 'html_node'
        and ${table.nodeId} is not null and length(${table.nodeId}) between 1 and 256
        and ${table.regionLeft} is null and ${table.regionTop} is null
        and ${table.regionWidth} is null and ${table.regionHeight} is null
        and ${table.startMs} is null and ${table.endMs} is null
      ) or (
        ${table.kind} = 'video_range'
        and ${table.startMs} >= 0 and ${table.endMs} > ${table.startMs}
        and ${table.nodeId} is null
        and ${table.regionLeft} is null and ${table.regionTop} is null
        and ${table.regionWidth} is null and ${table.regionHeight} is null
      )`,
    ),
  ],
);

/**
 * The last search for strings on screen in a video revision. The browser picks the frames,
 * because no service can decode video, and uploads them as one object: JPEGs one after the
 * other, in the order of `frames`. `apps/visual-context-match-lambda` reads their text and
 * writes suggestions. A new search replaces the row and its object.
 */
export const projectVisualContextVideoScans = pgTable(
  "project_visual_context_video_scans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    revisionId: uuid("revision_id")
      .notNull()
      .references(() => projectVisualContextAssetRevisions.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("upload_pending"),
    /** `[{ startMs, endMs, byteSize }]`: when each frame is on screen, in time order. */
    frames: jsonb("frames").notNull(),
    objectLocation: text("object_location").notNull(),
    objectKey: text("object_key").notNull(),
    checkedStringsCount: integer("checked_strings_count"),
    errorCode: text("error_code"),
    attempts: integer("attempts").notNull().default(0),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_visual_context_video_scans_revision").on(table.revisionId),
    index("idx_project_visual_context_video_scans_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    check(
      "project_visual_context_video_scans_status_check",
      sql`${table.status} in ('upload_pending', 'queued', 'in_progress', 'completed', 'failed')`,
    ),
  ],
);

/**
 * A string that a scan found on screen in a video, for a person to accept, correct or
 * dismiss. Rows with one `group_id` are the strings one text on screen can belong to.
 * Accepting makes a `video_range` occurrence and deletes the group. A dismissed group stays,
 * so the next scan does not suggest it again.
 */
export const projectVisualContextVideoSuggestions = pgTable(
  "project_visual_context_video_suggestions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    revisionId: uuid("revision_id")
      .notNull()
      .references(() => projectVisualContextAssetRevisions.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").notNull(),
    translationKeyId: uuid("translation_key_id")
      .notNull()
      .references(() => projectTranslationKeys.id, { onDelete: "cascade" }),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    /** How much of the string's text was read on screen, from 0 to 1. */
    confidence: doublePrecision("confidence").notNull(),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("project_visual_context_video_suggestions_group_key").on(
      table.revisionId,
      table.groupId,
      table.translationKeyId,
    ),
    index("idx_project_visual_context_video_suggestions_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    // Cascade when a key is deleted.
    index("idx_project_visual_context_video_suggestions_key").on(table.translationKeyId),
    check(
      "project_visual_context_video_suggestions_status_check",
      sql`${table.status} in ('pending', 'dismissed')`,
    ),
    check(
      "project_visual_context_video_suggestions_range_check",
      sql`${table.startMs} >= 0 and ${table.endMs} > ${table.startMs}`,
    ),
    check(
      "project_visual_context_video_suggestions_confidence_check",
      sql`${table.confidence} >= 0 and ${table.confidence} <= 1`,
    ),
  ],
);
