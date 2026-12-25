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
import { CaretDownIcon, PlusIcon } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { AutomationsIcon, ImportIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { Text, TypographyP } from "@/components/ui/typography";

import type { ContentSource, ProjectSources } from "./content-source";
import { OriginIcon } from "./origin-icon";
import { SourcesTable } from "./sources-table";
import { syncPageMessages as messages } from "./sync-page.messages";

/** Empty links, because the app knows its addresses. */
export type SyncPageLinks = {
  source: (source: ContentSource) => ReactElement;
  /** The project's own repository sync. */
  repositorySync: ReactElement;
  /** Where GitHub repositories are connected. */
  integrations: ReactElement;
  newAutomation: ReactElement;
  /** The project's files, where people upload. */
  files: ReactElement;
};

function AddItem({
  icon,
  label,
  hint,
  link,
}: {
  icon: ReactElement;
  label: MessageDescriptor;
  hint: MessageDescriptor;
  link: ReactElement;
}) {
  return (
    <DropdownMenuItem align="start" render={link}>
      {icon}
      <Rows spacing="0">
        <FormattedMessage {...label} />
        <Text tagName="span" size="xsmall" tone="subtle">
          <FormattedMessage {...hint} />
        </Text>
      </Rows>
    </DropdownMenuItem>
  );
}

function AddContentMenu({
  links,
  canManageWorkspace,
  hasRepositorySync,
}: {
  links: SyncPageLinks;
  canManageWorkspace: boolean;
  hasRepositorySync: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" />}>
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.add} />
        <CaretDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width="lg">
        <DropdownMenuGroup>
          {hasRepositorySync ? null : (
            <AddItem
              icon={<OriginIcon origin="gitlab" />}
              label={messages.addRepository}
              hint={messages.addRepositoryHint}
              link={links.repositorySync}
            />
          )}
          {canManageWorkspace ? (
            <>
              <AddItem
                icon={<OriginIcon origin="github" />}
                label={messages.addGithub}
                hint={messages.addGithubHint}
                link={links.integrations}
              />
              <AddItem
                icon={<AutomationsIcon />}
                label={messages.addAutomation}
                hint={messages.addAutomationHint}
                link={links.newAutomation}
              />
            </>
          ) : null}
          <AddItem
            icon={<ImportIcon />}
            label={messages.upload}
            hint={messages.uploadHint}
            link={links.files}
          />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A project's Sync page: everything that feeds it, wherever it was set up. */
export function SyncPage({
  project,
  loadFailed = false,
  onRetry,
  retrying,
  canManage,
  canManageWorkspace,
  links,
  onSyncNow,
}: {
  /** Null while it loads. */
  project: ProjectSources | null;
  loadFailed?: boolean;
  onRetry: () => void;
  retrying?: boolean;
  /** Whether the person may change the project's sync and add files. */
  canManage: boolean;
  /** Whether the person sees the workspace's GitHub repositories and automations. */
  canManageWorkspace: boolean;
  links: SyncPageLinks;
  onSyncNow: () => Promise<void>;
}) {
  const intl = useIntl();
  const isEmpty = project?.sources.length === 0 && project.files.length === 0;
  const add = canManage ? (
    <AddContentMenu
      links={links}
      canManageWorkspace={canManageWorkspace}
      hasRepositorySync={Boolean(
        project?.sources.some((source) => source.setUpIn === "project_settings"),
      )}
    />
  ) : null;

  return (
    <PageShell data-testid="page-project-sync">
      <PageHeader
        titleVisibility="visible"
        title={intl.formatMessage(messages.title)}
        description={intl.formatMessage(messages.description)}
        actions={isEmpty ? null : add}
      />
      {loadFailed && !project ? (
        <LoadError
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={onRetry}
          retrying={retrying}
        />
      ) : isEmpty ? (
        <Empty>
          <EmptyHeader>
            <EmptyScene scene="files" />
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage
                {...(canManage ? messages.emptyDescription : messages.emptyDescriptionReadOnly)}
              />
            </EmptyDescription>
          </EmptyHeader>
          {add ? <EmptyContent>{add}</EmptyContent> : null}
        </Empty>
      ) : (
        <SourcesTable
          project={project}
          sourceLink={links.source}
          onSyncNow={canManage ? onSyncNow : undefined}
        />
      )}
      {project && !canManageWorkspace ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.managersOnly} />
        </TypographyP>
      ) : null}
    </PageShell>
  );
}
