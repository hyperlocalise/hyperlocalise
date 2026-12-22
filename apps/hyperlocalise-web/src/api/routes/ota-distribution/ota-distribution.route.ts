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
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { validator } from "hono/validator";

import { isProjectMutationAllowed, roleHasCapability } from "@/api/auth/capability-guards";
import { workosAuthMiddleware, type AuthVariables } from "@/api/auth/workos";
import { validationErrorResponse } from "@/api/errors";
import {
  badRequestResponse,
  conflictResponse,
  notFoundResponse,
  serviceUnavailableResponse,
  type JsonContext,
} from "@/api/response.schema";
import {
  getOwnedProjectRecord,
  projectForbiddenResponse,
  projectNotFoundResponse,
} from "@/api/routes/project/project.shared";
import { db, schema } from "@/lib/database/client";
import type { OtaDistribution, OtaRelease } from "@/lib/database/types";
import {
  deleteOtaLocaleAlias,
  loadOtaDelivery,
  type OtaDeliveryChange,
  saveOtaLocaleAlias,
  setOtaLocaleDisplayName,
  type OtaDeliveryError,
} from "@/lib/ota/delivery";
import { checkOtaIntegrationAccess, loadOtaIntegration } from "@/lib/ota/integration";
import { getCdnDestination, listCdnDestinations } from "@/lib/ota/destinations";
import { exportPathFromSourcePath } from "@/lib/ota/export-path";
import { toOtaPublicFormat } from "@/lib/ota/formats";
import {
  buildOtaLanguageMapping,
  releaseLocales,
  sameLanguageMapping,
} from "@/lib/ota/locale-delivery";
import { compareOtaPacks } from "@/lib/ota/pack-comparison";
import {
  cleanUpOtaLocations,
  deleteMovedOtaFiles,
  loadOtaDistributionImpact,
  loadOtaLiveReleaseReceipt,
  moveOtaDistribution,
  publishOtaDistributionRelease,
  revokeOtaDistributionAndPurge,
  rotateOtaDistributionHash,
  setOtaLocaleAvailability,
  type OtaPublishError,
} from "@/lib/ota/release";
import {
  compareOtaReleaseWithPrevious,
  decodeOtaActivityCursor,
  listOtaActivity,
  listOtaReleaseHistory,
} from "@/lib/ota/release-history";
import { prepareOtaRelease } from "@/lib/ota/release-review";
import { findOtaResourceNameCollisions, loadOtaLanguageMapping } from "@/lib/ota/snapshot";
import {
  loadRetiredOtaLocations,
  toRetiredLocationView,
  type OtaRetiredLocation,
  type OtaRetiredLocationView,
} from "@/lib/ota/retired-locations";
import { hostedOtaPublicBaseUrl, otaManifestUrl } from "@/lib/ota/urls";
import { otaDistributionWriter, type OtaDistributionWriterError } from "@/lib/ota/writer";
import {
  changedFieldNames,
  enqueueConfigurationActivity,
} from "@/lib/activity-log/configuration-events";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { workspaceHyperlabFlag } from "@/lib/flags/workspace-flags";
import { normalizeLocaleCodeMapping } from "@/lib/i18n/locale-code-mapping";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { isErr } from "@/lib/primitives/result/results";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";

import {
  checkOtaDistributionBodySchema,
  createOtaDistributionBodySchema,
  moveOtaDistributionBodySchema,
  otaActivityQuerySchema,
  otaDistributionCompareParamsSchema,
  otaDistributionLocaleParamsSchema,
  otaDistributionLocationParamsSchema,
  otaDistributionParamsSchema,
  otaDistributionProjectParamsSchema,
  otaDistributionReleaseParamsSchema,
  otaLocaleAliasParamsSchema,
  otaReleaseHistoryQuerySchema,
  releaseOtaDistributionBodySchema,
  rotateOtaDistributionBodySchema,
  saveOtaLocaleAliasBodySchema,
  updateOtaDistributionBodySchema,
  updateOtaLocaleBodySchema,
} from "./ota-distribution.schema";

/** Settings that change what the next release delivers, compared with the live release. */
type OtaUnreleasedChange = "format" | "locales" | "files" | "languageMapping";

type OtaDistributionView = {
  id: string;
  name: string;
  publicHash: string;
  format: OtaDistribution["format"];
  branchName: string;
  fileIds: string[];
  locales: string[];
  destinationId: string | null;
  destinationName: string | null;
  manifestUrl: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  latestRelease: {
    id: string;
    sequence: number;
    status: OtaRelease["status"];
    releasedAt: string;
    timestamp: number;
    /** What apps get now: the latest release's manifest, kept apart from saved settings. */
    published: {
      format: OtaDistribution["format"];
      locales: string[];
      files: string[];
    };
  } | null;
  /**
   * Saved settings that differ from the live release. Empty until the first
   * successful release, and after a release that delivers the saved settings.
   */
  unreleasedChanges: OtaUnreleasedChange[];
  /** Addresses this distribution was served from before a move, a rotation or a revoke. */
  retiredLocations: OtaRetiredLocationView[];
};

/** A release without its file bodies, which can be many megabytes. */
type OtaReleaseSummary = Pick<
  OtaRelease,
  "id" | "distributionId" | "sequence" | "status" | "releasedAt" | "manifest"
>;

const PUBLIC_FORMAT_TO_DISTRIBUTION_FORMAT = {
  json: "json",
  "android-xml": "android_xml",
  "ios-strings": "ios_strings",
} as const satisfies Record<OtaRelease["manifest"]["format"], OtaDistribution["format"]>;

function sameMembers(left: readonly string[], right: readonly string[]) {
  const a = new Set(left);
  const b = new Set(right);
  return a.size === b.size && [...a].every((value) => b.has(value));
}

/**
 * Compares saved settings with the live release's manifest. `sourcePathById`
 * maps the distribution's file ids to source paths; a missing id counts as a
 * change because the next release cannot deliver it.
 */
function unreleasedChangesFor(
  distribution: Pick<OtaDistribution, "format" | "locales" | "fileIds" | "languageMapping">,
  latestRelease: Pick<OtaReleaseSummary, "status" | "manifest"> | null,
  sourcePathById: ReadonlyMap<string, string>,
  exportCodes: Readonly<Record<string, string>>,
): OtaUnreleasedChange[] {
  if (!latestRelease || latestRelease.status !== "success") {
    return [];
  }
  const { manifest } = latestRelease;
  const changes: OtaUnreleasedChange[] = [];
  if (manifest.format !== toOtaPublicFormat(distribution.format)) {
    changes.push("format");
  }
  // A locale that is turned off is still in the release, so it is not a change.
  const publishedLocales = releaseLocales(manifest);
  if (!sameMembers(publishedLocales, distribution.locales)) {
    changes.push("locales");
  }
  const savedPaths = distribution.fileIds.map((fileId) => sourcePathById.get(fileId));
  if (
    savedPaths.some((path) => path === undefined) ||
    !sameMembers(
      manifest.files,
      savedPaths.map((path) => exportPathFromSourcePath(path!)),
    )
  ) {
    changes.push("files");
  }
  const nextMapping = buildOtaLanguageMapping({
    locales: distribution.locales,
    exportCodes,
    aliases: distribution.languageMapping,
  });
  if (!sameLanguageMapping(manifest.language_mapping, nextMapping)) {
    changes.push("languageMapping");
  }
  return changes;
}

async function loadSourcePaths(fileIds: readonly string[]): Promise<Map<string, string>> {
  if (fileIds.length === 0) {
    return new Map();
  }
  const rows = await db
    .select({
      id: schema.repositorySourceFiles.id,
      sourcePath: schema.repositorySourceFiles.sourcePath,
    })
    .from(schema.repositorySourceFiles)
    .where(inArray(schema.repositorySourceFiles.id, [...fileIds]));
  return new Map(rows.map((row) => [row.id, row.sourcePath]));
}

const validateProjectParams = validator("param", (value, c) => {
  const parsed = otaDistributionProjectParamsSchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_project_params",
      "Invalid project",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateDistributionParams = validator("param", (value, c) => {
  const parsed = otaDistributionParamsSchema.safeParse(value);
  if (!parsed.success) {
    return notFoundResponse(c, "distribution_not_found");
  }
  return parsed.data;
});

const validateCreateBody = validator("json", (value, c) => {
  const parsed = createOtaDistributionBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_distribution_payload",
      "Invalid distribution",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateCheckBody = validator("json", (value, c) => {
  const parsed = checkOtaDistributionBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_distribution_payload",
      "Invalid distribution",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateUpdateBody = validator("json", (value, c) => {
  const parsed = updateOtaDistributionBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_distribution_payload",
      "Invalid distribution",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

// No body (older clients) reads as `{}`: publish without a preview check.
const validateReleaseBody = validator("json", (value, c) => {
  const parsed = releaseOtaDistributionBodySchema.safeParse(value ?? {});
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_release_payload",
      "Invalid release",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateMoveBody = validator("json", (value, c) => {
  const parsed = moveOtaDistributionBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_distribution_payload",
      "Invalid move",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

// No body (older clients) reads as `{}`: rotate whatever hash is current.
const validateRotateBody = validator("json", (value, c) => {
  const parsed = rotateOtaDistributionBodySchema.safeParse(value ?? {});
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_distribution_payload",
      "Invalid rotation",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateLocationParams = validator("param", (value, c) => {
  const parsed = otaDistributionLocationParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "location_not_found");
});

const validateCompareParams = validator("param", (value, c) => {
  const parsed = otaDistributionCompareParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "distribution_not_found");
});

const validateReleaseParams = validator("param", (value, c) => {
  const parsed = otaDistributionReleaseParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "release_not_found");
});

const validateHistoryQuery = validator("query", (value, c) => {
  const parsed = otaReleaseHistoryQuerySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_history_query",
      "Invalid release history query",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateActivityQuery = validator("query", (value, c) => {
  const parsed = otaActivityQuerySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_activity_query",
      "Invalid release activity query",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

function historyWindow(query: { from?: string; to?: string }) {
  return {
    from: query.from ? new Date(query.from) : undefined,
    to: query.to ? new Date(query.to) : undefined,
  };
}

/**
 * Experiment activity comes from the workspace activity log, so it keeps that log's rule (admins
 * and localization managers), and Hyperlab must be on for the workspace.
 */
async function canReadExperimentActivity(auth: AuthVariables["auth"]): Promise<boolean> {
  const { role } = auth.membership;
  if (
    !roleHasCapability(role, "experiments:read") ||
    !roleHasCapability(role, "activity_logs:read")
  ) {
    return false;
  }
  try {
    return (
      (await workspaceHyperlabFlag.run({
        identify: () => ({
          organization: { id: auth.organization.workosOrganizationId },
          user: { id: auth.user.workosUserId },
        }),
      })) === true
    );
  } catch {
    return false;
  }
}

async function requireNativeProject(c: {
  var: AuthVariables;
  req: { valid: (target: "param") => { projectId: string } };
  json: JsonContext["json"];
}) {
  const { projectId } = c.req.valid("param");
  if (!roleHasCapability(c.var.auth.membership.role, "projects:read")) {
    return { error: projectForbiddenResponse(c) };
  }
  const project = await getOwnedProjectRecord(c.var.auth, projectId);
  if (!project) {
    return { error: projectNotFoundResponse(c) };
  }
  if (project.source !== "native") {
    return {
      error: badRequestResponse(
        c,
        "not_native_project",
        "CDN distributions are available on native projects only.",
      ),
    };
  }
  return { project };
}

type OtaDistributionExtras = {
  destinationName: string | null;
  /** Null when the destination's connection was removed: there is no URL to show. */
  publicBaseUrl: string | null;
  latestRelease: OtaReleaseSummary | null;
  sourcePathById: ReadonlyMap<string, string>;
  /** The project's export codes by locale. */
  exportCodes: Readonly<Record<string, string>>;
  retiredLocations: OtaRetiredLocation[];
};

const HOSTED_DESTINATION_NAME = "Hyperlocalise CDN";

/**
 * The destination a distribution shows. Removing a saved connection clears `destinationId` on the
 * revoked distributions that used it, so their last address says where they were published.
 */
function shownDestination(
  distribution: Pick<OtaDistribution, "destinationId" | "revokedAt">,
  destination: { name: string; publicBaseUrl: string } | null,
  retiredLocations: readonly OtaRetiredLocation[],
): { destinationName: string | null; publicBaseUrl: string | null } {
  if (destination) {
    return { destinationName: destination.name, publicBaseUrl: destination.publicBaseUrl };
  }
  if (distribution.destinationId) {
    return { destinationName: null, publicBaseUrl: null };
  }
  const last = distribution.revokedAt
    ? retiredLocations.find((location) => location.reason === "revoked")
    : undefined;
  return last && !last.hosted
    ? { destinationName: last.destinationName, publicBaseUrl: null }
    : { destinationName: HOSTED_DESTINATION_NAME, publicBaseUrl: hostedOtaPublicBaseUrl() };
}

async function extrasFor(distribution: OtaDistribution): Promise<OtaDistributionExtras> {
  const [sourcePathById, latestReleases, retiredLocations, destination, exportCodes] =
    await Promise.all([
      loadSourcePaths(distribution.fileIds),
      loadLatestReleases([distribution.id]),
      loadRetiredOtaLocations([distribution.id]),
      distribution.destinationId
        ? getCdnDestination({
            organizationId: distribution.organizationId,
            destinationId: distribution.destinationId,
          })
        : null,
      loadOtaLanguageMapping(distribution.projectId, db),
    ]);
  return {
    ...shownDestination(distribution, destination, retiredLocations),
    latestRelease: latestReleases.get(distribution.id) ?? null,
    sourcePathById,
    exportCodes,
    retiredLocations,
  };
}

function toView(distribution: OtaDistribution, extras: OtaDistributionExtras): OtaDistributionView {
  return {
    id: distribution.id,
    name: distribution.name,
    publicHash: distribution.publicHash,
    format: distribution.format,
    branchName: distribution.branchName,
    fileIds: distribution.fileIds,
    locales: distribution.locales,
    destinationId: distribution.destinationId,
    destinationName: extras.destinationName,
    manifestUrl:
      distribution.revokedAt ||
      extras.latestRelease?.status !== "success" ||
      extras.publicBaseUrl === null
        ? null
        : otaManifestUrl(extras.publicBaseUrl, distribution.publicHash),
    revokedAt: distribution.revokedAt?.toISOString() ?? null,
    createdAt: distribution.createdAt.toISOString(),
    updatedAt: distribution.updatedAt.toISOString(),
    latestRelease: extras.latestRelease
      ? {
          id: extras.latestRelease.id,
          sequence: extras.latestRelease.sequence,
          status: extras.latestRelease.status,
          releasedAt: extras.latestRelease.releasedAt.toISOString(),
          timestamp: extras.latestRelease.manifest.timestamp,
          published: {
            format: PUBLIC_FORMAT_TO_DISTRIBUTION_FORMAT[extras.latestRelease.manifest.format],
            locales: releaseLocales(extras.latestRelease.manifest),
            files: [...extras.latestRelease.manifest.files],
          },
        }
      : null,
    unreleasedChanges: unreleasedChangesFor(
      distribution,
      extras.latestRelease,
      extras.sourcePathById,
      extras.exportCodes,
    ),
    retiredLocations: extras.retiredLocations.map(toRetiredLocationView),
  };
}

async function loadLatestReleases(
  distributionIds: string[],
): Promise<Map<string, OtaReleaseSummary>> {
  if (distributionIds.length === 0) {
    return new Map();
  }
  const rows = await db
    .selectDistinctOn([schema.otaReleases.distributionId], {
      id: schema.otaReleases.id,
      distributionId: schema.otaReleases.distributionId,
      sequence: schema.otaReleases.sequence,
      status: schema.otaReleases.status,
      releasedAt: schema.otaReleases.releasedAt,
      manifest: schema.otaReleases.manifest,
    })
    .from(schema.otaReleases)
    .where(inArray(schema.otaReleases.distributionId, distributionIds))
    .orderBy(schema.otaReleases.distributionId, desc(schema.otaReleases.sequence));
  return new Map(rows.map((row) => [row.distributionId, row]));
}

async function loadOwnedDistribution(
  projectId: string,
  distributionId: string,
): Promise<OtaDistribution | null> {
  const [existing] = await db
    .select()
    .from(schema.otaDistributions)
    .where(
      and(
        eq(schema.otaDistributions.id, distributionId),
        eq(schema.otaDistributions.projectId, projectId),
      ),
    )
    .limit(1);
  return existing ?? null;
}

function writerErrorResponse(c: JsonContext, error: OtaDistributionWriterError) {
  switch (error.code) {
    case "project_not_found":
    case "distribution_not_found":
      return notFoundResponse(c, error.code);
    case "not_native_project":
      return badRequestResponse(
        c,
        error.code,
        "CDN distributions are available on native projects only.",
      );
    case "revoked":
      return conflictResponse(c, error.code, "This distribution has been revoked.");
    case "invalid_name":
      return badRequestResponse(c, error.code, "Enter a distribution name.");
    case "invalid_format":
      return badRequestResponse(c, error.code, "Choose json, android_xml, or ios_strings.");
    case "empty_file_ids":
      return badRequestResponse(c, error.code, "Select at least one source file.");
    case "empty_locales":
      return badRequestResponse(c, error.code, "Select at least one locale.");
    case "unknown_file_ids":
      return badRequestResponse(c, error.code, "One or more files are not in this project.", {
        fileIds: error.fileIds,
      });
    case "invalid_locales":
      return badRequestResponse(c, error.code, "One or more locales are invalid.", {
        locales: error.locales,
      });
    case "locales_not_in_project":
      return badRequestResponse(c, error.code, "Choose locales that belong to this project.", {
        locales: error.locales,
      });
    case "invalid_branch_name":
      return badRequestResponse(c, error.code, "Enter a valid branch name.");
    case "export_path_collision":
      return conflictResponse(
        c,
        error.code,
        "Selected files share the same export filename. Use files with unique basenames.",
        { exportPaths: error.exportPaths },
      );
    case "destination_not_found":
      return notFoundResponse(c, error.code, "CDN destination not found.");
    case "destination_change_requires_migration":
      // Apps already read this distribution's URL; moving it is the migration flow's job.
      return conflictResponse(
        c,
        error.code,
        "This distribution is live. Move it to another destination with a migration instead.",
      );
    case "destination_changed":
      return conflictResponse(
        c,
        error.code,
        "The destination changed while releasing. Release the distribution again.",
      );
    case "live_release_changed":
      return conflictResponse(
        c,
        error.code,
        "Another release went live while this one was publishing. Review the release again.",
      );
    case "hash_collision":
      return conflictResponse(c, error.code, "Could not allocate a unique distribution hash.");
    default:
      return badRequestResponse(c, "invalid_ota_distribution_payload", "Invalid distribution");
  }
}

function publishErrorResponse(c: JsonContext, error: OtaPublishError) {
  switch (error.code) {
    case "hosted_cdn_not_configured":
      return serviceUnavailableResponse(
        c,
        error.code,
        "Hosted CDN storage is not configured. Add a workspace S3 destination or set OTA_S3_BUCKET.",
      );
    case "destination_credentials_invalid":
      return serviceUnavailableResponse(
        c,
        error.code,
        "The custom S3 destination credentials could not be decrypted.",
      );
    case "publish_failed":
      return serviceUnavailableResponse(
        c,
        error.code,
        "Could not write the CDN snapshot. Check the destination bucket and try again.",
      );
    case "nothing_released":
      return conflictResponse(
        c,
        error.code,
        "Nothing is published yet. Change the destination in settings instead.",
      );
    case "destination_unchanged":
      return conflictResponse(c, error.code, "This distribution is already at that destination.");
    case "move_copy_failed":
      return serviceUnavailableResponse(
        c,
        error.code,
        "Could not copy every file to the new destination. Apps still use the current one.",
      );
    case "move_public_url_unverified":
      return conflictResponse(
        c,
        error.code,
        "The new destination's public URL does not serve the files. Apps still use the current one.",
        { manifestUrl: error.manifestUrl },
      );
    case "location_not_found":
      return notFoundResponse(c, error.code);
    case "location_still_served":
      return conflictResponse(
        c,
        error.code,
        "Apps still get translations from this address. Rotate the hash or revoke to stop it.",
      );
    case "no_selection":
      return conflictResponse(
        c,
        error.code,
        "Select at least one file and one locale before releasing.",
      );
    case "empty_release":
      return conflictResponse(
        c,
        error.code,
        "Nothing in this release is approved yet. Approve translations before releasing.",
      );
    case "no_enabled_locales":
      return conflictResponse(
        c,
        error.code,
        "Every locale in this release is turned off. Turn one on in Delivery before releasing.",
      );
    case "mapping_target_removed":
      return conflictResponse(
        c,
        error.code,
        "A language mapping points to a locale this distribution no longer has. Change or remove it before releasing.",
      );
    case "locale_not_found":
      return notFoundResponse(c, error.code, "This locale is not in the distribution.");
    case "last_enabled_locale":
      return conflictResponse(
        c,
        error.code,
        "Apps need at least one locale. Turn on another one first.",
      );
    case "availability_not_applied":
      return serviceUnavailableResponse(
        c,
        error.code,
        "Could not update the live files. Apps still get the locales they had.",
      );
    case "no_changes":
      return conflictResponse(c, error.code, "The live release already has this content.");
    case "preview_stale":
      return conflictResponse(
        c,
        error.code,
        "The content changed since you reviewed it. Review the release again.",
        { previewId: error.previewId },
      );
    case "emptied_locales":
      return conflictResponse(
        c,
        error.code,
        `Releasing removes every string apps have in ${error.locales.join(", ")}. Confirm to continue.`,
        { locales: error.locales },
      );
    case "android_resource_name_collision": {
      const listed = error.collisions
        .slice(0, 5)
        .map((collision) => `${collision.keys.join(", ")} (${collision.sourcePath})`)
        .join("; ");
      const more = error.collisions.length > 5 ? ` and ${error.collisions.length - 5} more` : "";
      return conflictResponse(
        c,
        error.code,
        `These keys would share one Android resource name: ${listed}${more}. Rename them or release as JSON.`,
        { collisions: error.collisions },
      );
    }
    default:
      return writerErrorResponse(c, error);
  }
}

function deliveryErrorResponse(c: JsonContext, error: OtaDeliveryError) {
  switch (error.code) {
    case "distribution_not_found":
      return notFoundResponse(c, error.code);
    case "locale_not_found":
      return notFoundResponse(c, error.code, "This locale is not in the distribution.");
    case "mapping_not_found":
      return notFoundResponse(c, error.code, "This mapping was changed or deleted. Reload it.");
    case "revoked":
      return conflictResponse(c, error.code, "This distribution has been revoked.");
    case "duplicate_alias":
      return conflictResponse(c, error.code, `${error.alias} already maps this locale.`, {
        alias: error.alias,
      });
    case "invalid_display_name":
      return badRequestResponse(c, error.code, "Enter a shorter display name.");
    case "invalid_alias":
      return badRequestResponse(c, error.code, "Enter a locale code, such as pt-AO.");
    case "invalid_alias_target":
      return badRequestResponse(c, error.code, "Choose a locale of this distribution.");
    case "alias_matches_target":
      return badRequestResponse(
        c,
        error.code,
        "Apps already match these two codes, so no mapping is needed.",
      );
    case "too_many_aliases":
      return badRequestResponse(c, error.code, "This distribution has the most mappings allowed.");
    default:
      return assertNever(error);
  }
}

const validateLocaleParams = validator("param", (value, c) => {
  const parsed = otaDistributionLocaleParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "locale_not_found");
});

const validateLocaleBody = validator("json", (value, c) => {
  const parsed = updateOtaLocaleBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_locale_payload",
      "Invalid locale settings",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateAliasBody = validator("json", (value, c) => {
  const parsed = saveOtaLocaleAliasBodySchema.safeParse(value);
  if (!parsed.success) {
    return validationErrorResponse(
      c,
      "invalid_ota_language_mapping_payload",
      "Invalid language mapping",
      parsed.error.issues,
    );
  }
  return parsed.data;
});

const validateAliasParams = validator("param", (value, c) => {
  const parsed = otaLocaleAliasParamsSchema.safeParse(value);
  return parsed.success ? parsed.data : notFoundResponse(c, "mapping_not_found");
});

/** Records a delivery change and answers with the settings as they are now. */
async function recordDeliveryChange(
  c: { var: AuthVariables; json: JsonContext["json"] },
  { distribution, changed }: OtaDeliveryChange,
  changedField: "availability" | "displayNames" | "languageMapping",
) {
  if (!changed) {
    return loadOtaDelivery(distribution);
  }
  await enqueueConfigurationActivity({
    ...sessionActivityActor(c.var.auth.user.localUserId),
    eventType: "ota_distribution_updated",
    organizationId: c.var.auth.organization.localOrganizationId,
    payload: {
      changedFields: [changedField],
      name: distribution.name,
      projectId: distribution.projectId,
      resourceId: distribution.id,
    },
    targetId: distribution.id,
    targetKind: "ota_distribution",
  });
  return loadOtaDelivery(distribution);
}

export function createOtaDistributionRoutes() {
  return (
    new Hono<{ Variables: AuthVariables }>()
      .use("*", workosAuthMiddleware)
      .get("/", validateProjectParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }

        const loadBranches = async () => {
          await projectBranchService.ensureDefaultBranch({
            organizationId: resolved.project.organizationId,
            projectId: resolved.project.id,
            createdByUserId: resolved.project.createdByUserId,
          });
          return projectBranchService.list(resolved.project.id);
        };
        const [distributions, files, branches, destinations] = await Promise.all([
          db
            .select()
            .from(schema.otaDistributions)
            .where(eq(schema.otaDistributions.projectId, resolved.project.id))
            .orderBy(asc(schema.otaDistributions.createdAt)),
          db
            .select({
              id: schema.repositorySourceFiles.id,
              sourcePath: schema.repositorySourceFiles.sourcePath,
              branchName: schema.repositorySourceFiles.branchName,
            })
            .from(schema.repositorySourceFiles)
            .where(eq(schema.repositorySourceFiles.projectId, resolved.project.id))
            .orderBy(asc(schema.repositorySourceFiles.sourcePath)),
          loadBranches(),
          listCdnDestinations(resolved.project.organizationId),
        ]);
        const distributionIds = distributions.map((row) => row.id);
        const [latestReleases, retiredLocations] = await Promise.all([
          loadLatestReleases(distributionIds),
          loadRetiredOtaLocations(distributionIds),
        ]);
        const retiredByDistribution = new Map<string, OtaRetiredLocation[]>();
        for (const location of retiredLocations) {
          const known = retiredByDistribution.get(location.distributionId);
          if (known) {
            known.push(location);
          } else {
            retiredByDistribution.set(location.distributionId, [location]);
          }
        }
        const destinationById = new Map(
          destinations.map((destination) => [destination.id, destination]),
        );
        const sourcePathById = new Map(files.map((file) => [file.id, file.sourcePath]));
        const exportCodes = normalizeLocaleCodeMapping(resolved.project.localeCodeMapping);
        const views: OtaDistributionView[] = distributions.map((distribution) => {
          const destination = distribution.destinationId
            ? destinationById.get(distribution.destinationId)
            : undefined;
          const retired = retiredByDistribution.get(distribution.id) ?? [];
          return toView(distribution, {
            ...shownDestination(distribution, destination ?? null, retired),
            latestRelease: latestReleases.get(distribution.id) ?? null,
            sourcePathById,
            exportCodes,
            retiredLocations: retired,
          });
        });

        return c.json(
          {
            distributions: views,
            destinations: destinations.map((destination) => ({
              id: destination.id,
              name: destination.name,
              publicBaseUrl: destination.publicBaseUrl,
              bucket: destination.bucket,
              region: destination.region,
              validationStatus: destination.validationStatus,
            })),
            hostedPublicBaseUrl: hostedOtaPublicBaseUrl(),
            files,
            branches: branches.map((branch) => ({
              name: branch.name,
              title: branch.title,
            })),
            locales: [resolved.project.sourceLocale, ...resolved.project.targetLocales].filter(
              (locale): locale is string => Boolean(locale),
            ),
          },
          200,
        );
      })
      .post("/", validateProjectParams, validateCreateBody, async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const body = c.req.valid("json");
        const created = await otaDistributionWriter.create({
          projectId: resolved.project.id,
          name: body.name,
          fileIds: body.fileIds,
          locales: body.locales,
          format: body.format,
          branchName: body.branchName,
          destinationId: body.destinationId,
          actorUserId: c.var.auth.user.localUserId,
        });
        if (isErr(created)) {
          return writerErrorResponse(c, created.error);
        }
        await enqueueConfigurationActivity({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          eventType: "ota_distribution_created",
          organizationId: c.var.auth.organization.localOrganizationId,
          payload: {
            name: created.value.name,
            projectId: resolved.project.id,
            resourceId: created.value.id,
          },
          targetId: created.value.id,
          targetKind: "ota_distribution",
        });
        return c.json(
          {
            distribution: toView(created.value, await extrasFor(created.value)),
          },
          201,
        );
      })
      // Keys an Android release of the chosen files would merge into one resource name.
      .post("/check", validateProjectParams, validateCheckBody, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const body = c.req.valid("json");
        const resourceNameCollisions = await findOtaResourceNameCollisions({
          organizationId: resolved.project.organizationId,
          projectId: resolved.project.id,
          fileIds: body.fileIds,
          branchName: body.branchName,
        });
        return c.json({ check: { resourceNameCollisions } }, 200);
      })
      .patch("/:distributionId", validateDistributionParams, validateUpdateBody, async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }

        const body = c.req.valid("json");
        const updated = await otaDistributionWriter.update({
          distributionId: existing.id,
          actorUserId: c.var.auth.user.localUserId,
          ...body,
        });
        if (isErr(updated)) {
          return writerErrorResponse(c, updated.error);
        }
        await enqueueConfigurationActivity({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          eventType: "ota_distribution_updated",
          organizationId: c.var.auth.organization.localOrganizationId,
          payload: {
            changedFields: changedFieldNames(body),
            name: existing.name,
            projectId: resolved.project.id,
            resourceId: existing.id,
          },
          targetId: existing.id,
          targetKind: "ota_distribution",
        });
        return c.json(
          {
            distribution: toView(updated.value, await extrasFor(updated.value)),
          },
          200,
        );
      })
      .get("/:distributionId/review", validateDistributionParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        if (existing.revokedAt) {
          return conflictResponse(c, "revoked", "This distribution has been revoked.");
        }
        const prepared = await prepareOtaRelease(existing);
        if (isErr(prepared)) {
          return publishErrorResponse(c, prepared.error);
        }
        return c.json({ review: prepared.value.review }, 200);
      })
      // What happened to the project's distributions, newest first. Metadata only.
      .get("/activity", validateProjectParams, validateActivityQuery, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const query = c.req.valid("query");
        const cursor = query.cursor ? decodeOtaActivityCursor(query.cursor) : undefined;
        if (cursor === null) {
          return badRequestResponse(c, "invalid_ota_activity_cursor");
        }
        const includeExperiments = await canReadExperimentActivity(c.var.auth);
        const page = await listOtaActivity({
          organizationId: resolved.project.organizationId,
          projectId: resolved.project.id,
          cursor,
          limit: query.limit,
          category: query.category,
          distributionId: query.distributionId,
          actorUserId: query.actor,
          ...historyWindow(query),
          includeExperiments,
        });
        return c.json({ ...page, experimentsIncluded: includeExperiments }, 200);
      })
      // One distribution's releases, newest first. Metadata only.
      .get(
        "/:distributionId/releases",
        validateDistributionParams,
        validateHistoryQuery,
        async (c) => {
          const resolved = await requireNativeProject(c);
          if ("error" in resolved) {
            return resolved.error;
          }
          const { distributionId } = c.req.valid("param");
          const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
          if (!existing) {
            return notFoundResponse(c, "distribution_not_found");
          }
          const query = c.req.valid("query");
          return c.json(
            await listOtaReleaseHistory(existing, {
              cursor: query.cursor,
              limit: query.limit,
              publishedByUserId: query.publishedBy,
              ...historyWindow(query),
            }),
            200,
          );
        },
      )
      // What a release changed for apps, string by string, compared with the one before it.
      .get("/:distributionId/releases/:releaseId/comparison", validateReleaseParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId, releaseId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        const comparison = await compareOtaReleaseWithPrevious(existing, releaseId);
        if (!comparison) {
          return notFoundResponse(c, "release_not_found");
        }
        return c.json({ comparison }, 200);
      })
      // The release apps get now, or null while unpublished. The release dialog reads it to settle
      // a publish whose answer never came back, and to say what stayed live after a failure.
      .get("/:distributionId/live-release", validateDistributionParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        if (existing.revokedAt) {
          return c.json({ liveRelease: null }, 200);
        }
        return c.json({ liveRelease: await loadOtaLiveReleaseReceipt(existing) }, 200);
      })
      // Where apps read the live release, or null while there is none.
      .get("/:distributionId/integration", validateDistributionParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        return c.json({ integration: await loadOtaIntegration(existing) }, 200);
      })
      // Reads the live files of one locale from their public URLs, as an app would.
      .get("/:distributionId/access-check/:locale", validateLocaleParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId, locale } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        const integration = existing ? await loadOtaIntegration(existing) : null;
        if (!integration) {
          return notFoundResponse(c, "distribution_not_found");
        }
        return c.json({ check: await checkOtaIntegrationAccess(integration, locale) }, 200);
      })
      // Which locales apps may load, their names, and the rules that map app locales to them.
      .get("/:distributionId/delivery", validateDistributionParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        return c.json({ delivery: await loadOtaDelivery(existing) }, 200);
      })
      // Turning a locale on or off changes the live manifest at once, without a release.
      .patch(
        "/:distributionId/locales/:locale",
        validateLocaleParams,
        validateLocaleBody,
        async (c) => {
          if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
            return projectForbiddenResponse(c);
          }
          const resolved = await requireNativeProject(c);
          if ("error" in resolved) {
            return resolved.error;
          }
          const { distributionId, locale } = c.req.valid("param");
          const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
          if (!existing) {
            return notFoundResponse(c, "distribution_not_found");
          }
          const body = c.req.valid("json");
          const change = {
            distributionId: existing.id,
            locale,
            actorUserId: c.var.auth.user.localUserId,
          };
          if ("enabled" in body) {
            const changed = await setOtaLocaleAvailability({ ...change, enabled: body.enabled });
            if (isErr(changed)) {
              return publishErrorResponse(c, changed.error);
            }
            const { appliedToLiveRelease, cachePurge } = changed.value;
            const delivery = await recordDeliveryChange(c, changed.value, "availability");
            return c.json({ delivery, appliedToLiveRelease, cachePurge }, 200);
          }
          const renamed = await setOtaLocaleDisplayName({
            ...change,
            displayName: body.displayName,
          });
          if (isErr(renamed)) {
            return deliveryErrorResponse(c, renamed.error);
          }
          return c.json(
            {
              delivery: await recordDeliveryChange(c, renamed.value, "displayNames"),
              appliedToLiveRelease: false,
              cachePurge: null,
            },
            200,
          );
        },
      )
      // Apps follow mapping rules after the next release.
      .post(
        "/:distributionId/language-mapping",
        validateDistributionParams,
        validateAliasBody,
        async (c) => {
          if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
            return projectForbiddenResponse(c);
          }
          const resolved = await requireNativeProject(c);
          if ("error" in resolved) {
            return resolved.error;
          }
          const { distributionId } = c.req.valid("param");
          const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
          if (!existing) {
            return notFoundResponse(c, "distribution_not_found");
          }
          const saved = await saveOtaLocaleAlias({
            distributionId: existing.id,
            actorUserId: c.var.auth.user.localUserId,
            ...c.req.valid("json"),
          });
          if (isErr(saved)) {
            return deliveryErrorResponse(c, saved.error);
          }
          return c.json(
            { delivery: await recordDeliveryChange(c, saved.value, "languageMapping") },
            200,
          );
        },
      )
      .delete("/:distributionId/language-mapping/:alias", validateAliasParams, async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId, alias } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        const deleted = await deleteOtaLocaleAlias({
          distributionId: existing.id,
          alias,
          actorUserId: c.var.auth.user.localUserId,
        });
        if (isErr(deleted)) {
          return deliveryErrorResponse(c, deleted.error);
        }
        return c.json(
          { delivery: await recordDeliveryChange(c, deleted.value, "languageMapping") },
          200,
        );
      })
      // Who a move, rotation or revoke would reach: the live release and its experiments.
      .get("/:distributionId/impact", validateDistributionParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        return c.json({ impact: await loadOtaDistributionImpact(existing) }, 200);
      })
      // What two experiment variants deliver, string by string.
      .get("/:distributionId/compare/:otherDistributionId", validateCompareParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId, otherDistributionId } = c.req.valid("param");
        const [existing, [other]] = await Promise.all([
          loadOwnedDistribution(resolved.project.id, distributionId),
          db
            .select()
            .from(schema.otaDistributions)
            .where(
              and(
                eq(schema.otaDistributions.id, otherDistributionId),
                eq(schema.otaDistributions.organizationId, resolved.project.organizationId),
              ),
            )
            .limit(1),
        ]);
        if (!existing || !other) {
          return notFoundResponse(c, "distribution_not_found");
        }
        // An experiment can test packs of two projects; the member must be able to open both.
        if (
          other.projectId !== existing.projectId &&
          !(await getOwnedProjectRecord(c.var.auth, other.projectId))
        ) {
          return notFoundResponse(c, "distribution_not_found");
        }
        return c.json({ comparison: await compareOtaPacks(existing.id, other.id) }, 200);
      })
      .post("/:distributionId/move", validateDistributionParams, validateMoveBody, async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        const body = c.req.valid("json");
        const moved = await moveOtaDistribution({
          distributionId: existing.id,
          destinationId: body.destinationId,
          expectedReleaseId: body.releaseId,
          actorUserId: c.var.auth.user.localUserId,
        });
        if (isErr(moved)) {
          return publishErrorResponse(c, moved.error);
        }
        await enqueueConfigurationActivity({
          ...sessionActivityActor(c.var.auth.user.localUserId),
          eventType: "ota_distribution_moved",
          organizationId: c.var.auth.organization.localOrganizationId,
          payload: {
            name: existing.name,
            projectId: resolved.project.id,
            resourceId: existing.id,
          },
          targetId: existing.id,
          targetKind: "ota_distribution",
        });
        return c.json(
          {
            distribution: toView(
              moved.value.distribution,
              await extrasFor(moved.value.distribution),
            ),
            receipt: moved.value.receipt,
            previousManifestUrl: moved.value.previousManifestUrl,
            cachePurge: moved.value.cachePurge,
          },
          200,
        );
      })
      // Deletes what a move left behind, once every app reads the new address.
      .delete("/:distributionId/locations/:locationId", validateLocationParams, async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId, locationId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        const deleted = await deleteMovedOtaFiles({ distributionId: existing.id, locationId });
        if (isErr(deleted)) {
          return publishErrorResponse(c, deleted.error);
        }
        return c.json({ distribution: toView(existing, await extrasFor(existing)) }, 200);
      })
      // Tries again to delete files a rotation or revoke could not.
      .post("/:distributionId/cleanup", validateDistributionParams, async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }
        const cleanup = await cleanUpOtaLocations(existing.id);
        return c.json({ distribution: toView(existing, await extrasFor(existing)), cleanup }, 200);
      })
      .post(
        "/:distributionId/release",
        validateDistributionParams,
        validateReleaseBody,
        async (c) => {
          if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
            return projectForbiddenResponse(c);
          }
          const resolved = await requireNativeProject(c);
          if ("error" in resolved) {
            return resolved.error;
          }
          const { distributionId } = c.req.valid("param");
          const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
          if (!existing) {
            return notFoundResponse(c, "distribution_not_found");
          }

          const body = c.req.valid("json");
          const published = await publishOtaDistributionRelease({
            distributionId: existing.id,
            actorUserId: c.var.auth.user.localUserId,
            expectedPreviewId: body.previewId,
            acknowledgeEmptiedLocales: body.acknowledgeEmptiedLocales,
          });
          if (isErr(published)) {
            return publishErrorResponse(c, published.error);
          }
          if (!published.value.alreadyPublished) {
            await enqueueConfigurationActivity({
              ...sessionActivityActor(c.var.auth.user.localUserId),
              eventType: "ota_distribution_released",
              organizationId: c.var.auth.organization.localOrganizationId,
              payload: {
                name: existing.name,
                projectId: resolved.project.id,
                resourceId: existing.id,
              },
              targetId: existing.id,
              targetKind: "ota_distribution",
            });
          }
          return c.json(
            {
              release: published.value.release,
              manifestUrl: published.value.manifestUrl,
              cachePurge: published.value.cachePurge,
              receipt: published.value.receipt,
              alreadyPublished: published.value.alreadyPublished,
            },
            published.value.alreadyPublished ? 200 : 201,
          );
        },
      )
      .post(
        "/:distributionId/rotate",
        validateDistributionParams,
        validateRotateBody,
        async (c) => {
          if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
            return projectForbiddenResponse(c);
          }
          const resolved = await requireNativeProject(c);
          if ("error" in resolved) {
            return resolved.error;
          }
          const { distributionId } = c.req.valid("param");
          const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
          if (!existing) {
            return notFoundResponse(c, "distribution_not_found");
          }

          const rotated = await rotateOtaDistributionHash({
            distributionId: existing.id,
            actorUserId: c.var.auth.user.localUserId,
            expectedHash: c.req.valid("json").expectedHash,
          });
          if (isErr(rotated)) {
            if (rotated.error.code === "live_release_changed") {
              return conflictResponse(
                c,
                "hash_already_rotated",
                "This hash was already rotated. Reload to see the current one.",
              );
            }
            return publishErrorResponse(c, rotated.error);
          }
          await enqueueConfigurationActivity({
            ...sessionActivityActor(c.var.auth.user.localUserId),
            eventType: "ota_distribution_rotated",
            organizationId: c.var.auth.organization.localOrganizationId,
            payload: {
              name: existing.name,
              projectId: resolved.project.id,
              resourceId: existing.id,
            },
            targetId: existing.id,
            targetKind: "ota_distribution",
          });
          return c.json(
            {
              distribution: toView(
                rotated.value.distribution,
                await extrasFor(rotated.value.distribution),
              ),
              previousHash: rotated.value.previousHash,
              cachePurge: rotated.value.cachePurge,
              cleanup: rotated.value.cleanup,
            },
            200,
          );
        },
      )
      .post("/:distributionId/revoke", validateDistributionParams, async (c) => {
        if (!isProjectMutationAllowed(c.var.auth.membership.role)) {
          return projectForbiddenResponse(c);
        }
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }
        const { distributionId } = c.req.valid("param");
        const existing = await loadOwnedDistribution(resolved.project.id, distributionId);
        if (!existing) {
          return notFoundResponse(c, "distribution_not_found");
        }

        const revoked = await revokeOtaDistributionAndPurge({
          distributionId: existing.id,
          actorUserId: c.var.auth.user.localUserId,
        });
        if (isErr(revoked)) {
          return publishErrorResponse(c, revoked.error);
        }
        if (!revoked.value.alreadyRevoked) {
          await enqueueConfigurationActivity({
            ...sessionActivityActor(c.var.auth.user.localUserId),
            eventType: "ota_distribution_revoked",
            organizationId: c.var.auth.organization.localOrganizationId,
            payload: {
              name: existing.name,
              projectId: resolved.project.id,
              resourceId: existing.id,
            },
            targetId: existing.id,
            targetKind: "ota_distribution",
          });
        }
        return c.json(
          {
            distribution: toView(
              revoked.value.distribution,
              await extrasFor(revoked.value.distribution),
            ),
            cachePurge: revoked.value.cachePurge,
            cleanup: revoked.value.cleanup,
          },
          200,
        );
      })
  );
}
