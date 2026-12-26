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
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { IconTile } from "@/components/ui/icon-tile";
import type { ReactNode } from "react";
import Link from "next/link";
import { observer } from "mobx-react-lite";
import { CaretRightIcon, CheckCircleIcon, FileTextIcon } from "@phosphor-icons/react";
import { GuidelineIcon, JobsIcon } from "@/components/ui/app-icons";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  WorkspaceSetupHeadline,
  WorkspaceSetupSectionHeading,
} from "@/components/workspace-setup/workspace-setup-layout";

import { useWorkspaceSetupStore } from "../store/workspace-setup-store-context";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

/** Gap between one activity line rising in and the next. */
const ACTIVITY_STAGGER_MS = 50;
/** Lets the step itself start rising before its first line does. */
const ACTIVITY_LEAD_MS = 60;
/** The check lands just after its line, so each line reads as ticked off. */
const ACTIVITY_CHECK_LAG_MS = 60;

function ActivityLine({ index, children }: { index: number; children: ReactNode }) {
  const delayMs = ACTIVITY_LEAD_MS + index * ACTIVITY_STAGGER_MS;
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- its own entrance, timed by its place
    <li
      className="flex items-center gap-2.5 text-sm transition-[opacity,translate] duration-enter ease-out-quint starting:translate-y-1 starting:opacity-0 motion-reduce:transition-opacity"
      style={{ transitionDelay: `${delayMs}ms` }}
    >
      <CheckCircleIcon
        aria-hidden
        weight="fill"
        className="size-4 shrink-0 text-success transition-[opacity,scale] duration-enter ease-out-quint starting:scale-50 starting:opacity-0 motion-reduce:transition-opacity"
        style={{ transitionDelay: `${delayMs + ACTIVITY_CHECK_LAG_MS}ms` }}
      />
      {children}
    </li>
  );
}

function NextStepLink({
  href,
  icon,
  title,
  description,
}: {
  href: string;
  icon: ReactNode;
  title: ReactNode;
  description: ReactNode;
}) {
  return (
    <Box tagName="li">
      <Link
        href={href}
        className="flex items-center gap-3 rounded-xl border border-border px-3.5 py-3 transition-colors hover:bg-accent-muted"
      >
        <IconTile tone="content">{icon}</IconTile>
        <Box tagName="span" display="flex" flexDirection="column" spacing="0.25u" flexSize="fill">
          <Text tagName="span" size="small" weight="medium">
            {title}
          </Text>
          <Text tagName="span" size="small" tone="subtle">
            {description}
          </Text>
        </Box>
        <CaretRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </Box>
  );
}

export const DoneStep = observer(function DoneStep({ workspaceName }: { workspaceName: string }) {
  const store = useWorkspaceSetupStore();
  const project = store.project;
  const orgPath = `/org/${store.organizationSlug}`;
  const projectPath = project ? `${orgPath}/projects/${project.id}` : `${orgPath}/projects`;
  // Only the lines that apply, in order, so the stagger has no gaps.
  const activityLines: { key: string; content: ReactNode }[] = [];
  if (project) {
    activityLines.push({
      key: "project",
      content: (
        <FormattedMessage
          {...messages.activityProject}
          values={{ project: project.name, count: project.targetLocales.length }}
        />
      ),
    });
  }
  if (store.uploadedFileCount > 0) {
    activityLines.push({
      key: "files",
      content: (
        <FormattedMessage {...messages.activityFiles} values={{ count: store.uploadedFileCount }} />
      ),
    });
  }
  for (const sync of store.syncs) {
    // One that didn't start is still on the project's Sync page.
    if (sync.startError) continue;
    activityLines.push({
      key: `sync-${sync.id}`,
      content: <FormattedMessage {...messages.activitySync} values={{ name: sync.name }} />,
    });
  }
  if (store.glossary.status === "imported") {
    activityLines.push({
      key: "glossary",
      content: <FormattedMessage {...messages.activityGlossary} />,
    });
  }
  if (store.memory.status === "imported") {
    activityLines.push({
      key: "memory",
      content: <FormattedMessage {...messages.activityMemory} />,
    });
  }
  if (store.sentInviteCount > 0) {
    activityLines.push({
      key: "invites",
      content: (
        <FormattedMessage {...messages.activityInvites} values={{ count: store.sentInviteCount }} />
      ),
    });
  }

  return (
    <>
      <WorkspaceSetupHeadline
        title={<FormattedMessage {...messages.doneTitle} />}
        detail={<FormattedMessage {...messages.doneDetail} values={{ workspace: workspaceName }} />}
      />
      <Rows tagName="section" spacing="1.5u">
        <WorkspaceSetupSectionHeading>
          <FormattedMessage {...messages.activityHeading} />
        </WorkspaceSetupSectionHeading>
        <List spacing="1u">
          {activityLines.map(({ key, content }, index) => (
            <ActivityLine key={key} index={index}>
              {content}
            </ActivityLine>
          ))}
        </List>
      </Rows>
      <Box
        tagName="section"
        width="full"
        maxWidth="step"
        display="flex"
        flexDirection="column"
        spacing="1.5u"
      >
        <WorkspaceSetupSectionHeading>
          <FormattedMessage {...messages.nextHeading} />
        </WorkspaceSetupSectionHeading>
        <List spacing="1u">
          {project && store.hasContent ? (
            <NextStepLink
              href={`${projectPath}/jobs?create=1`}
              icon={<JobsIcon aria-hidden className="size-4" />}
              title={<FormattedMessage {...messages.nextJobTitle} />}
              description={<FormattedMessage {...messages.nextJobDescription} />}
            />
          ) : project ? (
            <NextStepLink
              href={projectPath}
              icon={<FileTextIcon aria-hidden className="size-4" />}
              title={
                <FormattedMessage
                  {...messages.nextContentTitle}
                  values={{ project: project.name }}
                />
              }
              description={<FormattedMessage {...messages.nextContentDescription} />}
            />
          ) : null}
          <NextStepLink
            href={`${orgPath}/knowledge`}
            icon={<GuidelineIcon aria-hidden className="size-4" />}
            title={<FormattedMessage {...messages.nextGuidelinesTitle} />}
            description={<FormattedMessage {...messages.nextGuidelinesDescription} />}
          />
          <NextStepLink
            href={`${orgPath}/ai-engine`}
            icon={<UnicornIcon aria-hidden className="size-4" />}
            title={<FormattedMessage {...messages.nextProviderTitle} />}
            description={<FormattedMessage {...messages.nextProviderDescription} />}
          />
        </List>
      </Box>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        {project ? (
          <Button size="lg" render={<Link href={projectPath} />}>
            <FormattedMessage {...messages.openProject} values={{ project: project.name }} />
          </Button>
        ) : null}
        <Button
          size="lg"
          variant={project ? "ghost" : "default"}
          render={<Link href={`${orgPath}/dashboard`} />}
        >
          <FormattedMessage {...messages.goToDashboard} />
        </Button>
      </Row>
    </>
  );
});
