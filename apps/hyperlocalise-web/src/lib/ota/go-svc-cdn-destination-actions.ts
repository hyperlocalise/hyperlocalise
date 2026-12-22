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
import {
  createCdnDestinationBodySchema,
  updateCdnDestinationBodySchema,
} from "./cdn-destination-schema";
import {
  changedFieldNames,
  enqueueConfigurationActivity,
} from "@/lib/activity-log/configuration-events";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { cdnDestinationErrorReply, toCdnDestinationView } from "@/lib/ota/cdn-destination-view";
import {
  createCdnDestination,
  testCdnDestination,
  updateCdnDestination,
  type CdnDestinationWriterError,
} from "@/lib/ota/destinations";
import { isErr } from "@/lib/primitives/result/results";

/**
 * The CDN destination writes go-svc's settings routes hand to this app: only it holds the
 * provider credentials key and the S3 probe. go-svc has already checked the member may change
 * projects; the payload's organizationId and userId come from go-svc, never from the client.
 */
type ActionResult = { status: number; body: Record<string, unknown> };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(status: number, code: string, message?: string, details?: unknown): ActionResult {
  return {
    status,
    body: {
      error: code,
      ...(message !== undefined ? { message } : {}),
      ...(details !== undefined ? { details } : {}),
    },
  };
}

function writerFailure(error: CdnDestinationWriterError): ActionResult {
  const reply = cdnDestinationErrorReply(error);
  return fail(reply.status, reply.code, reply.message, reply.details);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function invalidBody(issues: { path: PropertyKey[]; message: string }[]): ActionResult {
  return fail(
    400,
    "invalid_cdn_destination_payload",
    "Invalid CDN destination",
    issues.length > 0
      ? { issues: issues.map((issue) => ({ path: issue.path, message: issue.message })) }
      : undefined,
  );
}

export async function runGoSvcCdnDestinationAction(
  action: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const organizationId = asString(payload.organizationId);
  const userId = asString(payload.userId);
  if (!organizationId || !userId) {
    return fail(400, "invalid_request_body", "organization and user are required");
  }
  switch (action) {
    case "create_cdn_destination":
      return createDestination(organizationId, userId, payload.body);
    case "update_cdn_destination":
      return updateDestination(
        organizationId,
        userId,
        asString(payload.destinationId),
        payload.body,
      );
    case "test_cdn_destination":
      return testDestination(organizationId, asString(payload.destinationId));
    default:
      return fail(400, "unknown_cdn_destination_action", "Unknown CDN destination action");
  }
}

async function createDestination(
  organizationId: string,
  userId: string,
  rawBody: unknown,
): Promise<ActionResult> {
  const parsed = createCdnDestinationBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return invalidBody(parsed.error.issues);
  }
  const body = parsed.data;
  const created = await createCdnDestination({
    organizationId,
    actorUserId: userId,
    name: body.name,
    bucket: body.bucket,
    region: body.region,
    endpoint: body.endpoint,
    publicBaseUrl: body.publicBaseUrl,
    usePathStyle: body.usePathStyle,
    accessKeyId: body.accessKeyId,
    secretAccessKey: body.secretAccessKey,
    sessionToken: body.sessionToken,
  });
  if (isErr(created)) {
    return writerFailure(created.error);
  }
  await enqueueConfigurationActivity({
    ...sessionActivityActor(userId),
    eventType: "cdn_destination_created",
    organizationId,
    payload: { name: created.value.name, resourceId: created.value.id },
    targetId: created.value.id,
    targetKind: "cdn_destination",
  });
  return { status: 201, body: { result: { destination: toCdnDestinationView(created.value) } } };
}

async function testDestination(
  organizationId: string,
  destinationId: string,
): Promise<ActionResult> {
  if (!uuidPattern.test(destinationId)) {
    return writerFailure({ code: "destination_not_found" });
  }
  const tested = await testCdnDestination({ organizationId, destinationId });
  if (isErr(tested)) {
    return writerFailure(tested.error);
  }
  return { status: 200, body: { result: { destination: toCdnDestinationView(tested.value) } } };
}

async function updateDestination(
  organizationId: string,
  userId: string,
  destinationId: string,
  rawBody: unknown,
): Promise<ActionResult> {
  if (!uuidPattern.test(destinationId)) {
    return writerFailure({ code: "destination_not_found" });
  }
  const parsed = updateCdnDestinationBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return invalidBody(parsed.error.issues);
  }
  const body = parsed.data;
  const updated = await updateCdnDestination({
    organizationId,
    destinationId,
    actorUserId: userId,
    ...body,
  });
  if (isErr(updated)) {
    return writerFailure(updated.error);
  }
  await enqueueConfigurationActivity({
    ...sessionActivityActor(userId),
    eventType: "cdn_destination_updated",
    organizationId,
    payload: {
      changedFields: changedFieldNames(body),
      name: updated.value.name,
      resourceId: destinationId,
    },
    targetId: destinationId,
    targetKind: "cdn_destination",
  });
  return { status: 200, body: { result: { destination: toCdnDestinationView(updated.value) } } };
}
