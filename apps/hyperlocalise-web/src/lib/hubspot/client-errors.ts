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
/** What a person can do when HubSpot no longer accepts the connection. */
export const HUBSPOT_RECONNECT_MESSAGE =
  "HubSpot did not accept the connection. Reconnect HubSpot in Integrations, then try again.";

/** An answer from HubSpot that is not a success. */
export class HubspotRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HubspotRequestError";
  }
}

/** HubSpot's own client throws errors with the status in `code`. Ours end the message with it. */
function hubspotStatus(error: unknown): number | null {
  if (error instanceof HubspotRequestError) {
    return error.status;
  }
  if (!(error instanceof Error)) {
    return null;
  }
  if ("code" in error && typeof error.code === "number") {
    return error.code;
  }
  const status = /^hubspot_\w+:(\d{3})$/.exec(error.message)?.[1];
  return status ? Number(status) : null;
}

export function isHubspotNotFound(error: unknown): boolean {
  return hubspotStatus(error) === 404;
}

/** Turns an error of a HubSpot call into one that a person can read. Other errors stay as they are. */
export function readableHubspotError(error: unknown): unknown {
  const status = hubspotStatus(error);
  if (status === null || error instanceof HubspotRequestError) {
    return error;
  }
  if (status === 401) {
    return new HubspotRequestError(status, HUBSPOT_RECONNECT_MESSAGE);
  }
  // HubSpot's own client puts the whole answer in the message, headers included.
  const body = error instanceof Error && "body" in error ? error.body : null;
  const reason =
    body && typeof body === "object" && "message" in body && typeof body.message === "string"
      ? `: ${body.message}`
      : "";
  return new HubspotRequestError(status, `HubSpot answered with status ${status}${reason}`);
}
