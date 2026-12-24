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
import { observer } from "mobx-react-lite";
import {
  BookOpenTextIcon,
  CaretRightIcon,
  DatabaseIcon,
  FolderSimpleIcon,
  GearIcon,
  LightningIcon,
  ListChecksIcon,
  SquaresFourIcon,
  TrayIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { getRoleLabel } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-settings-view-model";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { Box } from "@/components/ui/layout/box";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";
import { cn } from "@/lib/primitives/cn";

import { useWorkspaceSetupStore } from "../store/workspace-setup-store-context";
import { LocaleFlag } from "./setup-locale-fields";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

export type WorkspaceSetupPreviewView =
  | { kind: "project"; name: string; sourceLocale: string; targetLocales: string[] }
  | { kind: "knowledge"; glossaryName: string | null; memoryName: string | null }
  | {
      kind: "team";
      you: string;
      invites: { email: string; role: OrganizationMembershipRole }[];
    };

const RAIL_ICONS = [
  SquaresFourIcon,
  FolderSimpleIcon,
  TrayIcon,
  ListChecksIcon,
  BookOpenTextIcon,
  LightningIcon,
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

function PreviewLocale({ locale }: { locale: string }) {
  const intl = useIntl();
  return (
    <Row tagName="span" spacing="0.75u" alignY="center" width="auto">
      <LocaleFlag flag={getLocaleFlagEmoji(locale)} />
      {formatLocaleDisplayName(intl, locale)}
    </Row>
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
              value={<PreviewLocale locale={view.sourceLocale} />}
            />
            <Detail
              label={<FormattedMessage {...messages.previewTargetLocales} />}
              value={
                view.targetLocales.length > 0 ? (
                  <Rows tagName="span" spacing="0.5u">
                    {view.targetLocales.map((locale) => (
                      <PreviewLocale key={locale} locale={locale} />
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
    case "knowledge":
      return (
        <>
          <Title tagName="p" typographyRole="page-title">
            <FormattedMessage {...messages.previewKnowledgeSection} />
          </Title>
          {view.glossaryName || view.memoryName ? (
            <List spacing="0">
              {view.glossaryName ? (
                <Text
                  tagName="li"
                  size="small"
                  className="flex items-center gap-2.5 border-b border-border py-2.5"
                >
                  <BookOpenTextIcon aria-hidden className="size-4 text-muted-foreground" />
                  {view.glossaryName}
                </Text>
              ) : null}
              {view.memoryName ? (
                <Text tagName="li" size="small" className="flex items-center gap-2.5 py-2.5">
                  <DatabaseIcon aria-hidden className="size-4 text-muted-foreground" />
                  {view.memoryName}
                </Text>
              ) : null}
            </List>
          ) : (
            <Text
              tagName="div"
              size="small"
              tone="subtle"
              className="flex h-32 items-center justify-center rounded-xl border border-dashed border-border bg-muted"
            >
              <FormattedMessage {...messages.previewKnowledgeEmpty} />
            </Text>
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

function PreviewMember({ name, role, note }: { name: string; role: string; note: ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0">
      <Text
        tagName="span"
        size="xsmall"
        weight="bold"
        tone="inherit"
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full",
          identityTintClass(name),
        )}
      >
        {identityInitials(name)}
      </Text>
      <Text tagName="span" size="small" lineClamp={1} minWidth="0" className="grow">
        {name}
      </Text>
      <Text tagName="span" size="small" tone="subtle" flexSize="fixed" className="w-32">
        {role}
      </Text>
      <Text
        tagName="span"
        size="xsmall"
        weight="medium"
        flexSize="fixed"
        className="rounded-full bg-secondary px-2 py-0.5"
      >
        {note}
      </Text>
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
    ) : view.kind === "knowledge" ? (
      <FormattedMessage {...messages.previewKnowledgeSection} />
    ) : (
      <FormattedMessage {...messages.previewMembersSection} />
    );

  return (
    <div className="absolute top-[60%] left-[12%] flex h-[70%] w-[88%] flex-col overflow-hidden rounded-xl bg-sidebar text-foreground shadow-[0_24px_64px_rgb(10_20_60/0.28),0_0_0_1px_rgb(255_255_255/0.4)]">
      <div className="flex h-11 shrink-0 items-center gap-3 px-3.5">
        <span className="size-5 shrink-0 rounded-md bg-primary-solid" />
        <Row tagName="span" spacing="0.75u" alignY="center" width="auto" minWidth="0">
          <Text tagName="span" size="small" tone="subtle" lineClamp={1}>
            {workspaceName}
          </Text>
          <CaretRightIcon aria-hidden className="size-2.5 shrink-0 text-subtle-foreground" />
          <Text tagName="span" size="small" weight="medium" lineClamp={1}>
            {section}
          </Text>
        </Row>
        <Box tagName="span" flexSize="grow" />
        <Text
          tagName="span"
          size="xsmall"
          weight="bold"
          className="flex size-6 items-center justify-center rounded-full bg-secondary"
        >
          {initials}
        </Text>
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
