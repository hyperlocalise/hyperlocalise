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
import {
  DatabaseIcon,
  FileIcon,
  FileTextIcon,
  FolderSimpleIcon,
  ListBulletsIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { NameSummary } from "@/components/ui/name-summary";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import { PropertyMenu, type PropertyMenuGroup } from "@/components/ui/property-menu";
import {
  CONTENT_SYNC_MAX_ITEMS,
  type ContentSyncItem,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";
import { Text } from "@/components/ui/typography";
import { serviceName } from "@/packages/projects/tracking-syncs/content-source";
import { OriginIcon } from "@/packages/projects/tracking-syncs/origin-icon";

import type { SyncContentItem } from "../content-sync";
import { projectContentSyncPanelMessages as messages } from "../content-sync-panel.messages";
import type { SyncForm } from "../sync-form";

const ITEM_ICONS = {
  section: ListBulletsIcon,
  page: FileTextIcon,
  database: DatabaseIcon,
  folder: FolderSimpleIcon,
  file: FileIcon,
} satisfies Record<ContentSyncItem["kind"], unknown>;

/** What people choose in each service, and in which words. */
const CHOICES = {
  zendesk: {
    icon: ListBulletsIcon,
    label: messages.sectionsLabel,
    placeholder: messages.sectionsAll,
    help: messages.sectionsHelp,
    search: messages.sectionsSearch,
    none: messages.sectionsNone,
  },
  notion: {
    icon: FileTextIcon,
    label: messages.notionItemsLabel,
    placeholder: messages.notionItemsPlaceholder,
    help: messages.notionItemsHelp,
    search: messages.notionItemsSearch,
    none: messages.notionItemsNone,
  },
  google_drive: {
    icon: FolderSimpleIcon,
    label: messages.foldersLabel,
    placeholder: messages.foldersPlaceholder,
    help: messages.foldersHelp,
    search: messages.foldersSearch,
    none: messages.foldersNone,
  },
} satisfies Record<ServiceSyncProvider, unknown>;

/** The choices a service has beside what to bring in. */
const SWITCHES = {
  zendesk: [
    {
      option: "includeDrafts",
      label: messages.includeDraftsLabel,
      help: messages.includeDraftsHelp,
    },
    {
      option: "publishTranslations",
      label: messages.publishTranslationsLabel,
      help: messages.publishTranslationsHelp,
    },
  ],
  notion: [
    {
      option: "includeSubpages",
      label: messages.includeSubpagesLabel,
      help: messages.includeSubpagesHelp,
    },
  ],
  google_drive: [],
} as const satisfies Record<ServiceSyncProvider, unknown>;

/** The options of a sync with a connected service: from which account, and what to bring in. */
export function ServiceOptions({
  form,
  service,
  disabled,
  showMissing,
  integrationsLink,
}: {
  form: SyncForm;
  service: ServiceSyncProvider;
  disabled: boolean;
  showMissing: boolean;
  integrationsLink: (children: ReactNode) => ReactElement;
}) {
  const intl = useIntl();
  const { values, content, account, serviceConnections, serviceStatus, update } = form;
  const choice = CHOICES[service];
  const name = { service: serviceName(service) };
  const label = intl.formatMessage(choice.label);
  const connectionLabel = intl.formatMessage(messages.contentfulConnectionLabel);
  const ChoiceIcon = choice.icon;
  const chosen = new Set(values.items.map(({ id }) => id));
  // What was chosen before still shows when the service doesn't list it now.
  const items: SyncContentItem[] = [
    ...values.items.filter(({ id }) => !content.items.some((item) => item.id === id)),
    ...content.items,
  ];
  const nameOf = (item: SyncContentItem) => item.title || intl.formatMessage(messages.untitledItem);
  const headingOf = (item: SyncContentItem) =>
    item.kind === "page"
      ? intl.formatMessage(messages.notionPages)
      : item.kind === "database"
        ? intl.formatMessage(messages.notionDatabases)
        : (item.place ?? "");
  const headings = [...new Set(items.map(headingOf))];
  const groups: PropertyMenuGroup[] = headings.map((heading) => ({
    id: `items-${heading}`,
    heading: heading || undefined,
    options: items
      .filter((item) => headingOf(item) === heading)
      .map((item) => {
        const ItemIcon = ITEM_ICONS[item.kind];
        const { kind, id, title } = item;
        return {
          value: id,
          label: nameOf(item),
          keywords: item.query ? [id, item.query] : [id],
          description: item.description,
          icon: item.emoji ? <Text>{item.emoji}</Text> : <ItemIcon />,
          checked: chosen.has(id),
          onSelect: () =>
            update({
              items: chosen.has(id)
                ? values.items.filter((other) => other.id !== id)
                : [...values.items, { kind, id, title }],
            }),
        };
      }),
  }));

  const problem =
    serviceStatus === "needs_reconnect"
      ? messages.serviceNeedsReconnect
      : serviceStatus === "not_connected" && service !== "zendesk"
        ? messages.serviceNotConnected
        : content.isError && !form.isRepositoryMissing
          ? messages.serviceContentFailed
          : null;
  const accountMessage =
    service === "zendesk"
      ? null
      : !account || account.isOwn
        ? messages.accountOwn
        : account.name
          ? messages.accountOther
          : messages.accountUnknown;

  return (
    <>
      {service === "zendesk" ? (
        <OptionRow
          label={connectionLabel}
          error={
            form.isRepositoryMissing ? (
              <FormattedMessage {...messages.errorZendeskConnectionRemoved} />
            ) : form.connectionsFailed ? (
              <FormattedMessage {...messages.loadConnectionsError} />
            ) : showMissing && form.missing.has("repository") ? (
              <FormattedMessage {...messages.zendeskConnectionRequired} />
            ) : null
          }
        >
          <PropertyMenu
            showCaret
            width="xl"
            name={connectionLabel}
            icon={<OriginIcon origin={service} size="small" />}
            empty={!values.connectionId}
            value={
              values.connectionId ? (
                values.resourceKey
              ) : (
                <FormattedMessage {...messages.contentfulConnectionPlaceholder} />
              )
            }
            disabled={disabled}
            searchPlaceholder={intl.formatMessage(messages.searchContentfulConnections)}
            groups={[
              {
                id: "connections",
                options: serviceConnections.map((connection) => ({
                  value: connection.id,
                  label: connection.name,
                  icon: <OriginIcon origin={service} size="small" />,
                  description: <bdi dir="ltr">{connection.detail}</bdi>,
                  checked: connection.id === values.connectionId,
                  onSelect: () =>
                    form.chooseRepository({
                      connectionId: connection.id,
                      resourceKey: connection.name,
                    }),
                })),
              },
            ]}
          />
        </OptionRow>
      ) : null}
      <OptionRow
        label={label}
        error={
          form.canManage && problem ? (
            <>
              <FormattedMessage {...problem} values={name} />{" "}
              {integrationsLink(<FormattedMessage {...messages.openIntegrations} />)}
            </>
          ) : form.hasTooManyItems ? (
            <FormattedMessage
              {...messages.errorTooManyItems}
              values={{ count: CONTENT_SYNC_MAX_ITEMS }}
            />
          ) : showMissing && form.missing.has("items") ? (
            <FormattedMessage {...messages.errorItemsRequired} />
          ) : null
        }
        help={
          <>
            <FormattedMessage {...choice.help} />
            {accountMessage ? (
              <>
                {" "}
                <FormattedMessage {...accountMessage} values={{ ...name, name: account?.name }} />
              </>
            ) : null}
          </>
        }
      >
        <PropertyMenu
          showCaret
          multiple
          width="xl"
          name={label}
          icon={<ChoiceIcon />}
          empty={chosen.size === 0 && service !== "zendesk"}
          loading={content.isLoading && form.canManage}
          value={
            values.items.length > 0 ? (
              <NameSummary names={values.items.map(nameOf)} />
            ) : (
              <FormattedMessage {...choice.placeholder} />
            )
          }
          disabled={disabled}
          searchPlaceholder={intl.formatMessage(choice.search)}
          onSearchChange={content.onSearchChange}
          emptyMessage={intl.formatMessage(choice.none)}
          onClear={chosen.size > 0 ? () => update({ items: [] }) : undefined}
          groups={groups}
        />
      </OptionRow>
      {SWITCHES[service].length > 0 ? (
        <OptionSection title={<FormattedMessage {...messages.contentSection} />}>
          {SWITCHES[service].map(({ option, label: switchLabel, help }) => (
            <OptionRow key={option} label={<FormattedMessage {...switchLabel} />}>
              <OptionCheckbox
                checked={values[option]}
                disabled={disabled}
                onCheckedChange={(checked) => update({ [option]: checked })}
              >
                <FormattedMessage {...help} />
              </OptionCheckbox>
            </OptionRow>
          ))}
        </OptionSection>
      ) : null}
    </>
  );
}
