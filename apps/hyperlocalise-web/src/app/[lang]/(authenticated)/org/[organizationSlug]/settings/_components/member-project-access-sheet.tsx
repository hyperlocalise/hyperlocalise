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

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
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
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { MemberProjectAccess } from "@/lib/go-svc/go-svc-member-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";
import { List, ListItem } from "@/components/ui/list";

import {
  ProjectAccessLanguages,
  ProjectAccessPathList,
} from "../../_components/project-access-path";

import { memberProjectAccessSheetMessages as messages } from "./member-project-access-sheet.messages";
import { getRoleLabel, type MembersListMember } from "./members-settings-view-model";

export function memberProjectAccessQueryKey(organizationSlug: string, workosUserId: string) {
  return ["member-project-access", organizationSlug, workosUserId] as const;
}

/** The projects one member reaches and how, opened from the Members table. */
export function MemberProjectAccessSheet({
  organizationSlug,
  member,
  onOpenChange,
}: {
  organizationSlug: string;
  member: MembersListMember | null;
  onOpenChange: (open: boolean) => void;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const workosUserId = member?.workosUserId ?? "";
  const query = useQuery({
    queryKey: memberProjectAccessQueryKey(organizationSlug, workosUserId),
    enabled: !loading && member !== null,
    queryFn: async () => {
      try {
        return await client.member.memberProjectAccess(organizationSlug, workosUserId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  return (
    <Sheet open={member !== null} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-[520px]">
        {member ? (
          <>
            <SheetHeader className="flex-row items-start gap-3 border-b border-border p-6 pe-14">
              <Avatar className="size-10 shrink-0 rounded-full border-0">
                {member.avatarUrl ? (
                  <AvatarImage src={member.avatarUrl} alt={member.displayName} />
                ) : null}
                <AvatarFallback
                  className={cn(
                    "rounded-full text-sm font-semibold",
                    identityTintClass(member.workosUserId),
                  )}
                >
                  {identityInitials(member.displayName)}
                </AvatarFallback>
              </Avatar>
              <Rows spacing="0.5u" minWidth="0">
                <SheetTitle className="text-lg font-semibold">{member.displayName}</SheetTitle>
                <SheetDescription>
                  {member.email} · {getRoleLabel(member.role, intl)}
                </SheetDescription>
              </Rows>
            </SheetHeader>
            <ScrollArea overscroll="contain" className="min-h-0 flex-1">
              <Box display="flex" flexDirection="column" spacing="2u" padding="3u">
                <MemberProjectAccessBody
                  organizationSlug={organizationSlug}
                  member={member}
                  isPending={query.isPending}
                  error={query.isError ? query.error.message : null}
                  data={query.data}
                />
              </Box>
            </ScrollArea>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export function MemberProjectAccessBody({
  organizationSlug,
  member,
  isPending,
  error,
  data,
}: {
  organizationSlug: string;
  member: MembersListMember;
  isPending: boolean;
  error: string | null;
  data: MemberProjectAccess | undefined;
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
        <Title tagName="h3" flexSize="grow" size="xxsmall">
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
              <Rows spacing="0.75u">
                <Link
                  href={`/org/${organizationSlug}/projects/${encodeURIComponent(project.projectId)}/settings?section=people`}
                  className="w-fit text-sm leading-[18px] font-medium text-primary hover:underline"
                >
                  {project.projectName}
                </Link>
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
