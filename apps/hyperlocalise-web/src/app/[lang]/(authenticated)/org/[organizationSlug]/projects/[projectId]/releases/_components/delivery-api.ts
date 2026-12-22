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
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { OtaDelivery } from "@/lib/ota/delivery";

import { distributionDeliveryMessages as messages } from "./distribution-delivery.messages";
import {
  distributionsApi,
  requireOk,
  type CachePurge,
  type DistributionsScope,
} from "./distributions-api";

export function deliveryQueryKey(scope: DistributionsScope, distributionId?: string) {
  const key = ["ota-distribution-delivery", scope.organizationSlug, scope.projectId];
  return distributionId === undefined ? key : [...key, distributionId];
}

export function useDeliveryQuery(scope: DistributionsScope, distributionId: string) {
  const intl = useIntl();
  return useQuery({
    queryKey: deliveryQueryKey(scope, distributionId),
    queryFn: async (): Promise<OtaDelivery> => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].delivery.$get({
          param: { ...scope, distributionId },
        }),
        intl.formatMessage(messages.loadFailed),
      );
      return ((await response.json()) as { delivery: OtaDelivery }).delivery;
    },
  });
}

export type LocaleChangeResult = {
  delivery: OtaDelivery;
  /** False when the locale is not live yet, so the change waits for the next release. */
  appliedToLiveRelease: boolean;
  cachePurge: CachePurge;
};

export async function updateLocale(
  scope: DistributionsScope & { distributionId: string },
  locale: string,
  change: { enabled: boolean } | { displayName: string | null },
  fallback: string,
): Promise<LocaleChangeResult> {
  const response = await requireOk(
    await distributionsApi()[":distributionId"].locales[":locale"].$patch({
      param: { ...scope, locale },
      json: change,
    }),
    fallback,
  );
  return (await response.json()) as LocaleChangeResult;
}

export async function saveMapping(
  scope: DistributionsScope & { distributionId: string },
  rule: { alias: string; target: string; replaces?: string },
  fallback: string,
): Promise<OtaDelivery> {
  const response = await requireOk(
    await distributionsApi()[":distributionId"]["language-mapping"].$post({
      param: scope,
      json: rule,
    }),
    fallback,
  );
  return ((await response.json()) as { delivery: OtaDelivery }).delivery;
}

export async function deleteMapping(
  scope: DistributionsScope & { distributionId: string },
  alias: string,
  fallback: string,
): Promise<OtaDelivery> {
  const response = await requireOk(
    await distributionsApi()[":distributionId"]["language-mapping"][":alias"].$delete({
      param: { ...scope, alias },
    }),
    fallback,
  );
  return ((await response.json()) as { delivery: OtaDelivery }).delivery;
}
