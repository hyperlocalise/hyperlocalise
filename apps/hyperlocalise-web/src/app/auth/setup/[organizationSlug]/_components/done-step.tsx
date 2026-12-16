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
import Link from "next/link";
import { observer } from "mobx-react-lite";
import {
  CaretRightIcon,
  CheckCircleIcon,
  FileTextIcon,
  LightningIcon,
  ScrollIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import {
  WorkspaceSetupHeadline,
  WorkspaceSetupSectionHeading,
} from "@/components/workspace-setup/workspace-setup-layout";

import { useWorkspaceSetupStore } from "../store/workspace-setup-store-context";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

function ActivityLine({ children }: { children: ReactNode }) {
  return (
    <Text tagName="li" size="small" className="flex items-center gap-2.5">
      <CheckCircleIcon aria-hidden weight="fill" className="size-4 shrink-0 text-success" />
      {children}
    </Text>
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
    <li>
      <Link
        href={href}
        className="flex items-center gap-3 rounded-xl border border-border px-3.5 py-3 transition-colors hover:bg-gray-alpha-100"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
          {icon}
        </span>
        <span className="flex min-w-0 grow flex-col gap-0.5">
          <Text tagName="span" size="small" weight="medium">
            {title}
          </Text>
          <Text tagName="span" size="small" tone="subtle">
            {description}
          </Text>
        </span>
        <CaretRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

export const DoneStep = observer(function DoneStep({ workspaceName }: { workspaceName: string }) {
  const store = useWorkspaceSetupStore();
  const project = store.project;
  const orgPath = `/org/${store.organizationSlug}`;
  const projectPath = project ? `${orgPath}/projects/${project.id}` : `${orgPath}/projects`;

  return (
    <>
      <WorkspaceSetupHeadline
        title={<FormattedMessage {...messages.doneTitle} />}
        detail={<FormattedMessage {...messages.doneDetail} values={{ workspace: workspaceName }} />}
      />
      <section className="flex flex-col gap-3">
        <WorkspaceSetupSectionHeading>
          <FormattedMessage {...messages.activityHeading} />
        </WorkspaceSetupSectionHeading>
        <ul className="flex flex-col gap-2">
          {project ? (
            <ActivityLine>
              <FormattedMessage
                {...messages.activityProject}
                values={{ project: project.name, count: project.targetLocales.length }}
              />
            </ActivityLine>
          ) : null}
          {store.glossary.status === "imported" ? (
            <ActivityLine>
              <FormattedMessage {...messages.activityGlossary} />
            </ActivityLine>
          ) : null}
          {store.memory.status === "imported" ? (
            <ActivityLine>
              <FormattedMessage {...messages.activityMemory} />
            </ActivityLine>
          ) : null}
          {store.sentInviteCount > 0 ? (
            <ActivityLine>
              <FormattedMessage
                {...messages.activityInvites}
                values={{ count: store.sentInviteCount }}
              />
            </ActivityLine>
          ) : null}
        </ul>
      </section>
      <section className="flex w-full max-w-[460px] flex-col gap-3">
        <WorkspaceSetupSectionHeading>
          <FormattedMessage {...messages.nextHeading} />
        </WorkspaceSetupSectionHeading>
        <ul className="flex flex-col gap-2">
          {project ? (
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
            icon={<ScrollIcon aria-hidden className="size-4" />}
            title={<FormattedMessage {...messages.nextGuidelinesTitle} />}
            description={<FormattedMessage {...messages.nextGuidelinesDescription} />}
          />
          <NextStepLink
            href={`${orgPath}/ai-engine`}
            icon={<LightningIcon aria-hidden className="size-4" />}
            title={<FormattedMessage {...messages.nextProviderTitle} />}
            description={<FormattedMessage {...messages.nextProviderDescription} />}
          />
        </ul>
      </section>
      <div className="flex flex-wrap items-center gap-2">
        {project ? (
          <Button size="lg" nativeButton={false} render={<Link href={projectPath} />}>
            <FormattedMessage {...messages.openProject} values={{ project: project.name }} />
          </Button>
        ) : null}
        <Button
          size="lg"
          variant={project ? "ghost" : "default"}
          nativeButton={false}
          render={<Link href={`${orgPath}/dashboard`} />}
        >
          <FormattedMessage {...messages.goToDashboard} />
        </Button>
      </div>
    </>
  );
});
