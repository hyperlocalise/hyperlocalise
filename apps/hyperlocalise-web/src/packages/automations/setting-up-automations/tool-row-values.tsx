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
  FolderIcon,
  GearIcon,
  GitBranchIcon,
  PaperPlaneRightIcon,
  UserIcon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Text } from "@/components/ui/typography";
import {
  formatRepositoryOptionLabel,
  selectedRepositoryLabel,
} from "@/packages/automations/choosing-triggers/github-repository";

import type { AutomationConnections } from "./automation-connections";
import { automationEditorMessages as editorMessages } from "./automation-editor.messages";
import type {
  AutomationToolId,
  AutomationToolSettings,
  ConnectedAutomationTool,
} from "./automation-tool";
import {
  usableConnections,
  usableMcpServers,
  type AutomationToolDefinition,
} from "./automation-tools";
import { automationToolsMessages as messages } from "./automation-tools.messages";
import { ContentfulConnectionValue, ContentfulLanguagesValue } from "./contentful-settings";
import { collectCrowdinProjects } from "./crowdin-projects";
import { withBitbucketRepository, withGitlabRepository } from "./tool-defaults";
import {
  ConnectionValue,
  LanguagesMenu,
  ToolMenu,
  ToolMultiMenu,
  ToolNote,
  ToolSettingsValue,
} from "./tool-values";

/** The tools that need nothing loaded besides what the workspace has connected. */
export type LocalAutomationTool = Exclude<AutomationToolId, ConnectedAutomationTool>;

type ValuesProps = { connections: AutomationConnections; settings: AutomationToolSettings };

function GithubRepositoryValue({ connections, settings: { form, onChange } }: ValuesProps) {
  const intl = useIntl();
  const { repositories } = connections;
  return (
    <ToolMenu
      required
      name={intl.formatMessage(messages.repository)}
      icon={<GitBranchIcon />}
      width="xl"
      value={form.githubInstallationRepositoryId}
      label={selectedRepositoryLabel(intl, form.githubInstallationRepositoryId, repositories)}
      options={repositories.map((repository) => ({
        value: repository.id,
        label: formatRepositoryOptionLabel(intl, repository),
      }))}
      placeholder={intl.formatMessage(messages.chooseRepository)}
      emptyMessage={intl.formatMessage(messages.noRepositories)}
      onChange={(githubInstallationRepositoryId) =>
        onChange({ ...form, githubInstallationRepositoryId, repositoryTargetKind: "github" })
      }
    />
  );
}

const WORKFLOWS = [
  { value: "pushSourceEnabled", label: editorMessages.pushSource },
  { value: "pullTranslationsEnabled", label: editorMessages.pullTranslations },
  { value: "validationEnabled", label: editorMessages.validation },
] as const;

function GithubWorkflowsValue({ settings: { form, onChange } }: Pick<ValuesProps, "settings">) {
  const intl = useIntl();
  const on = WORKFLOWS.filter(({ value }) => form[value]);
  return (
    <ToolMultiMenu
      required
      name={intl.formatMessage(messages.workflows)}
      values={on.map(({ value }) => value)}
      summary={intl.formatList(
        on.map(({ label }) => intl.formatMessage(label)),
        { type: "unit" },
      )}
      options={WORKFLOWS.map(({ value, label }) => ({ value, label: intl.formatMessage(label) }))}
      placeholder={intl.formatMessage(messages.chooseWorkflows)}
      onChange={(values) =>
        onChange({
          ...form,
          pushSourceEnabled: values.includes("pushSourceEnabled"),
          pullTranslationsEnabled: values.includes("pullTranslationsEnabled"),
          validationEnabled: values.includes("validationEnabled"),
        })
      }
    />
  );
}

function ContentfulValues({ connections, settings }: ValuesProps) {
  const intl = useIntl();
  const { form } = settings;
  const options = [
    ...(form.contentfulRunQa ? [editorMessages.runQa] : []),
    ...(form.contentfulWriteDrafts ? [editorMessages.writeDrafts] : []),
    ...(form.contentfulOverwriteDraftLocales ? [editorMessages.overwriteTargets] : []),
  ];
  return (
    <>
      <ContentfulConnectionValue
        connections={connections.contentfulConnections}
        settings={settings}
      />
      <ContentfulLanguagesValue settings={settings} />
      {form.triggerMode === "scheduled" && !form.contentfulEntryId ? (
        <ToolSettingsValue missing name={intl.formatMessage(editorMessages.entryIdLabel)}>
          {intl.formatMessage(messages.addEntry)}
        </ToolSettingsValue>
      ) : null}
      <ToolSettingsValue name={intl.formatMessage(messages.options)} icon={<GearIcon />}>
        {options.length > 0
          ? intl.formatList(
              options.map((option) => intl.formatMessage(option)),
              { type: "unit" },
            )
          : intl.formatMessage(messages.noOptions)}
      </ToolSettingsValue>
    </>
  );
}

function EmailValues({ settings: { form, onChange } }: Pick<ValuesProps, "settings">) {
  const intl = useIntl();
  const recipients = form.emailRecipients;
  const shown = intl.formatList(recipients.slice(0, 2), { type: "unit" });
  const provider = (value: "resend" | "sendgrid") =>
    intl.formatMessage(messages.viaProvider, {
      provider: intl.formatMessage(
        value === "sendgrid"
          ? editorMessages.emailProviderSendgrid
          : editorMessages.emailProviderResend,
      ),
    });
  return (
    <>
      <ToolSettingsValue
        name={intl.formatMessage(messages.recipients)}
        icon={<UserIcon />}
        missing={recipients.length === 0}
      >
        {recipients.length === 0
          ? intl.formatMessage(messages.addRecipients)
          : recipients.length > 2
            ? intl.formatMessage(messages.moreRecipients, {
                first: shown,
                count: recipients.length - 2,
              })
            : shown}
      </ToolSettingsValue>
      {form.emailFrom.trim() ? null : (
        <ToolSettingsValue missing name={intl.formatMessage(editorMessages.emailFromLabel)}>
          {intl.formatMessage(messages.addSender)}
        </ToolSettingsValue>
      )}
      <ToolMenu
        name={intl.formatMessage(editorMessages.emailProviderLabel)}
        icon={<PaperPlaneRightIcon />}
        value={form.emailProvider}
        options={[
          { value: "resend", label: provider("resend") },
          { value: "sendgrid", label: provider("sendgrid") },
        ]}
        placeholder={intl.formatMessage(editorMessages.emailProviderLabel)}
        onChange={(emailProvider) => onChange({ ...form, emailProvider })}
      />
    </>
  );
}

const SEARCH_PROVIDERS = [
  { value: "auto", label: editorMessages.webSearchProviderAuto },
  { value: "perplexity", label: editorMessages.webSearchProviderPerplexity },
  { value: "exa", label: editorMessages.webSearchProviderExa },
] as const;

/** What stands in the row of a tool that loads nothing of its own. */
export function ToolRowValues({
  tool,
  connections,
  settings,
}: ValuesProps & { tool: AutomationToolDefinition & { id: LocalAutomationTool } }): ReactNode {
  const intl = useIntl();
  const { form, onChange, projectTargetLocales = [] } = settings;
  const connectionsOf = (list: readonly { id: string; displayName: string }[]) =>
    list.map(({ id, displayName }) => ({ id, label: displayName }));

  switch (tool.id) {
    case "github":
      return <GithubRepositoryValue connections={connections} settings={settings} />;
    case "github_sync":
      return (
        <>
          <GithubRepositoryValue connections={connections} settings={settings} />
          <GithubWorkflowsValue settings={settings} />
        </>
      );
    case "github_comment":
      // It comments where the GitHub tool works, which has the repository in its own row.
      return form.githubEnabled ? (
        <ToolNote>{intl.formatMessage(tool.description)}</ToolNote>
      ) : (
        <GithubRepositoryValue connections={connections} settings={settings} />
      );
    case "gitlab":
      return (
        <ToolMenu
          required
          name={intl.formatMessage(messages.project)}
          icon={<GitBranchIcon />}
          width="xl"
          value={form.gitlabPathWithNamespace}
          options={connections.gitlabProjects.map(({ pathWithNamespace }) => ({
            value: pathWithNamespace,
            label: pathWithNamespace,
          }))}
          placeholder={intl.formatMessage(messages.chooseProject)}
          emptyMessage={intl.formatMessage(
            connections.gitlabProjectsFailed
              ? editorMessages.gitlabProjectsLoadFailed
              : editorMessages.noProjectsFound,
          )}
          onChange={(pathWithNamespace) =>
            onChange(withGitlabRepository(form, { pathWithNamespace }))
          }
        />
      );
    case "bitbucket":
      return (
        <ToolMenu
          required
          name={intl.formatMessage(messages.repository)}
          icon={<GitBranchIcon />}
          width="xl"
          value={form.bitbucketRepositoryFullName}
          options={connections.bitbucketRepositories.map(({ fullName }) => ({
            value: fullName,
            label: fullName,
          }))}
          placeholder={intl.formatMessage(messages.chooseRepository)}
          emptyMessage={intl.formatMessage(
            connections.bitbucketRepositoriesFailed
              ? editorMessages.bitbucketRepositoriesLoadFailed
              : editorMessages.noBitbucketRepositories,
          )}
          onChange={(fullName) => onChange(withBitbucketRepository(form, { fullName }))}
        />
      );
    case "crowdin":
      return (
        <ToolMenu
          required
          name={intl.formatMessage(messages.project)}
          icon={<FolderIcon />}
          width="xl"
          value={form.crowdinProjectId}
          options={collectCrowdinProjects(
            connections.projects,
            connections.crowdinLiveProjects,
          ).map(({ id, name }) => ({ value: id, label: name }))}
          placeholder={intl.formatMessage(messages.chooseProject)}
          emptyMessage={intl.formatMessage(editorMessages.noProjectsFound)}
          onChange={(crowdinProjectId) => onChange({ ...form, crowdinProjectId })}
        />
      );
    case "contentful":
      return <ContentfulValues connections={connections} settings={settings} />;
    case "email":
      return <EmailValues settings={settings} />;
    case "create_job":
      return (
        <LanguagesMenu
          values={form.createNativeTmsJobTargetLocales}
          locales={projectTargetLocales}
          emptyMessage={intl.formatMessage(editorMessages.chooseProjectForTargetLocales)}
          everything={{
            label: intl.formatMessage(messages.projectLanguages),
            checked: form.createNativeTmsJobUseProjectTargetLocales,
            onSelect: () =>
              onChange({
                ...form,
                createNativeTmsJobUseProjectTargetLocales:
                  !form.createNativeTmsJobUseProjectTargetLocales,
                createNativeTmsJobTargetLocales: [],
              }),
          }}
          onChange={(createNativeTmsJobTargetLocales) =>
            onChange({
              ...form,
              createNativeTmsJobTargetLocales,
              createNativeTmsJobUseProjectTargetLocales: false,
            })
          }
        />
      );
    case "mcp": {
      const servers = usableMcpServers(connections);
      const chosen = servers.find(({ id }) => id === form.mcpConnectionId);
      return (
        <>
          <ConnectionValue
            value={form.mcpConnectionId}
            connections={connectionsOf(servers)}
            onChange={(mcpConnectionId) => onChange({ ...form, mcpConnectionId })}
          />
          {chosen?.allowedTools.length === 0 ? (
            <Text size="xsmall" tone="warn" wrapStyle="pretty">
              {intl.formatMessage(editorMessages.mcpServerNoAllowedTools)}
            </Text>
          ) : null}
        </>
      );
    }
    case "semrush":
      return (
        <ConnectionValue
          value={form.semrushConnectionId}
          connections={connectionsOf(usableConnections(connections.semrushConnections))}
          onChange={(semrushConnectionId) => onChange({ ...form, semrushConnectionId })}
        />
      );
    case "zernio":
      return (
        <ConnectionValue
          value={form.zernioConnectionId}
          connections={connectionsOf(usableConnections(connections.zernioConnections))}
          onChange={(zernioConnectionId) => onChange({ ...form, zernioConnectionId })}
        />
      );
    case "web_search": {
      const name = intl.formatMessage(editorMessages.webSearchProvider);
      return (
        <ToolMenu
          name={name}
          value={form.webSearchProvider}
          options={SEARCH_PROVIDERS.map(({ value, label }) => ({
            value,
            label: intl.formatMessage(label),
          }))}
          placeholder={name}
          onChange={(webSearchProvider) => onChange({ ...form, webSearchProvider })}
        />
      );
    }
    default:
      return <ToolNote>{intl.formatMessage(tool.description)}</ToolNote>;
  }
}
