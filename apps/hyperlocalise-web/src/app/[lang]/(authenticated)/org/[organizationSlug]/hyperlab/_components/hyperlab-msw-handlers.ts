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
import { delay, http, HttpResponse } from "msw";

import {
  hyperlabAbExperiment,
  hyperlabAbExperimentDetail,
  hyperlabAssignmentsFixture,
  hyperlabAudiencesFixture,
  hyperlabAudienceUsage,
  hyperlabCheckoutFlag,
  hyperlabDistributionsFixture,
  hyperlabExperimentsFixture,
  hyperlabFlagsFixture,
  hyperlabFlagUsage,
  hyperlabJapanAudience,
  hyperlabKeysFixture,
  hyperlabNoUsage,
  hyperlabPaidAudience,
  hyperlabProductionKey,
  hyperlabThemeConfig,
  hyperlabThemeFlag,
  hyperlabToggleExperiment,
  hyperlabToggleExperimentDetail,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import type {
  HyperlabAssignment,
  HyperlabFlag,
  HyperlabFlagConfig,
} from "@/packages/hyperlab/editing-flags/flag";
import type {
  HyperlabAudienceListItem,
  HyperlabFlagListItem,
} from "@/packages/hyperlab/browsing-library/library-item";
import type { HyperlabClientKey } from "@/packages/hyperlab/managing-keys/key";
import type { HyperlabExperimentListItem } from "@/packages/hyperlab/running-experiments/experiment";
import type { HyperlabUsage } from "@/packages/hyperlab/tracking-usage/usage";

const experimentDetails = {
  [hyperlabAbExperiment.id]: hyperlabAbExperimentDetail,
  [hyperlabToggleExperiment.id]: hyperlabToggleExperimentDetail,
};

const audienceDetails = {
  [hyperlabJapanAudience.id]: { audience: hyperlabJapanAudience, usage: hyperlabAudienceUsage },
  [hyperlabPaidAudience.id]: { audience: hyperlabPaidAudience, usage: hyperlabNoUsage },
};

const flagDetails: Record<
  string,
  { flag: HyperlabFlag; config: HyperlabFlagConfig; usage: HyperlabUsage }
> = {
  [hyperlabCheckoutFlag.id]: {
    flag: hyperlabCheckoutFlag,
    config: { flagId: hyperlabCheckoutFlag.id, value: null },
    usage: hyperlabFlagUsage,
  },
  [hyperlabThemeFlag.id]: {
    flag: hyperlabThemeFlag,
    config: hyperlabThemeConfig,
    usage: hyperlabNoUsage,
  },
};

export function createHyperlabMswHandlers({
  experiments = hyperlabExperimentsFixture,
  audiences = hyperlabAudiencesFixture,
  flags = hyperlabFlagsFixture,
  assignments = hyperlabAssignmentsFixture,
  keys = hyperlabKeysFixture,
  wait,
  errorMessage,
}: {
  experiments?: HyperlabExperimentListItem[];
  audiences?: HyperlabAudienceListItem[];
  flags?: HyperlabFlagListItem[];
  assignments?: HyperlabAssignment[];
  keys?: HyperlabClientKey[];
  wait?: "infinite";
  errorMessage?: string;
} = {}) {
  async function maybeWait() {
    if (wait === "infinite") {
      await delay("infinite");
    }
  }

  function fail() {
    return HttpResponse.json({ message: errorMessage }, { status: 500 });
  }

  return [
    http.get("*/v1/orgs/:organizationSlug/hyperlab/experiments", async () => {
      await maybeWait();
      if (errorMessage) {
        return fail();
      }
      return HttpResponse.json({ experiments });
    }),
    http.get(
      "*/v1/orgs/:organizationSlug/hyperlab/experiments/:experimentId",
      async ({ params }) => {
        await maybeWait();
        if (errorMessage) {
          return fail();
        }
        const detail = experimentDetails[String(params.experimentId)];
        if (!detail) {
          return HttpResponse.json({ message: "experiment_not_found" }, { status: 404 });
        }
        return HttpResponse.json(detail);
      },
    ),
    http.get(
      "*/v1/orgs/:organizationSlug/hyperlab/experiments/:experimentId/readiness",
      async () => {
        await maybeWait();
        return errorMessage
          ? fail()
          : HttpResponse.json({ readiness: { ready: true, issues: [] } });
      },
    ),
    http.get("*/v1/orgs/:organizationSlug/hyperlab/audiences", async () => {
      await maybeWait();
      if (errorMessage) {
        return fail();
      }
      return HttpResponse.json({ audiences });
    }),
    http.get("*/v1/orgs/:organizationSlug/hyperlab/audiences/:audienceId", async ({ params }) => {
      await maybeWait();
      if (errorMessage) {
        return fail();
      }
      const detail = audienceDetails[String(params.audienceId)];
      if (!detail) {
        return HttpResponse.json({ message: "audience_not_found" }, { status: 404 });
      }
      return HttpResponse.json(detail);
    }),
    http.get("*/v1/orgs/:organizationSlug/hyperlab/flags", async () => {
      await maybeWait();
      if (errorMessage) {
        return fail();
      }
      return HttpResponse.json({ flags });
    }),
    http.get("*/v1/orgs/:organizationSlug/hyperlab/flags/:flagId", async ({ params }) => {
      await maybeWait();
      if (errorMessage) {
        return fail();
      }
      const detail = flagDetails[String(params.flagId)];
      if (!detail) {
        return HttpResponse.json({ message: "flag_not_found" }, { status: 404 });
      }
      return HttpResponse.json(detail);
    }),
    http.get("*/v1/orgs/:organizationSlug/hyperlab/assignments", async () => {
      await maybeWait();
      if (errorMessage) {
        return fail();
      }
      return HttpResponse.json({ assignments });
    }),
    http.get("*/v1/orgs/:organizationSlug/hyperlab/keys", async () => {
      await maybeWait();
      if (errorMessage) {
        return fail();
      }
      return HttpResponse.json({ keys });
    }),
    http.get("*/v1/orgs/:organizationSlug/hyperlab/ota-distributions", async () => {
      await maybeWait();
      if (errorMessage) {
        return fail();
      }
      return HttpResponse.json({ distributions: hyperlabDistributionsFixture });
    }),
    http.post("*/v1/orgs/:organizationSlug/hyperlab/experiments", async ({ request }) => {
      const body = (await request.json()) as { name?: string; kind?: "toggle" | "ab" };
      return HttpResponse.json(
        {
          experiment: {
            ...hyperlabToggleExperiment,
            id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            name: body.name || "New experiment",
            kind: body.kind ?? "toggle",
            status: "draft",
          },
        },
        { status: 201 },
      );
    }),
    http.post("*/v1/orgs/:organizationSlug/hyperlab/experiments/:experimentId/variants", () =>
      HttpResponse.json({ variant: hyperlabToggleExperimentDetail.variants[0] }, { status: 201 }),
    ),
    http.post("*/v1/orgs/:organizationSlug/hyperlab/flags", async ({ request }) => {
      const body = (await request.json()) as { key?: string };
      return HttpResponse.json(
        {
          flag: {
            ...hyperlabCheckoutFlag,
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            key: body.key || "new-flag",
          },
        },
        { status: 201 },
      );
    }),
    http.post("*/v1/orgs/:organizationSlug/hyperlab/audiences", async ({ request }) => {
      const body = (await request.json()) as { name?: string };
      return HttpResponse.json(
        {
          audience: {
            ...hyperlabJapanAudience,
            id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            name: body.name || "New audience",
            criterion: null,
          },
        },
        { status: 201 },
      );
    }),
    http.post("*/v1/orgs/:organizationSlug/hyperlab/keys", async ({ request }) => {
      const body = (await request.json()) as { name?: string };
      return HttpResponse.json(
        {
          key: {
            ...hyperlabProductionKey,
            id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
            name: body.name || "New key",
            secret: "hlk_storybook_secret_once",
          },
        },
        { status: 201 },
      );
    }),
  ];
}

export const hyperlabPopulatedMswHandlers = createHyperlabMswHandlers();
export const hyperlabEmptyMswHandlers = createHyperlabMswHandlers({
  experiments: [],
  audiences: [],
  flags: [],
  assignments: [],
  keys: [],
});
export const hyperlabLoadingMswHandlers = createHyperlabMswHandlers({ wait: "infinite" });
export const hyperlabErrorMswHandlers = createHyperlabMswHandlers({
  errorMessage: "The Hyperlab API returned a 500.",
});
