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
import type { HyperlabGoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { ExperimentChanges } from "@/packages/hyperlab/editing-experiments/experiment-changes";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabVariant } from "@/packages/hyperlab/running-experiments/experiment";

import { readHyperlabJson } from "./hyperlab-api";

/** Sends the changes of one experiment. A refused one rejects with a `HyperlabRequestError`. */
export function createExperimentChanges(
  client: HyperlabGoSvcClient,
  organizationSlug: string,
  experimentId: string,
): ExperimentChanges {
  const experiment = client.experiments[":experimentId"];
  const param = { organizationSlug, experimentId };
  return {
    update: async (json) => readHyperlabJson(await experiment.$put({ param, json }), ""),
    remove: async () => expectOk(await experiment.$delete({ param })),
    addVariant: async (json) => {
      const response = await experiment.variants.$post({ param, json });
      return (await readHyperlabJson<{ variant: HyperlabVariant }>(response, "")).variant;
    },
    updateVariant: async (variantId, json) =>
      readHyperlabJson(
        await client.variants[":variantId"].$put({ param: { organizationSlug, variantId }, json }),
        "",
      ),
    removeVariant: async (variantId) =>
      expectOk(
        await client.variants[":variantId"].$delete({ param: { organizationSlug, variantId } }),
      ),
    setPack: async (variantId, distributionId) =>
      expectOk(
        await client.variants[":variantId"].ota.$put({
          param: { organizationSlug, variantId },
          json: { distributionId },
        }),
      ),
    shareTraffic: async (rollouts) =>
      readHyperlabJson(await experiment.rollouts.$put({ param, json: { rollouts } }), ""),
    createFlag: async (key) => {
      const response = await client.flags.$post({
        param: { organizationSlug },
        json: { key, kind: "experiment" },
      });
      return (await readHyperlabJson<{ flag: HyperlabFlag }>(response, "")).flag;
    },
    addFlag: async (json) =>
      readHyperlabJson(await client.assignments.$post({ param: { organizationSlug }, json }), ""),
    updateFlag: async (assignmentId, json) =>
      expectOk(
        await client.assignments[":assignmentId"].$put({
          param: { organizationSlug, assignmentId },
          json,
        }),
      ),
    removeFlag: async (assignmentId) =>
      expectOk(
        await client.assignments[":assignmentId"].$delete({
          param: { organizationSlug, assignmentId },
        }),
      ),
  };
}

/** For answers without a body, which only matter when they refuse. */
async function expectOk(response: Response) {
  if (!response.ok) {
    await readHyperlabJson(response, "");
  }
}
