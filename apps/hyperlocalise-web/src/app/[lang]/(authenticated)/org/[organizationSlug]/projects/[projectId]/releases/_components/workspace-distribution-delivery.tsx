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
"use client";

import type { ComponentProps } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import {
  DeliveryLoadState,
  DistributionDelivery,
} from "@/packages/releases/delivering-languages/distribution-delivery";
import { distributionDeliveryMessages as messages } from "@/packages/releases/delivering-languages/distribution-delivery.messages";
import type {
  LocaleChange,
  MappingRule,
} from "@/packages/releases/delivering-languages/language-delivery";
import { LanguageMapping } from "@/packages/releases/delivering-languages/language-mapping";

import {
  deleteMapping,
  deliveryQueryKey,
  saveMapping,
  updateLocale,
  useDeliveryQuery,
} from "./delivery-api";
import { withRefusal, type DistributionsScope } from "./distributions-api";
import { experimentLink, WithDistributionImpact } from "./workspace-distribution-change-dialogs";

type DeliveryProps = {
  scope: DistributionsScope;
  distribution: Distribution;
  canEdit: boolean;
  onChanged: () => Promise<void>;
};

/** Which languages apps may load, with the changes saved as they are made. */
export function WorkspaceDistributionDelivery({
  scope,
  distribution,
  canEdit,
  next,
  renderEditorLink,
  mappingLink,
  onChanged,
}: DeliveryProps &
  Pick<ComponentProps<typeof DistributionDelivery>, "next" | "renderEditorLink" | "mappingLink">) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const query = useDeliveryQuery(scope, distribution.id);
  if (!query.data) {
    return <DeliveryLoadState delivery={query} />;
  }

  async function changeLocale(locale: string, change: LocaleChange) {
    try {
      const { delivery, ...result } = await withRefusal(
        updateLocale(
          { ...scope, distributionId: distribution.id },
          locale,
          change,
          intl.formatMessage(messages.saveFailed),
        ),
      );
      queryClient.setQueryData(deliveryQueryKey(scope, distribution.id), delivery);
      return result;
    } finally {
      // Without an answer the change may have landed.
      void onChanged().catch(() => undefined);
    }
  }

  return (
    <DistributionDelivery
      distributionName={distribution.name}
      delivery={query.data}
      next={next}
      canEdit={canEdit}
      renderEditorLink={renderEditorLink}
      renderWithImpact={(render) => (
        <WithDistributionImpact scope={scope} distributionId={distribution.id}>
          {render}
        </WithDistributionImpact>
      )}
      renderExperimentLink={experimentLink(scope.organizationSlug)}
      mappingLink={mappingLink}
      onChangeLocale={changeLocale}
    />
  );
}

/** The rules that decide which language an app gets, with the changes saved as they are made. */
export function WorkspaceLanguageMapping({
  scope,
  distribution,
  canEdit,
  onOpenSettings,
  onReview,
  onChanged,
}: DeliveryProps & {
  onOpenSettings: () => void;
  onReview: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const query = useDeliveryQuery(scope, distribution.id);
  const param = { ...scope, distributionId: distribution.id };
  if (!query.data) {
    return <DeliveryLoadState delivery={query} />;
  }

  async function save(change: ReturnType<typeof saveMapping>) {
    const delivery = await withRefusal(change);
    queryClient.setQueryData(deliveryQueryKey(scope, distribution.id), delivery);
    void onChanged().catch(() => undefined);
    return delivery;
  }

  return (
    <LanguageMapping
      delivery={query.data}
      canEdit={canEdit}
      onOpenSettings={onOpenSettings}
      onReview={onReview}
      onSaveRule={(rule: MappingRule) =>
        save(saveMapping(param, rule, intl.formatMessage(messages.saveFailed)))
      }
      onRemoveRule={(alias) =>
        save(deleteMapping(param, alias, intl.formatMessage(messages.saveFailed)))
      }
    />
  );
}
