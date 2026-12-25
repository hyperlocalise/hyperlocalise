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
"use client";

import type { ComponentProps, ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { identityInitials } from "@/lib/primitives/identity-visuals";
import { List, ListItem } from "@/components/ui/list";

import {
  ProjectAccessLanguages,
  ProjectAccessPathList,
} from "@/packages/projects/sharing-projects/project-access-path";
import type { ProjectAccessPath } from "@/packages/projects/sharing-projects/project-sharing";

import { memberProjectAccessSheetMessages as messages } from "./member-projects-sheet.messages";
import { getRoleLabel, type MembersListMember } from "./members";

/** The projects a member reaches, and the ways to each. */
export type MemberProjects = {
  allProjects: boolean;
  totalProjects: number;
  projects: { projectId: string; projectName: string; access: ProjectAccessPath[] }[];
};

type RenderProjectLink = (projectId: string, props: ComponentProps<"a">) => ReactElement;

/** The projects one member reaches and how, opened from the Members table. */
export function MemberProjectsSheet({
  member,
  isPending,
  error,
  data,
  renderProjectLink,
  onOpenChange,
}: {
  /** The sheet is open while there is one. */
  member: MembersListMember | null;
  isPending: boolean;
  error: string | null;
  data: MemberProjects | undefined;
  /** Opens who has access to a project. */
  renderProjectLink: RenderProjectLink;
  onOpenChange: (open: boolean) => void;
}) {
  const intl = useIntl();

  return (
    <Sheet open={member !== null} onOpenChange={onOpenChange}>
      <SheetContent size="lg">
        {member ? (
          <>
            <SheetHeader divider>
              <Row spacing="1.5u" alignY="start">
                <Avatar size="lg">
                  {member.avatarUrl ? (
                    <AvatarImage src={member.avatarUrl} alt={member.displayName} />
                  ) : null}
                  <AvatarFallback identity={member.workosUserId}>
                    {identityInitials(member.displayName)}
                  </AvatarFallback>
                </Avatar>
                <Rows spacing="0.5u" minWidth="0">
                  <SheetTitle>{member.displayName}</SheetTitle>
                  <SheetDescription>
                    {member.email} · {getRoleLabel(member.role, intl)}
                  </SheetDescription>
                </Rows>
              </Row>
            </SheetHeader>
            <ScrollArea overscroll="contain" height="fill">
              <Box display="flex" flexDirection="column" spacing="2u" padding="3u">
                <MemberProjectList
                  member={member}
                  isPending={isPending}
                  error={error}
                  data={data}
                  renderProjectLink={renderProjectLink}
                />
              </Box>
            </ScrollArea>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export function MemberProjectList({
  member,
  isPending,
  error,
  data,
  renderProjectLink,
}: {
  member: MembersListMember;
  isPending: boolean;
  error: string | null;
  data: MemberProjects | undefined;
  renderProjectLink: RenderProjectLink;
}) {
  const intl = useIntl();
  if (isPending) {
    return (
      <Box display="flex" alignX="center" paddingY="3u">
        <Spinner />
      </Box>
    );
  }
  if (error || !data) {
    return (
      <Text size="small" tone="critical">
        {error}
      </Text>
    );
  }
  if (data.allProjects) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage
          {...messages.allProjects}
          values={{ role: getRoleLabel(member.role, intl), name: member.displayName }}
        />
      </Text>
    );
  }

  return (
    <>
      <Row spacing="1u" alignY="center" width="auto">
        <Title tagName="h3" flexSize="grow" typographyRole="group-title">
          <FormattedMessage {...messages.title} />
        </Title>
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage
            {...messages.count}
            values={{ count: data.projects.length, total: data.totalProjects }}
          />
        </Text>
      </Row>
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.explanation} />
      </Text>
      {data.projects.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.empty} values={{ name: member.displayName }} />
        </Text>
      ) : (
        <List variant="divided" frame="outline">
          {data.projects.map((project) => (
            <ListItem key={project.projectId}>
              <Rows spacing="1u">
                {renderProjectLink(project.projectId, {
                  className:
                    "w-fit text-sm leading-[18px] font-medium text-primary hover:underline",
                  children: project.projectName,
                })}
                <Row spacing="1.5u" alignY="start" textSize="small">
                  <ProjectAccessPathList
                    paths={project.access}
                    className="flex-1 text-muted-foreground"
                  />
                  <ProjectAccessLanguages paths={project.access} className="shrink-0 text-end" />
                </Row>
              </Rows>
            </ListItem>
          ))}
        </List>
      )}
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.changeHint} />
      </Text>
    </>
  );
}
