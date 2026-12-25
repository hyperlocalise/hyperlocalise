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
import { IntercomError } from "intercom-client";

import {
  createIntercomArticlesClient,
  type IntercomHelpCenterSummary,
  listIntercomCollectionsForHelpCenter,
  listIntercomHelpCenters,
} from "./articles-api";
import { INTERCOM_REST_ENDPOINTS, type IntercomRestEndpoint } from "./constants";

/** Finds a Help Center in the region that knows the token, or null when it is gone. */
export async function loadIntercomHelpCenter(input: {
  accessToken: string;
  helpCenterId: string;
}): Promise<{ restEndpoint: IntercomRestEndpoint; helpCenter: IntercomHelpCenterSummary } | null> {
  let refusal: unknown = null;
  for (const restEndpoint of INTERCOM_REST_ENDPOINTS) {
    const client = createIntercomArticlesClient({ accessToken: input.accessToken, restEndpoint });
    try {
      const helpCenter = (await listIntercomHelpCenters(client)).find(
        ({ id }) => id === input.helpCenterId,
      );
      if (!helpCenter) {
        return null;
      }
      if (helpCenter.locales.length > 0) {
        return { restEndpoint, helpCenter };
      }
      const collections = await listIntercomCollectionsForHelpCenter({
        client,
        helpCenterId: helpCenter.id,
      });
      const locales = [...new Set(collections.flatMap((collection) => collection.locales))];
      return { restEndpoint, helpCenter: { ...helpCenter, locales } };
    } catch (error) {
      // A token only works in its own region.
      if (!(error instanceof IntercomError && [401, 403].includes(error.statusCode ?? 0))) {
        throw error;
      }
      refusal = error;
    }
  }
  throw refusal;
}
