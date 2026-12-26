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
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { otaDistributionFormatEnum, otaReleaseStatusEnum } from "./enums";
import { experimentVariants } from "./experiments";
import { organizations, users } from "./organizations";
import { projects } from "./projects";

export type OtaDistributionFormat = (typeof otaDistributionFormatEnum.enumValues)[number];
export type OtaReleaseStatus = (typeof otaReleaseStatusEnum.enumValues)[number];

/** Public manifest `format` values. The distribution row stores the DB enum. */
export type OtaPublicFormat = "json" | "android-xml" | "ios-strings";

/**
 * Crowdin-shaped manifest written at release time and served at
 * `/{hash}/manifest.json`. `format` is copied from the distribution so a later
 * format change cannot rewrite an already-released artifact contract.
 */
export type OtaManifestSnapshot = {
  schema_version: 1;
  format: OtaPublicFormat;
  files: string[];
  languages: string[];
  /** App locale → distribution locale, as the SDKs read it (`pt_BR` → `pt-BR`). */
  language_mapping: Record<string, string>;
  timestamp: number;
  content: Record<string, string[]>;
};

/**
 * What a release changed for apps, counted when it was published, so a release list can show it
 * without reading any file body. Counts cover every string, also past a comparison's row limit.
 */
export type OtaReleaseChangeSummary = {
  added: number;
  updated: number;
  removed: number;
  /** Locales with at least one changed string. */
  localesChanged: number;
  /** Locales compared: the release's own, and any it dropped. */
  localesTotal: number;
};

/** Locale → export path (no leading slash) → serialized file body. */
export type OtaReleaseContents = Record<string, Record<string, string>>;

/**
 * Org-owned S3 (or S3-compatible) bucket for OTA objects. Null destination on a
 * distribution means Hyperlocalise-hosted S3. Credentials are encrypted.
 */
export const organizationCdnDestinations = pgTable(
  "organization_cdn_destinations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    bucket: text("bucket").notNull(),
    region: text("region").notNull(),
    endpoint: text("endpoint"),
    publicBaseUrl: text("public_base_url").notNull(),
    usePathStyle: boolean("use_path_style").notNull().default(false),
    maskedSecretSuffix: text("masked_secret_suffix").notNull(),
    encryptionAlgorithm: text("encryption_algorithm").notNull(),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    keyVersion: integer("key_version").notNull().default(1),
    validationStatus: text("validation_status").notNull().default("unvalidated"),
    validationMessage: text("validation_message"),
    lastValidatedAt: timestamp("last_validated_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("organization_cdn_destinations_org_name_key").on(table.organizationId, table.name),
    check(
      "organization_cdn_destinations_name_not_blank_check",
      sql`char_length(btrim(${table.name})) > 0`,
    ),
    check(
      "organization_cdn_destinations_bucket_not_blank_check",
      sql`char_length(btrim(${table.bucket})) > 0`,
    ),
    check(
      "organization_cdn_destinations_region_not_blank_check",
      sql`char_length(btrim(${table.region})) > 0`,
    ),
  ],
);

/**
 * Native-project OTA distribution. The public hash is the unguessable CDN
 * address. Revoking sets `revoked_at` and keeps the row.
 */
export const otaDistributions = pgTable(
  "ota_distributions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    destinationId: uuid("destination_id").references(() => organizationCdnDestinations.id, {
      onDelete: "restrict",
    }),
    name: text("name").notNull(),
    // 16 random bytes as lowercase hex. Unique and not derived from project id or name.
    publicHash: text("public_hash").notNull(),
    fileIds: jsonb("file_ids")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    locales: jsonb("locales")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /**
     * Locales turned off for apps. Releases still carry them, but the manifest leaves them out of
     * `languages`, so apps stop loading them after their next manifest refresh.
     */
    disabledLocales: jsonb("disabled_locales")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Locale → the name an app's language picker shows. Not in the public manifest yet. */
    localeDisplayNames: jsonb("locale_display_names")
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** App locale → distribution locale. Takes priority over the project's export codes. */
    languageMapping: jsonb("language_mapping")
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    format: otaDistributionFormatEnum("format").notNull(),
    /** Native version branch whose files this distribution publishes. */
    branchName: text("branch_name").notNull().default("main"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Null means the distribution may still be served. Set to stop serving without deleting.
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("ota_distributions_public_hash_key").on(table.publicHash),
    index("idx_ota_distributions_org").on(table.organizationId),
    index("idx_ota_distributions_project_revoked").on(table.projectId, table.revokedAt),
    index("idx_ota_distributions_project_branch").on(table.projectId, table.branchName),
    index("idx_ota_distributions_destination_id").on(table.destinationId),
    check(
      "ota_distributions_public_hash_format_check",
      sql`${table.publicHash} ~ '^[0-9a-f]{32}$'`,
    ),
    check("ota_distributions_name_not_blank_check", sql`char_length(btrim(${table.name})) > 0`),
  ],
);

/**
 * Immutable release of a distribution. Sequence is monotonic per distribution.
 * Artifact bytes live in object storage; this row holds the pointer and manifest.
 */
export const otaReleases = pgTable(
  "ota_releases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    distributionId: uuid("distribution_id")
      .notNull()
      .references(() => otaDistributions.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    status: otaReleaseStatusEnum("status").notNull().default("success"),
    errorMessage: text("error_message"),
    // Storage key, stored-file id, or CDN object path. Null until upload lands.
    artifactPointer: text("artifact_pointer"),
    manifest: jsonb("manifest").$type<OtaManifestSnapshot>().notNull(),
    /**
     * Every locale the release carries, in fallback order. `manifest.languages` leaves out the ones
     * turned off since. Null on older releases: their `languages` is complete until one is.
     */
    locales: jsonb("locales").$type<string[]>(),
    // Approved snapshot bodies keyed by locale then export path. Empty object until release.
    contents: jsonb("contents")
      .$type<OtaReleaseContents>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** Null for releases published before the counts were recorded. */
    changeSummary: jsonb("change_summary").$type<OtaReleaseChangeSummary>(),
    releasedByUserId: uuid("released_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    releasedAt: timestamp("released_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ota_releases_distribution_sequence_key").on(table.distributionId, table.sequence),
    index("idx_ota_releases_distribution_released_at").on(table.distributionId, table.releasedAt),
    index("idx_ota_releases_org").on(table.organizationId),
    check("ota_releases_sequence_check", sql`${table.sequence} >= 1`),
  ],
);

/**
 * Binds a Hyperlab variant to an OTA distribution so OFREP can point apps at
 * the matching string pack. One variant maps to at most one distribution.
 */
export const otaExperimentBindings = pgTable(
  "ota_experiment_bindings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => experimentVariants.id, { onDelete: "cascade" }),
    distributionId: uuid("distribution_id")
      .notNull()
      .references(() => otaDistributions.id, { onDelete: "cascade" }),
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
    uniqueIndex("ota_experiment_bindings_variant_id_key").on(table.variantId),
    index("idx_ota_experiment_bindings_org").on(table.organizationId),
    index("idx_ota_experiment_bindings_distribution_id").on(table.distributionId),
  ],
);

export const OTA_DISTRIBUTION_EVENT_KINDS = [
  "created",
  "updated",
  "moved",
  "rotated",
  "revoked",
] as const;
export type OtaDistributionEventKind = (typeof OTA_DISTRIBUTION_EVENT_KINDS)[number];

export type OtaDistributionField =
  | "name"
  | "format"
  | "files"
  | "locales"
  | "destination"
  | "availability"
  | "displayNames"
  | "languageMapping";

export type OtaDistributionEventDetails = {
  /** For `updated`: which settings changed. */
  changedFields?: OtaDistributionField[];
  /** For `moved`: destination names, null for the hosted CDN. */
  fromDestination?: string | null;
  toDestination?: string | null;
};

/**
 * What happened to a distribution besides its releases, written in the transaction that made the
 * change. The Releases activity feed reads these next to `ota_releases`, which already records who
 * published what.
 */
export const otaDistributionEvents = pgTable(
  "ota_distribution_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    distributionId: uuid("distribution_id")
      .notNull()
      .references(() => otaDistributions.id, { onDelete: "cascade" }),
    kind: text("kind").$type<OtaDistributionEventKind>().notNull(),
    /** Null when the member's account was deleted, or for an event from before this was recorded. */
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    details: jsonb("details")
      .$type<OtaDistributionEventDetails>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (table) => [
    index("idx_ota_distribution_events_project").on(table.projectId, table.createdAt, table.id),
    index("idx_ota_distribution_events_distribution").on(
      table.distributionId,
      table.createdAt,
      table.id,
    ),
    index("idx_ota_distribution_events_org").on(table.organizationId),
    check(
      "ota_distribution_events_kind_check",
      sql`${table.kind} in ('created', 'updated', 'moved', 'rotated', 'revoked')`,
    ),
  ],
);

export const OTA_RETIRED_LOCATION_REASONS = ["moved", "rotated", "revoked"] as const;
export type OtaRetiredLocationReason = (typeof OTA_RETIRED_LOCATION_REASONS)[number];

/**
 * A place a distribution's files used to be served from: its old destination after a move, its old
 * hash after a rotation, or its last address after a revoke. The destination's name, bucket and
 * public URL are copied here, so the record stays readable after the saved connection is removed.
 *
 * `cleaned_at` is null while files may still be there: on purpose after a move (apps on the old URL
 * keep the last release they had), or because deleting them failed.
 */
export const otaRetiredLocations = pgTable(
  "ota_retired_locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    distributionId: uuid("distribution_id")
      .notNull()
      .references(() => otaDistributions.id, { onDelete: "cascade" }),
    /** Null for the hosted CDN, and for a custom destination whose connection was removed. */
    destinationId: uuid("destination_id").references(() => organizationCdnDestinations.id, {
      onDelete: "set null",
    }),
    hosted: boolean("hosted").notNull(),
    destinationName: text("destination_name"),
    bucket: text("bucket"),
    publicBaseUrl: text("public_base_url").notNull(),
    publicHash: text("public_hash").notNull(),
    /**
     * What the hosted CDN keeps serving at this address after a move away from it: the release that
     * was live and its manifest then. Null for other locations, whose own files keep that.
     */
    servedReleaseId: uuid("served_release_id").references(() => otaReleases.id, {
      onDelete: "set null",
    }),
    servedManifest: jsonb("served_manifest").$type<OtaManifestSnapshot>(),
    reason: text("reason").$type<OtaRetiredLocationReason>().notNull(),
    retiredAt: timestamp("retired_at", { withTimezone: true }).notNull().defaultNow(),
    cleanedAt: timestamp("cleaned_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_ota_retired_locations_distribution").on(table.distributionId, table.retiredAt),
    index("idx_ota_retired_locations_org").on(table.organizationId),
    index("idx_ota_retired_locations_destination").on(table.destinationId),
    check(
      "ota_retired_locations_reason_check",
      sql`${table.reason} in ('moved', 'rotated', 'revoked')`,
    ),
  ],
);
