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
import { getCdnDestination, listCdnDestinations } from "@/lib/ota/destinations";
import { exportPathFromSourcePath } from "@/lib/ota/export-path";
import { toOtaPublicFormat } from "@/lib/ota/formats";
import {
  loadOtaLiveReleaseReceipt,
  publishOtaDistributionRelease,
  revokeOtaDistributionAndPurge,
  rotateOtaDistributionHash,
  type OtaPublishError,
} from "@/lib/ota/release";
import { prepareOtaRelease } from "@/lib/ota/release-review";
import { hostedOtaPublicBaseUrl, otaManifestUrl } from "@/lib/ota/urls";
import { otaDistributionWriter, type OtaDistributionWriterError } from "@/lib/ota/writer";
import {
  changedFieldNames,
  enqueueConfigurationActivity,
} from "@/lib/activity-log/configuration-events";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { isErr } from "@/lib/primitives/result/results";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";

import {
  createOtaDistributionBodySchema,
  otaDistributionParamsSchema,
  otaDistributionProjectParamsSchema,
  releaseOtaDistributionBodySchema,
  updateOtaDistributionBodySchema,
} from "./ota-distribution.schema";

/** Settings that change what the next release delivers, compared with the live release. */
type OtaUnreleasedChange = "format" | "locales" | "files";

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
};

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
  distribution: Pick<OtaDistribution, "format" | "locales" | "fileIds">,
  latestRelease: Pick<OtaRelease, "status" | "manifest"> | null,
  sourcePathById: ReadonlyMap<string, string>,
): OtaUnreleasedChange[] {
  if (!latestRelease || latestRelease.status !== "success") {
    return [];
  }
  const { manifest } = latestRelease;
  const changes: OtaUnreleasedChange[] = [];
  if (manifest.format !== toOtaPublicFormat(distribution.format)) {
    changes.push("format");
  }
  if (!sameMembers(manifest.languages, distribution.locales)) {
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

async function extrasFor(
  distribution: OtaDistribution,
  latestRelease?: OtaRelease | null,
): Promise<{
  destinationName: string | null;
  publicBaseUrl: string;
  latestRelease: OtaRelease | null;
  sourcePathById: Map<string, string>;
}> {
  const sourcePathById = await loadSourcePaths(distribution.fileIds);
  const latest =
    latestRelease === undefined
      ? ((await loadLatestReleases([distribution.id])).get(distribution.id) ?? null)
      : latestRelease;
  if (!distribution.destinationId) {
    return {
      destinationName: "Hyperlocalise CDN",
      publicBaseUrl: hostedOtaPublicBaseUrl(),
      latestRelease: latest,
      sourcePathById,
    };
  }

  const destination = await getCdnDestination({
    organizationId: distribution.organizationId,
    destinationId: distribution.destinationId,
  });
  return {
    destinationName: destination?.name ?? null,
    publicBaseUrl: destination?.publicBaseUrl ?? hostedOtaPublicBaseUrl(),
    latestRelease: latest,
    sourcePathById,
  };
}

function toView(
  distribution: OtaDistribution,
  extras: {
    destinationName: string | null;
    publicBaseUrl: string;
    latestRelease: OtaRelease | null;
    sourcePathById: ReadonlyMap<string, string>;
  },
): OtaDistributionView {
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
      distribution.revokedAt || extras.latestRelease?.status !== "success"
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
            locales: [...extras.latestRelease.manifest.languages],
            files: [...extras.latestRelease.manifest.files],
          },
        }
      : null,
    unreleasedChanges: unreleasedChangesFor(
      distribution,
      extras.latestRelease,
      extras.sourcePathById,
    ),
  };
}

async function loadLatestReleases(distributionIds: string[]): Promise<Map<string, OtaRelease>> {
  if (distributionIds.length === 0) {
    return new Map();
  }
  const rows = await db
    .select()
    .from(schema.otaReleases)
    .where(inArray(schema.otaReleases.distributionId, distributionIds))
    .orderBy(desc(schema.otaReleases.sequence));

  const latest = new Map<string, OtaRelease>();
  for (const row of rows) {
    if (!latest.has(row.distributionId)) {
      latest.set(row.distributionId, row);
    }
  }
  return latest;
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

export function createOtaDistributionRoutes() {
  return (
    new Hono<{ Variables: AuthVariables }>()
      .use("*", workosAuthMiddleware)
      .get("/", validateProjectParams, async (c) => {
        const resolved = await requireNativeProject(c);
        if ("error" in resolved) {
          return resolved.error;
        }

        const distributions = await db
          .select()
          .from(schema.otaDistributions)
          .where(eq(schema.otaDistributions.projectId, resolved.project.id))
          .orderBy(asc(schema.otaDistributions.createdAt));

        const files = await db
          .select({
            id: schema.repositorySourceFiles.id,
            sourcePath: schema.repositorySourceFiles.sourcePath,
            branchName: schema.repositorySourceFiles.branchName,
          })
          .from(schema.repositorySourceFiles)
          .where(eq(schema.repositorySourceFiles.projectId, resolved.project.id))
          .orderBy(asc(schema.repositorySourceFiles.sourcePath));

        await projectBranchService.ensureDefaultBranch({
          organizationId: resolved.project.organizationId,
          projectId: resolved.project.id,
          createdByUserId: resolved.project.createdByUserId,
        });
        const branches = await projectBranchService.list(resolved.project.id);

        const latestReleases = await loadLatestReleases(distributions.map((row) => row.id));
        const destinations = await listCdnDestinations(resolved.project.organizationId);
        const destinationById = new Map(
          destinations.map((destination) => [destination.id, destination]),
        );
        const hostedBaseUrl = hostedOtaPublicBaseUrl();
        const sourcePathById = new Map(files.map((file) => [file.id, file.sourcePath]));
        const views: OtaDistributionView[] = distributions.map((distribution) => {
          const destination = distribution.destinationId
            ? destinationById.get(distribution.destinationId)
            : undefined;
          return toView(distribution, {
            destinationName:
              destination?.name ?? (distribution.destinationId ? null : "Hyperlocalise CDN"),
            publicBaseUrl: destination?.publicBaseUrl ?? hostedBaseUrl,
            latestRelease: latestReleases.get(distribution.id) ?? null,
            sourcePathById,
          });
        });

        return c.json(
          {
            distributions: views,
            destinations: destinations.map((destination) => ({
              id: destination.id,
              name: destination.name,
              publicBaseUrl: destination.publicBaseUrl,
              validationStatus: destination.validationStatus,
            })),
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
      .post("/:distributionId/rotate", validateDistributionParams, async (c) => {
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
        });
        if (isErr(rotated)) {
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
          },
          200,
        );
      })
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
        return c.json(
          {
            distribution: toView(
              revoked.value.distribution,
              await extrasFor(revoked.value.distribution),
            ),
            cachePurge: revoked.value.cachePurge,
          },
          200,
        );
      })
  );
}
