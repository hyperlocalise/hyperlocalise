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
  newAutomation: ReactElement;
  /** Where accounts are connected again. */
  integrations: ReactElement;
  /** The project's files, where people upload. */
  files: ReactElement;
};

function AddItem({
  icon,
  label,
  hint,
  link,
  onSelect,
}: {
  icon: ReactElement;
  label: MessageDescriptor;
  hint: MessageDescriptor;
  /** For an item that opens another page. */
  link?: ReactElement;
  onSelect?: () => void;
}) {
  return (
    <DropdownMenuItem align="start" render={link} onClick={onSelect}>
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
  onAddRepositorySync,
}: {
  links: SyncPageLinks;
  canManageWorkspace: boolean;
  onAddRepositorySync: () => void;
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
          <AddItem
            icon={<OriginIcon origin="github" />}
            label={messages.addRepository}
            hint={messages.addRepositoryHint}
            onSelect={onAddRepositorySync}
          />
          {canManageWorkspace ? (
            <AddItem
              icon={<AutomationsIcon />}
              label={messages.addAutomation}
              hint={messages.addAutomationHint}
              link={links.newAutomation}
            />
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
  onAddRepositorySync,
  onSyncNow,
}: {
  /** Null while it loads. */
  project: ProjectSources | null;
  loadFailed?: boolean;
  onRetry: () => void;
  retrying?: boolean;
  /** Whether the person may change the project's syncs and add files. */
  canManage: boolean;
  /** Whether the person sees automations and the repositories set up in Integrations. */
  canManageWorkspace: boolean;
  links: SyncPageLinks;
  /** Opens the dialog that sets up a new repository sync. */
  onAddRepositorySync: () => void;
  onSyncNow: (source: ContentSource) => Promise<void>;
}) {
  const intl = useIntl();
  const isEmpty = project?.sources.length === 0 && project.files.length === 0;
  const add = canManage ? (
    <AddContentMenu
      links={links}
      canManageWorkspace={canManageWorkspace}
      onAddRepositorySync={onAddRepositorySync}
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
          integrationsLink={canManageWorkspace ? links.integrations : undefined}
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
