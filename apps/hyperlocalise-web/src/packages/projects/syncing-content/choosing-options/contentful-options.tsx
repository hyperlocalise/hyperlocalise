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
import type { ReactElement, ReactNode } from "react";
import { ArticleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { NameSummary } from "@/components/ui/name-summary";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { OriginIcon } from "@/packages/projects/tracking-syncs/origin-icon";

import { projectContentSyncPanelMessages as messages } from "../content-sync-panel.messages";
import type { SyncForm } from "../sync-form";

/** What a Contentful sync brings in: from which connection, and which content types. */
export function ContentfulOptions({
  form,
  disabled,
  showMissing,
  integrationsLink,
}: {
  form: SyncForm;
  disabled: boolean;
  showMissing: boolean;
  integrationsLink: (children: ReactNode) => ReactElement;
}) {
  const intl = useIntl();
  const { values, contentTypes, contentfulConnections, update } = form;
  const connectionLabel = intl.formatMessage(messages.contentfulConnectionLabel);
  const contentTypesLabel = intl.formatMessage(messages.contentTypesLabel);
  const chosen = new Set(values.contentTypeIds);
  // A content type that can't be found still shows, by its id, so it can be taken out.
  const removed = values.contentTypeIds.filter(
    (id) => !contentTypes?.some((contentType) => contentType.id === id),
  );
  const options = [...(contentTypes ?? []), ...removed.map((id) => ({ id, name: id }))];
  const isMissing = (field: "repository" | "contentTypes") =>
    showMissing && form.missing.has(field);

  return (
    <>
      <OptionRow
        label={connectionLabel}
        unsaved={form.changed.has("repository")}
        error={
          form.isRepositoryMissing ? (
            <FormattedMessage {...messages.errorContentfulConnectionRemoved} />
          ) : form.connectionsFailed ? (
            <FormattedMessage {...messages.loadConnectionsError} />
          ) : isMissing("repository") ? (
            <FormattedMessage {...messages.contentfulConnectionRequired} />
          ) : null
        }
      >
        <PropertyMenu
          showCaret
          width="xl"
          name={connectionLabel}
          icon={<OriginIcon origin="contentful" size="small" />}
          empty={!values.connectionId}
          value={
            values.resourceKey || <FormattedMessage {...messages.contentfulConnectionPlaceholder} />
          }
          disabled={disabled}
          searchPlaceholder={intl.formatMessage(messages.searchContentfulConnections)}
          groups={[
            {
              id: "connections",
              options: contentfulConnections.map(({ id, name, spaceId, environmentId }) => ({
                value: id,
                label: name,
                keywords: [spaceId, environmentId],
                icon: <OriginIcon origin="contentful" size="small" />,
                description: intl.formatMessage(messages.contentfulSpace, {
                  spaceId,
                  environmentId,
                }),
                checked: id === values.connectionId,
                onSelect: () => form.chooseRepository({ connectionId: id, resourceKey: name }),
              })),
            },
          ]}
        />
      </OptionRow>
      <OptionRow
        label={contentTypesLabel}
        unsaved={form.changed.has("contentTypes")}
        error={
          form.canManage && contentTypes === null && !form.isRepositoryMissing ? (
            <>
              <FormattedMessage {...messages.contentfulUnavailable} />{" "}
              {integrationsLink(<FormattedMessage {...messages.openIntegrations} />)}
            </>
          ) : contentTypes && removed.length > 0 ? (
            <FormattedMessage {...messages.errorContentTypeMissing} />
          ) : isMissing("contentTypes") ? (
            <FormattedMessage {...messages.contentTypesRequired} />
          ) : null
        }
        help={<FormattedMessage {...messages.contentTypesHelp} />}
      >
        <PropertyMenu
          showCaret
          multiple
          width="xl"
          name={contentTypesLabel}
          icon={<ArticleIcon />}
          empty={chosen.size === 0}
          loading={Boolean(values.connectionId) && contentTypes === undefined && form.canManage}
          value={
            chosen.size > 0 ? (
              <NameSummary
                names={options.filter(({ id }) => chosen.has(id)).map(({ name }) => name)}
              />
            ) : (
              <FormattedMessage {...messages.contentTypesPlaceholder} />
            )
          }
          disabled={disabled}
          searchPlaceholder={intl.formatMessage(messages.searchContentTypes)}
          emptyMessage={intl.formatMessage(messages.contentTypesNone)}
          onClear={chosen.size > 0 ? () => update({ contentTypeIds: [] }) : undefined}
          groups={[
            {
              id: "content-types",
              options: options.map(({ id, name }) => ({
                value: id,
                label: name,
                keywords: [id],
                icon: <ArticleIcon />,
                checked: chosen.has(id),
                onSelect: () =>
                  update({
                    contentTypeIds: chosen.has(id)
                      ? values.contentTypeIds.filter((other) => other !== id)
                      : [...values.contentTypeIds, id],
                  }),
              })),
            },
          ]}
        />
      </OptionRow>
    </>
  );
}
