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
  ArticleIcon,
  BracketsCurlyIcon,
  DatabaseIcon,
  EnvelopeIcon,
  FileIcon,
  FileTextIcon,
  FlowArrowIcon,
  FolderSimpleIcon,
  type Icon,
  LayoutIcon,
  LifebuoyIcon,
  ListBulletsIcon,
  MegaphoneIcon,
  NewspaperIcon,
  PathIcon,
  PuzzlePieceIcon,
  ReceiptIcon,
  StackIcon,
  TextboxIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { NameSummary } from "@/components/ui/name-summary";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import { PropertyMenu, type PropertyMenuGroup } from "@/components/ui/property-menu";
import {
  CONTENT_SYNC_MAX_ITEMS,
  isSameSyncItem,
  SERVICE_SYNC_SETUP,
  type ContentSyncItem,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";
import { Text } from "@/components/ui/typography";
import { serviceName } from "@/packages/projects/tracking-syncs/content-source";
import { OriginIcon } from "@/packages/projects/tracking-syncs/origin-icon";

import type { SyncContentItem, SyncContentLoad } from "../content-sync";
import { projectContentSyncPanelMessages as messages } from "../content-sync-panel.messages";
import type { SyncForm } from "../sync-form";

const ITEM_ICONS = {
  section: ListBulletsIcon,
  page: FileTextIcon,
  database: DatabaseIcon,
  folder: FolderSimpleIcon,
  file: FileIcon,
  collection: StackIcon,
  document_type: FileTextIcon,
  template: LayoutIcon,
  content_block: PuzzlePieceIcon,
  campaign: PathIcon,
  canvas: TreeStructureIcon,
  snippet: BracketsCurlyIcon,
  broadcast: MegaphoneIcon,
  newsletter: NewspaperIcon,
  transactional: ReceiptIcon,
  workflow: FlowArrowIcon,
  email: EnvelopeIcon,
  form: TextboxIcon,
  blog_post: ArticleIcon,
} satisfies Record<ContentSyncItem["kind"], unknown>;

/** What stands above the things of a kind, in the services that have several kinds. */
const KIND_HEADINGS: Partial<Record<ContentSyncItem["kind"], MessageDescriptor>> = {
  page: messages.notionPages,
  database: messages.notionDatabases,
  template: messages.kindTemplates,
  content_block: messages.kindContentBlocks,
  campaign: messages.kindCampaigns,
  canvas: messages.kindCanvases,
  snippet: messages.kindSnippets,
  broadcast: messages.kindBroadcasts,
  newsletter: messages.kindNewsletters,
  transactional: messages.kindTransactional,
  workflow: messages.kindWorkflows,
  email: messages.kindEmails,
  form: messages.kindForms,
  blog_post: messages.kindBlogPosts,
};

type ContainerWords = {
  icon: Icon;
  label: MessageDescriptor;
  placeholder: MessageDescriptor;
  search: MessageDescriptor;
  none: MessageDescriptor;
  required: MessageDescriptor;
};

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
  intercom: {
    icon: StackIcon,
    label: messages.collectionsLabel,
    placeholder: messages.collectionsAll,
    help: messages.intercomCollectionsHelp,
    search: messages.collectionsSearch,
    none: messages.intercomCollectionsNone,
  },
  sanity: {
    icon: FileTextIcon,
    label: messages.documentTypesLabel,
    placeholder: messages.documentTypesPlaceholder,
    help: messages.documentTypesHelp,
    search: messages.documentTypesSearch,
    none: messages.documentTypesNone,
  },
  webflow: {
    icon: StackIcon,
    label: messages.collectionsLabel,
    placeholder: messages.collectionsPlaceholder,
    help: messages.webflowCollectionsHelp,
    search: messages.collectionsSearch,
    none: messages.webflowCollectionsNone,
  },
  storyblok: {
    icon: FolderSimpleIcon,
    label: messages.storyblokFoldersLabel,
    placeholder: messages.storyblokFoldersAll,
    help: messages.storyblokFoldersHelp,
    search: messages.storyblokFoldersSearch,
    none: messages.storyblokFoldersNone,
  },
  braze: {
    icon: EnvelopeIcon,
    label: messages.messagesLabel,
    placeholder: messages.messagesPlaceholder,
    help: messages.brazeMessagesHelp,
    search: messages.messagesSearch,
    none: messages.brazeMessagesNone,
  },
  iterable: {
    icon: EnvelopeIcon,
    label: messages.messagesLabel,
    placeholder: messages.messagesPlaceholder,
    help: messages.iterableMessagesHelp,
    search: messages.messagesSearch,
    none: messages.iterableMessagesNone,
  },
  customer_io: {
    icon: EnvelopeIcon,
    label: messages.messagesLabel,
    placeholder: messages.messagesPlaceholder,
    help: messages.customerIoMessagesHelp,
    search: messages.messagesSearch,
    none: messages.customerIoMessagesNone,
  },
  loops: {
    icon: EnvelopeIcon,
    label: messages.messagesLabel,
    placeholder: messages.loopsMessagesAll,
    help: messages.loopsMessagesHelp,
    search: messages.messagesSearch,
    none: messages.loopsMessagesNone,
  },
  hubspot: {
    icon: EnvelopeIcon,
    label: messages.hubspotContentLabel,
    placeholder: messages.hubspotContentPlaceholder,
    help: messages.hubspotContentHelp,
    search: messages.messagesSearch,
    none: messages.hubspotContentNone,
  },
  mailchimp: {
    icon: EnvelopeIcon,
    label: messages.mailchimpMessagesLabel,
    placeholder: messages.mailchimpMessagesAll,
    help: messages.mailchimpMessagesHelp,
    search: messages.messagesSearch,
    none: messages.mailchimpMessagesNone,
  },
} satisfies Record<ServiceSyncProvider, unknown>;

/** What holds the content of the services where people choose that first. */
const CONTAINERS: Partial<Record<ServiceSyncProvider, ContainerWords>> = {
  intercom: {
    icon: LifebuoyIcon,
    label: messages.helpCenterLabel,
    placeholder: messages.helpCenterPlaceholder,
    search: messages.helpCenterSearch,
    none: messages.helpCenterNone,
    required: messages.helpCenterRequired,
  },
  sanity: {
    icon: DatabaseIcon,
    label: messages.datasetLabel,
    placeholder: messages.datasetPlaceholder,
    search: messages.datasetSearch,
    none: messages.datasetNone,
    required: messages.datasetRequired,
  },
};

const DRAFT_ARTICLES = {
  option: "includeDrafts",
  label: messages.includeDraftsLabel,
  help: messages.includeDraftsHelp,
} as const;
const PUBLISH = {
  option: "publishTranslations",
  label: messages.publishTranslationsLabel,
  help: messages.publishTranslationsHelp,
} as const;

/** The choices a service has beside what to bring in. */
const SWITCHES = {
  zendesk: [DRAFT_ARTICLES, PUBLISH],
  intercom: [DRAFT_ARTICLES],
  sanity: [
    {
      option: "includeDrafts",
      label: messages.draftDocumentsLabel,
      help: messages.draftDocumentsHelp,
    },
  ],
  webflow: [PUBLISH],
  storyblok: [],
  notion: [
    {
      option: "includeSubpages",
      label: messages.includeSubpagesLabel,
      help: messages.includeSubpagesHelp,
    },
  ],
  google_drive: [],
  braze: [],
  iterable: [],
  customer_io: [],
  loops: [],
  hubspot: [],
  mailchimp: [],
} as const satisfies Record<ServiceSyncProvider, unknown>;

/** The first choice of Intercom and Sanity: the Help Center or the dataset that has the content. */
function ContainerOption({
  form,
  words,
  disabled,
  showMissing,
}: {
  form: SyncForm;
  words: ContainerWords;
  disabled: boolean;
  showMissing: boolean;
}) {
  const intl = useIntl();
  const { container } = form.values;
  const listed = form.content.containers ?? [];
  const label = intl.formatMessage(words.label);
  const Icon = words.icon;
  // The one that was saved still shows when the service doesn't list it now.
  const containers: NonNullable<SyncContentLoad["containers"]> =
    container && !listed.some(({ id }) => id === container.id) ? [container, ...listed] : listed;
  const places = [...new Set(containers.map(({ place }) => place))];
  return (
    <OptionRow
      label={label}
      unsaved={form.changed.has("container")}
      error={
        showMissing && form.missing.has("container") ? (
          <FormattedMessage {...words.required} />
        ) : null
      }
    >
      <PropertyMenu
        showCaret
        width="xl"
        name={label}
        icon={<Icon />}
        empty={!container}
        loading={form.content.isLoading && !container && form.canManage}
        value={container ? container.title : <FormattedMessage {...words.placeholder} />}
        disabled={disabled}
        searchPlaceholder={intl.formatMessage(words.search)}
        emptyMessage={intl.formatMessage(words.none)}
        groups={places.map((place) => ({
          id: `containers-${place ?? ""}`,
          heading: place,
          options: containers
            .filter((option) => option.place === place)
            .map((option) => ({
              value: option.id,
              label: option.name ?? option.title,
              keywords: [option.title],
              icon: <Icon />,
              checked: option.id === container?.id,
              onSelect: () => form.chooseContainer(option),
            })),
        }))}
      />
    </OptionRow>
  );
}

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
  const setup = SERVICE_SYNC_SETUP[service];
  const container = CONTAINERS[service];
  const name = { service: serviceName(service) };
  const label = intl.formatMessage(choice.label);
  const connectionLabel = intl.formatMessage(messages.contentfulConnectionLabel);
  const ChoiceIcon = choice.icon;
  const isChosen = (item: ContentSyncItem) =>
    values.items.some((other) => isSameSyncItem(other, item));
  // What was chosen before still shows when the service doesn't list it now.
  const items: SyncContentItem[] = [
    ...values.items.filter((item) => !content.items.some((other) => isSameSyncItem(other, item))),
    ...content.items,
  ];
  const nameOf = (item: SyncContentItem) => item.title || intl.formatMessage(messages.untitledItem);
  const headingOf = (item: SyncContentItem) => {
    const heading = KIND_HEADINGS[item.kind];
    return heading ? intl.formatMessage(heading) : (item.place ?? "");
  };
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
          // Some services number each kind of message on its own.
          value: `${kind}:${id}`,
          label: nameOf(item),
          keywords: item.query ? [id, item.query] : [id],
          description: item.description,
          icon: item.emoji ? <Text>{item.emoji}</Text> : <ItemIcon />,
          checked: isChosen(item),
          onSelect: () =>
            update({
              items: isChosen(item)
                ? values.items.filter((other) => !isSameSyncItem(other, item))
                : [...values.items, { kind, id, title }],
            }),
        };
      }),
  }));

  const problem =
    serviceStatus === "needs_reconnect"
      ? messages.serviceNeedsReconnect
      : serviceStatus === "not_connected" && setup.account === "own"
        ? messages.serviceNotConnected
        : content.isError && !form.isRepositoryMissing
          ? messages.serviceContentFailed
          : null;
  const accountMessage =
    setup.account === "workspace"
      ? null
      : !account || account.isOwn
        ? messages.accountOwn
        : account.name
          ? messages.accountOther
          : messages.accountUnknown;

  return (
    <>
      {container ? (
        <ContainerOption
          form={form}
          words={container}
          disabled={disabled}
          showMissing={showMissing}
        />
      ) : null}
      {setup.account === "workspace" ? (
        <OptionRow
          label={connectionLabel}
          unsaved={form.changed.has("repository")}
          error={
            form.isRepositoryMissing ? (
              <FormattedMessage {...messages.errorServiceConnectionRemoved} />
            ) : form.connectionsFailed ? (
              <FormattedMessage {...messages.loadConnectionsError} />
            ) : showMissing && form.missing.has("repository") ? (
              <FormattedMessage {...messages.serviceConnectionRequired} />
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
        unsaved={form.changed.has("items")}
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
          empty={values.items.length === 0 && setup.needsItems}
          loading={content.isLoading && form.canManage}
          value={
            values.items.length > 0 ? (
              <NameSummary names={values.items.map(nameOf)} />
            ) : (
              <FormattedMessage {...choice.placeholder} />
            )
          }
          disabled={disabled || (setup.hasContainer && !values.container)}
          searchPlaceholder={intl.formatMessage(choice.search)}
          onSearchChange={content.onSearchChange}
          emptyMessage={intl.formatMessage(choice.none)}
          onClear={values.items.length > 0 ? () => update({ items: [] }) : undefined}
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
