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
import {
  AutomationsIcon,
  GlossariesIcon,
  InboxIcon,
  JobsIcon,
  OverviewIcon,
  ProjectsIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { CaretRightIcon, GearIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { getRoleLabel } from "@/packages/workspace/managing-members/members";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { Box } from "@/components/ui/layout/box";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Column } from "@/components/ui/layout/column";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { identityInitials } from "@/lib/primitives/identity-visuals";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import type { SyncProvider } from "@/packages/projects/syncing-content/content-sync";
import { OriginIcon } from "@/packages/projects/tracking-syncs/origin-icon";
import { cn } from "@/lib/primitives/cn";

import { useWorkspaceSetupStore } from "../store/workspace-setup-store-context";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

export type WorkspaceSetupPreviewView =
  | { kind: "project"; name: string; sourceLocale: string; targetLocales: string[] }
  | {
      kind: "content";
      files: { key: string; name: string }[];
      syncs: { id: string; provider: SyncProvider; name: string }[];
    }
  | { kind: "knowledge"; glossaryName: string | null; memoryName: string | null }
  | {
      kind: "team";
      you: string;
      invites: { email: string; role: OrganizationMembershipRole }[];
    };

const RAIL_ICONS = [
  OverviewIcon,
  ProjectsIcon,
  InboxIcon,
  JobsIcon,
  GlossariesIcon,
  AutomationsIcon,
  GearIcon,
];

function Detail({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-border pt-2 first:border-t-0 first:pt-0">
      <Text size="small" weight="medium">
        {label}
      </Text>
      <Text tagName="div" size="xsmall" tone="subtle">
        {value}
      </Text>
    </div>
  );
}

function PreviewBody({ view }: { view: WorkspaceSetupPreviewView }) {
  const intl = useIntl();
  switch (view.kind) {
    case "project":
      return (
        <>
          <Rows spacing="0.25u">
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.previewProjectSection} />
            </Text>
            <Title tagName="p" typographyRole="page-title" lineClamp={1}>
              {view.name || <FormattedMessage {...messages.previewUntitledProject} />}
            </Title>
          </Rows>
          <div className="flex w-56 flex-col gap-2.5 rounded-xl border border-border px-3.5 py-3">
            <Detail
              label={<FormattedMessage {...messages.previewSourceLocale} />}
              value={<Language locale={view.sourceLocale} show="name" />}
            />
            <Detail
              label={<FormattedMessage {...messages.previewTargetLocales} />}
              value={
                view.targetLocales.length > 0 ? (
                  <Rows tagName="span" spacing="0.5u">
                    {view.targetLocales.map((locale) => (
                      <Language key={locale} locale={locale} show="name" />
                    ))}
                  </Rows>
                ) : (
                  <FormattedMessage {...messages.previewNone} />
                )
              }
            />
          </div>
        </>
      );
    case "content":
      return (
        <>
          <Title tagName="p" typographyRole="page-title">
            <FormattedMessage {...messages.previewFilesSection} />
          </Title>
          {view.files.length + view.syncs.length > 0 ? (
            <List variant="divided">
              {view.syncs.map(({ id, provider, name }) => (
                <PreviewResource
                  key={id}
                  icon={<OriginIcon origin={provider} size="small" />}
                  name={name}
                />
              ))}
              {view.files.map(({ key, name }) => (
                <PreviewResource key={key} icon={<FileKindIcon path={name} />} name={name} />
              ))}
            </List>
          ) : (
            <PreviewEmpty>
              <FormattedMessage {...messages.previewFilesEmpty} />
            </PreviewEmpty>
          )}
        </>
      );
    case "knowledge":
      return (
        <>
          <Title tagName="p" typographyRole="page-title">
            <FormattedMessage {...messages.previewKnowledgeSection} />
          </Title>
          {view.glossaryName || view.memoryName ? (
            <List variant="divided">
              {view.glossaryName ? (
                <PreviewResource
                  icon={<GlossariesIcon aria-hidden className="size-4 text-muted-foreground" />}
                  name={view.glossaryName}
                />
              ) : null}
              {view.memoryName ? (
                <PreviewResource
                  icon={
                    <TranslationMemoriesIcon aria-hidden className="size-4 text-muted-foreground" />
                  }
                  name={view.memoryName}
                />
              ) : null}
            </List>
          ) : (
            <PreviewEmpty>
              <FormattedMessage {...messages.previewKnowledgeEmpty} />
            </PreviewEmpty>
          )}
        </>
      );
    case "team":
      return (
        <>
          <Title tagName="p" typographyRole="page-title">
            <FormattedMessage {...messages.previewMembersSection} />
          </Title>
          <List spacing="0">
            <PreviewMember
              name={view.you}
              role={getRoleLabel("admin", intl)}
              note={<FormattedMessage {...messages.previewYou} />}
            />
            {view.invites.map((invite) => (
              <PreviewMember
                key={invite.email}
                name={invite.email}
                role={getRoleLabel(invite.role, intl)}
                note={<FormattedMessage {...messages.previewPending} />}
              />
            ))}
          </List>
        </>
      );
  }
}

function PreviewEmpty({ children }: { children: ReactNode }) {
  return (
    <Box
      background="muted"
      border="standard"
      borderStyle="dashed"
      borderRadius="panel"
      padding="5u"
    >
      <Text size="small" tone="subtle" alignment="center">
        {children}
      </Text>
    </Box>
  );
}

function PreviewResource({ icon, name }: { icon: ReactNode; name: string }) {
  return (
    <ListItem>
      <Row spacing="1u" alignY="center">
        {icon}
        <Text tagName="span" size="small">
          {name}
        </Text>
      </Row>
    </ListItem>
  );
}

function PreviewMember({ name, role, note }: { name: string; role: string; note: ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0">
      <Avatar size="sm">
        <AvatarFallback identity={name}>{identityInitials(name)}</AvatarFallback>
      </Avatar>
      <Text tagName="span" size="small" lineClamp={1} minWidth="0" flexSize="grow">
        {name}
      </Text>
      <Column width="8rem" alignY="center">
        <Text size="small" tone="subtle">
          {role}
        </Text>
      </Column>
      <Badge variant="secondary">{note}</Badge>
    </li>
  );
}

/** A stylised app window showing the workspace as setup fills it. Decorative only. */
export function WorkspaceSetupPreview({
  workspaceName,
  initials,
  view,
}: {
  workspaceName: string;
  initials: string;
  view: WorkspaceSetupPreviewView;
}) {
  const section =
    view.kind === "project" ? (
      view.name || <FormattedMessage {...messages.previewUntitledProject} />
    ) : view.kind === "content" ? (
      <FormattedMessage {...messages.previewFilesSection} />
    ) : view.kind === "knowledge" ? (
      <FormattedMessage {...messages.previewKnowledgeSection} />
    ) : (
      <FormattedMessage {...messages.previewMembersSection} />
    );

  return (
    <div className="absolute top-[60%] left-[12%] flex h-[70%] w-[88%] flex-col overflow-hidden rounded-xl bg-sidebar text-foreground shadow-[0_24px_64px_rgb(10_20_60/0.28),0_0_0_1px_rgb(255_255_255/0.4)]">
      <div className="flex h-11 shrink-0 items-center gap-3 px-3.5">
        <span className="size-5 shrink-0 rounded-md bg-primary-solid" />
        <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
          <Text tagName="span" size="small" tone="subtle" lineClamp={1}>
            {workspaceName}
          </Text>
          <CaretRightIcon aria-hidden className="size-2.5 shrink-0 text-subtle-foreground" />
          <Text tagName="span" size="small" weight="medium" lineClamp={1}>
            {section}
          </Text>
        </Row>
        <Box tagName="span" flexSize="grow" />
        <Avatar size="sm">
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
      </div>
      <div className="flex grow pe-2 pb-2">
        <div className="flex w-11 shrink-0 flex-col items-center gap-1.5 pt-1">
          {RAIL_ICONS.map((Icon, index) => (
            <span
              key={index}
              className={cn(
                "flex size-7 items-center justify-center rounded-lg",
                index === 0 ? "bg-accent text-foreground" : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" />
            </span>
          ))}
        </div>
        <div className="flex grow flex-col gap-5 rounded-xl border border-border bg-surface px-6 py-5">
          <PreviewBody view={view} />
        </div>
      </div>
    </div>
  );
}

/** Builds the preview from the setup store for the step on screen. */
export const ConnectedWorkspaceSetupPreview = observer(function ConnectedWorkspaceSetupPreview({
  workspaceName,
  userName,
}: {
  workspaceName: string;
  userName: string;
}) {
  const store = useWorkspaceSetupStore();
  let view: WorkspaceSetupPreviewView;
  switch (store.step) {
    case "project":
      view = {
        kind: "project",
        name: store.projectName.trim(),
        sourceLocale: store.sourceLocale,
        targetLocales: store.targetLocales,
      };
      break;
    case "content":
      view = {
        kind: "content",
        files: store.sourceFiles
          .filter(({ wrongLocale }) => !wrongLocale)
          .map(({ key, file }) => ({ key, name: file.name })),
        syncs: store.syncs.map(({ id, provider, name }) => ({ id, provider, name })),
      };
      break;
    case "knowledge":
      view = {
        kind: "knowledge",
        glossaryName: store.glossary.file?.name ?? null,
        memoryName: store.memory.file?.name ?? null,
      };
      break;
    case "team":
    case "done":
      view = {
        kind: "team",
        you: userName,
        invites: store.invites.map(({ email, role }) => ({ email, role })),
      };
      break;
  }

  return (
    <WorkspaceSetupPreview
      workspaceName={workspaceName}
      initials={identityInitials(userName)}
      view={view}
    />
  );
});
