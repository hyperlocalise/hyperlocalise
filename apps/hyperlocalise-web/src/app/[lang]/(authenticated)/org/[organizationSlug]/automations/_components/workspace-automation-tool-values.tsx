"use client";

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

import type { ReactNode } from "react";
import {
  DatabaseIcon,
  FileTextIcon,
  FolderIcon,
  HashIcon,
  LifebuoyIcon,
} from "@phosphor-icons/react";
import { useIntl, type MessageDescriptor } from "react-intl";

import { PadlockIcon } from "@/components/ui/app-icons";
import { parseSlackConversationId } from "@/lib/agents/slack/channel-query";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { resolveGoogleDriveTranslationOutput } from "@/lib/google-drive/translation-filename";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";
import type {
  AutomationToolSettings,
  ConnectedAutomationTool,
} from "@/packages/automations/setting-up-automations/automation-tool";
import {
  ConnectionValue,
  ExistingTranslationsValue,
  LanguagesValue,
  ToolMenu,
  ToolMultiMenu,
  ToolSettingsValue,
} from "@/packages/automations/setting-up-automations/tool-values";

import type { useAutomationConnections } from "./use-automation-connections";
import { applyIntercomHelpCenter, useIntercomContent } from "./use-intercom-tool";
import { useKnowledgeFiles } from "./use-knowledge-files";
import { useSanityContent } from "./use-sanity-tool";
import { useStoryblokContent } from "./use-storyblok-tool";
import { applyWebflowConnection, useWebflowContent } from "./use-webflow-tool";
import { useZendeskContent } from "./use-zendesk-tool";
import { useSlackChannelOptions } from "./visual-workflow-editor/slack-channel-options";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";
import { workspaceAutomationGoogleDriveSettingsMessages as googleDriveMessages } from "./workspace-automation-google-drive-settings.messages";
import { toolValuesMessages as messages } from "./workspace-automation-tool-values.messages";

type ToolValuesProps = {
  automationId?: string;
  connections: ReturnType<typeof useAutomationConnections>["connections"];
  organizationSlug: string;
  settings: AutomationToolSettings;
};

/** Keeps what was chosen earlier in the list, also when the service no longer has it. */
function withChosen(options: { value: string; label: string }[], chosen: readonly string[]) {
  const known = new Set(options.map(({ value }) => value));
  return [
    ...options,
    ...chosen.filter((value) => !known.has(value)).map((value) => ({ value, label: value })),
  ];
}

function IntercomValues({ connections, organizationSlug, settings }: ToolValuesProps) {
  const intl = useIntl();
  const { form, onChange, projectTargetLocales = [] } = settings;
  const { canLoad, canLoadCollections, collectionsQuery, helpCenters, helpCentersQuery } =
    useIntercomContent({
      organizationSlug,
      form,
      intercomConnected: connections.intercomConnected,
    });
  return (
    <>
      <ToolMenu
        required
        name={intl.formatMessage(connectorSettingsMessages.helpCenter)}
        icon={<LifebuoyIcon />}
        value={form.intercomHelpCenterId}
        options={helpCenters.map(({ id, displayName }) => ({
          value: id,
          label: displayName || id,
        }))}
        placeholder={intl.formatMessage(messages.chooseHelpCenter)}
        loading={canLoad && helpCentersQuery.isPending}
        emptyMessage={intl.formatMessage(
          helpCentersQuery.isError
            ? connectorSettingsMessages.helpCentersLoadError
            : messages.noHelpCenters,
        )}
        onChange={(id) => {
          const center = helpCenters.find((entry) => entry.id === id);
          if (center) onChange(applyIntercomHelpCenter(form, center));
        }}
      />
      {form.intercomHelpCenterId ? (
        <ToolMultiMenu
          name={intl.formatMessage(messages.collections)}
          icon={<FolderIcon />}
          values={form.intercomCollectionIds}
          options={withChosen(
            (collectionsQuery.data ?? []).map(({ id, name }) => ({ value: id, label: name })),
            form.intercomCollectionIds,
          )}
          placeholder={intl.formatMessage(messages.allCollections)}
          everything={{
            label: intl.formatMessage(messages.allCollections),
            checked: form.intercomCollectionIds.length === 0,
            onSelect: () => onChange({ ...form, intercomCollectionIds: [] }),
          }}
          loading={canLoadCollections && collectionsQuery.isPending}
          emptyMessage={intl.formatMessage(
            collectionsQuery.isError
              ? connectorSettingsMessages.intercomCollectionsLoadError
              : connectorSettingsMessages.noCollectionsFound,
          )}
          onChange={(intercomCollectionIds) => onChange({ ...form, intercomCollectionIds })}
        />
      ) : null}
      <LanguagesValue locales={projectTargetLocales} />
      <ExistingTranslationsValue
        value={form.intercomExistingTranslationPolicy}
        onChange={(intercomExistingTranslationPolicy) =>
          onChange({ ...form, intercomExistingTranslationPolicy })
        }
      />
    </>
  );
}

function WebflowValues({ connections, organizationSlug, settings }: ToolValuesProps) {
  const intl = useIntl();
  const { form, onChange, projectTargetLocales = [] } = settings;
  const { collections, discoverQuery, isDiscovering, primaryTag } = useWebflowContent({
    organizationSlug,
    form,
    webflowConnected: connections.webflowConnected,
  });
  return (
    <>
      <ConnectionValue
        value={form.webflowConnectionId}
        connections={connections.webflowConnections.map(({ id, displayName }) => ({
          id,
          label: displayName,
        }))}
        onChange={(id) => {
          const connection = connections.webflowConnections.find((entry) => entry.id === id);
          if (connection) onChange(applyWebflowConnection(form, connection, primaryTag));
        }}
      />
      {form.webflowConnectionId ? (
        <ToolMultiMenu
          required
          name={intl.formatMessage(messages.collections)}
          icon={<FolderIcon />}
          values={form.webflowCollectionIds}
          options={withChosen(
            collections.map(({ id, displayName, slug }) => ({
              value: id,
              label: displayName || slug,
            })),
            form.webflowCollectionIds,
          )}
          placeholder={intl.formatMessage(messages.chooseCollections)}
          loading={isDiscovering}
          emptyMessage={intl.formatMessage(
            discoverQuery.isError
              ? connectorSettingsMessages.webflowCollectionsLoadError
              : connectorSettingsMessages.noWebflowCollections,
          )}
          onChange={(webflowCollectionIds) => onChange({ ...form, webflowCollectionIds })}
        />
      ) : null}
      <LanguagesValue locales={projectTargetLocales} />
      <ExistingTranslationsValue
        value={form.webflowExistingTranslationPolicy}
        onChange={(webflowExistingTranslationPolicy) =>
          onChange({ ...form, webflowExistingTranslationPolicy })
        }
      />
    </>
  );
}

function StoryblokValues({ connections, organizationSlug, settings }: ToolValuesProps) {
  const intl = useIntl();
  const { form, onChange, projectTargetLocales = [] } = settings;
  const { discoverQuery, folders, isDiscovering, selectedConnection } = useStoryblokContent({
    organizationSlug,
    form,
    storyblokConnected: connections.storyblokConnected,
    connections: connections.storyblokConnections,
  });
  return (
    <>
      <ConnectionValue
        value={form.storyblokConnectionId}
        connections={connections.storyblokConnections.map(({ id, displayName }) => ({
          id,
          label: displayName,
        }))}
        onChange={(storyblokConnectionId) =>
          onChange({ ...form, storyblokConnectionId, storyblokFolderSlugs: [] })
        }
      />
      {selectedConnection ? (
        <ToolMultiMenu
          name={intl.formatMessage(messages.folders)}
          icon={<FolderIcon />}
          values={form.storyblokFolderSlugs}
          options={withChosen(
            folders.map(({ fullSlug, name }) => ({
              value: fullSlug,
              label: name,
              description: fullSlug,
            })),
            form.storyblokFolderSlugs,
          )}
          placeholder={intl.formatMessage(messages.allFolders)}
          everything={{
            label: intl.formatMessage(messages.allFolders),
            checked: form.storyblokFolderSlugs.length === 0,
            onSelect: () => onChange({ ...form, storyblokFolderSlugs: [] }),
          }}
          loading={isDiscovering}
          emptyMessage={intl.formatMessage(
            discoverQuery.isError
              ? connectorSettingsMessages.storyblokSpaceLoadError
              : connectorSettingsMessages.noFolders,
          )}
          onChange={(storyblokFolderSlugs) => onChange({ ...form, storyblokFolderSlugs })}
        />
      ) : null}
      <LanguagesValue locales={projectTargetLocales} />
      <ExistingTranslationsValue
        value={form.storyblokExistingTranslationPolicy}
        onChange={(storyblokExistingTranslationPolicy) =>
          onChange({ ...form, storyblokExistingTranslationPolicy })
        }
      />
    </>
  );
}

function ZendeskValues({ connections, organizationSlug, settings }: ToolValuesProps) {
  const intl = useIntl();
  const { form, onChange, projectTargetLocales = [] } = settings;
  const { helpCenter, helpCenterQuery, selectedConnection } = useZendeskContent({
    organizationSlug,
    form,
    connections: connections.zendeskConnections,
  });
  return (
    <>
      <ConnectionValue
        value={form.zendeskConnectionId}
        connections={connections.zendeskConnections.map(({ id, displayName }) => ({
          id,
          label: displayName,
        }))}
        onChange={(zendeskConnectionId) =>
          onChange({ ...form, zendeskConnectionId, zendeskSectionIds: [] })
        }
      />
      {selectedConnection ? (
        <ToolMultiMenu
          name={intl.formatMessage(messages.sections)}
          icon={<FolderIcon />}
          values={form.zendeskSectionIds}
          options={withChosen(
            (helpCenter?.sections ?? []).map(({ id, name, categoryName }) => ({
              value: id,
              label: name,
              description: categoryName ?? undefined,
            })),
            form.zendeskSectionIds,
          )}
          placeholder={intl.formatMessage(messages.allSections)}
          everything={{
            label: intl.formatMessage(messages.allSections),
            checked: form.zendeskSectionIds.length === 0,
            onSelect: () => onChange({ ...form, zendeskSectionIds: [] }),
          }}
          loading={helpCenterQuery.isPending}
          emptyMessage={intl.formatMessage(
            helpCenterQuery.isError
              ? connectorSettingsMessages.zendeskLoadError
              : connectorSettingsMessages.noZendeskSections,
          )}
          onChange={(zendeskSectionIds) => onChange({ ...form, zendeskSectionIds })}
        />
      ) : null}
      <LanguagesValue locales={projectTargetLocales} />
      <ExistingTranslationsValue
        value={form.zendeskExistingTranslationPolicy}
        onChange={(zendeskExistingTranslationPolicy) =>
          onChange({ ...form, zendeskExistingTranslationPolicy })
        }
      />
    </>
  );
}

function SanityValues({ connections, organizationSlug, settings }: ToolValuesProps) {
  const intl = useIntl();
  const { form, onChange, projectSourceLocale, projectTargetLocales = [] } = settings;
  const { selectedProject, translatableDocumentTypes } = useSanityContent({
    organizationSlug,
    form,
    sanityConnected: connections.sanityConnected,
    projectSourceLocale,
  });
  const hasDataset = Boolean(form.sanityProjectId && form.sanityDataset);
  const types = form.sanityDocumentTypes;
  const first = translatableDocumentTypes.find(({ name }) => name === types[0])?.title ?? types[0];
  return (
    <>
      <ToolSettingsValue
        name={intl.formatMessage(messages.dataset)}
        icon={<DatabaseIcon />}
        missing={!hasDataset}
      >
        {hasDataset
          ? `${selectedProject?.displayName ?? form.sanityProjectId} / ${form.sanityDataset}`
          : intl.formatMessage(messages.chooseDataset)}
      </ToolSettingsValue>
      {hasDataset ? (
        <ToolSettingsValue
          name={intl.formatMessage(messages.documentTypes)}
          icon={<FileTextIcon />}
          missing={types.length === 0}
        >
          {types.length === 0
            ? intl.formatMessage(messages.chooseDocumentTypes)
            : types.length > 1
              ? `${first} +${intl.formatNumber(types.length - 1)}`
              : first}
        </ToolSettingsValue>
      ) : null}
      <LanguagesValue locales={projectTargetLocales} />
      <ExistingTranslationsValue
        value={form.sanityExistingTranslationPolicy}
        onChange={(sanityExistingTranslationPolicy) =>
          onChange({ ...form, sanityExistingTranslationPolicy })
        }
      />
    </>
  );
}

function SlackValues({ organizationSlug, settings: { form, onChange } }: ToolValuesProps) {
  const intl = useIntl();
  const channels = useSlackChannelOptions(organizationSlug);
  return (
    <ToolMenu
      required
      name={intl.formatMessage(messages.channel)}
      icon={<HashIcon />}
      value={form.slackChannelId}
      options={(channels.data ?? []).map(({ id, name, isPrivate }) => ({
        value: id,
        label: name.replace(/^#+/, ""),
        icon: isPrivate ? <PadlockIcon /> : undefined,
        keywords: [id],
      }))}
      placeholder={intl.formatMessage(messages.chooseChannel)}
      loading={channels.isPending}
      emptyMessage={intl.formatMessage(messages.noChannels)}
      optionFromSearch={(query) => {
        const id = parseSlackConversationId(query.trim());
        if (!id || channels.data?.some((channel) => channel.id === id)) return null;
        return {
          value: id,
          label: intl.formatMessage(messages.useChannelId, { id }),
          icon: <HashIcon />,
          onSelect: () => onChange({ ...form, slackChannelId: id }),
        };
      }}
      onChange={(slackChannelId) => onChange({ ...form, slackChannelId })}
    />
  );
}

function KnowledgeFilesValues({ automationId, organizationSlug }: ToolValuesProps) {
  const intl = useIntl();
  const files = useKnowledgeFiles(organizationSlug, automationId);
  const count = files.data?.length ?? 0;
  return (
    <ToolSettingsValue name={intl.formatMessage(messages.knowledgeFiles)} icon={<FileTextIcon />}>
      {count > 0
        ? intl.formatMessage(messages.fileCount, { count })
        : intl.formatMessage(messages.addFiles)}
    </ToolSettingsValue>
  );
}

/** How much a tool translates. The trees to choose from are in its settings. */
function ContentValue({
  count,
  everything,
  choose = messages.chooseContent,
}: {
  count: number;
  /** What no choice means. Left out when the tool needs one. */
  everything?: MessageDescriptor;
  choose?: MessageDescriptor;
}) {
  const intl = useIntl();
  return (
    <ToolSettingsValue
      name={intl.formatMessage(messages.content)}
      icon={<FileTextIcon />}
      missing={count === 0 && !everything}
    >
      {count > 0
        ? intl.formatMessage(messages.chosen, { count })
        : intl.formatMessage(everything ?? choose)}
    </ToolSettingsValue>
  );
}

/** What stands in the row of a tool that has its choices from a connected service. */
export function WorkspaceAutomationToolValues({
  tool,
  ...props
}: ToolValuesProps & { tool: ConnectedAutomationTool }): ReactNode {
  const intl = useIntl();
  const { form, onChange, projectTargetLocales = [] } = props.settings;
  const languages = <LanguagesValue locales={projectTargetLocales} />;

  switch (tool) {
    case "knowledge_files":
      return <KnowledgeFilesValues {...props} />;
    case "slack":
      return <SlackValues {...props} />;
    case "intercom":
      return <IntercomValues {...props} />;
    case "sanity":
      return <SanityValues {...props} />;
    case "webflow":
      return <WebflowValues {...props} />;
    case "storyblok":
      return <StoryblokValues {...props} />;
    case "zendesk":
      return <ZendeskValues {...props} />;
    case "google_drive":
      return (
        <>
          <ContentValue
            count={form.googleDriveFolderIds.length + form.googleDriveFileIds.length}
            choose={messages.chooseFiles}
          />
          {languages}
          <ToolSettingsValue
            name={intl.formatMessage(googleDriveMessages.translationOutputLabel)}
            icon={<FolderIcon />}
          >
            {intl.formatMessage(
              googleDriveMessages[
                resolveGoogleDriveTranslationOutput(form.googleDriveTranslationOutput)
              ],
            )}
          </ToolSettingsValue>
        </>
      );
    case "notion":
      return (
        <>
          <ContentValue count={form.notionSources.length} />
          {languages}
          <ToolSettingsValue
            name={intl.formatMessage(choosingContentMessages.existingTranslations)}
          >
            {intl.formatMessage(
              form.notionOverwriteRemoteChanges ? messages.replacesChanges : messages.keepsChanges,
            )}
          </ToolSettingsValue>
        </>
      );
    case "braze":
      return (
        <>
          <ContentValue
            count={form.brazeTemplateIds.length + form.brazeContentBlockIds.length}
            everything={messages.allContent}
          />
          {languages}
          <ExistingTranslationsValue
            value={form.brazeExistingTranslationPolicy}
            onChange={(brazeExistingTranslationPolicy) =>
              onChange({ ...form, brazeExistingTranslationPolicy })
            }
          />
        </>
      );
    case "braze_campaigns":
      return (
        <>
          <ContentValue
            count={form.brazeCampaignIds.length + form.brazeCanvasIds.length}
            everything={messages.allDrafts}
          />
          {languages}
          <ExistingTranslationsValue
            value={form.brazeExistingTranslationPolicy}
            onChange={(brazeExistingTranslationPolicy) =>
              onChange({ ...form, brazeExistingTranslationPolicy })
            }
          />
        </>
      );
    case "customer_io":
      return (
        <>
          <ContentValue
            count={
              form.customerIoBroadcastIds.length +
              form.customerIoCampaignIds.length +
              form.customerIoNewsletterIds.length +
              form.customerIoTransactionalMessageIds.length
            }
            everything={messages.allContent}
          />
          {languages}
          <ExistingTranslationsValue
            value={form.customerIoExistingTranslationPolicy}
            onChange={(customerIoExistingTranslationPolicy) =>
              onChange({ ...form, customerIoExistingTranslationPolicy })
            }
          />
        </>
      );
    case "iterable":
      return (
        <>
          <ContentValue
            count={form.iterableTemplateIds.length + form.iterableSnippetIds.length}
            everything={messages.allContent}
          />
          {languages}
          <ExistingTranslationsValue
            value={form.iterableExistingTranslationPolicy}
            onChange={(iterableExistingTranslationPolicy) =>
              onChange({ ...form, iterableExistingTranslationPolicy })
            }
          />
        </>
      );
    case "hubspot":
      return (
        <>
          <ContentValue
            count={
              form.hubspotEmailIds.length +
              form.hubspotFormIds.length +
              form.hubspotBlogPostIds.length +
              form.hubspotLandingPageIds.length +
              form.hubspotWebsitePageIds.length +
              form.hubspotMessageTemplateIds.length
            }
          />
          {languages}
          <ExistingTranslationsValue
            value={form.hubspotExistingTranslationPolicy}
            onChange={(hubspotExistingTranslationPolicy) =>
              onChange({ ...form, hubspotExistingTranslationPolicy })
            }
          />
        </>
      );
    case "mailchimp":
      return (
        <>
          <ContentValue
            count={form.mailchimpCampaignIds.length + form.mailchimpTemplateIds.length}
            everything={messages.allContent}
          />
          {languages}
          <ExistingTranslationsValue
            value={form.mailchimpExistingTranslationPolicy}
            onChange={(mailchimpExistingTranslationPolicy) =>
              onChange({ ...form, mailchimpExistingTranslationPolicy })
            }
          />
        </>
      );
    default:
      return assertNever(tool);
  }
}
