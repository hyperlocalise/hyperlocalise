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

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
      <SheetContent side="right" className="w-full gap-0 sm:max-w-[520px]">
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
              <div className="flex min-w-0 flex-col gap-1">
                <SheetTitle className="text-[17px] leading-snug font-semibold">
                  {member.displayName}
                </SheetTitle>
                <SheetDescription>
                  {member.email} · {getRoleLabel(member.role, intl)}
                </SheetDescription>
              </div>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
              <MemberProjectAccessBody
                organizationSlug={organizationSlug}
                member={member}
                isPending={query.isPending}
                error={query.isError ? query.error.message : null}
                data={query.data}
              />
            </div>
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
      <div className="flex justify-center py-6">
        <Spinner />
      </div>
    );
  }
  if (error || !data) {
    return <p className="text-sm text-destructive">{error}</p>;
  }
  if (data.allProjects) {
    return (
      <p className="text-sm text-muted-foreground">
        <FormattedMessage
          {...messages.allProjects}
          values={{ role: getRoleLabel(member.role, intl), name: member.displayName }}
        />
      </p>
    );
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-[15px] leading-5 font-semibold">
          <FormattedMessage {...messages.title} />
        </h3>
        <span className="text-[13px] leading-4 text-muted-foreground">
          <FormattedMessage
            {...messages.count}
            values={{ count: data.projects.length, total: data.totalProjects }}
          />
        </span>
      </div>
      <p className="text-[13px] leading-[18px] text-muted-foreground">
        <FormattedMessage {...messages.explanation} />
      </p>
      {data.projects.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          <FormattedMessage {...messages.empty} values={{ name: member.displayName }} />
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-[10px] border border-border">
          {data.projects.map((project) => (
            <li key={project.projectId} className="flex flex-col gap-1.5 px-3.5 py-3">
              <Link
                href={`/org/${organizationSlug}/projects/${encodeURIComponent(project.projectId)}/settings?section=people`}
                className="w-fit text-sm leading-[18px] font-medium text-primary hover:underline"
              >
                {project.projectName}
              </Link>
              <div className="flex items-start gap-3 text-[13px] leading-4">
                <ProjectAccessPathList
                  paths={project.access}
                  className="flex-1 text-muted-foreground"
                />
                <ProjectAccessLanguages paths={project.access} className="shrink-0 text-end" />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[13px] leading-[18px] text-muted-foreground">
        <FormattedMessage {...messages.changeHint} />
      </p>
    </>
  );
}
