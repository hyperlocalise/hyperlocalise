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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { MemberProjectsSheet } from "@/packages/workspace/managing-members/member-projects-sheet";
import { memberProjectAccessSheetMessages as messages } from "@/packages/workspace/managing-members/member-projects-sheet.messages";
import type { MembersListMember } from "@/packages/workspace/managing-members/members";

export function memberProjectAccessQueryKey(organizationSlug: string, workosUserId: string) {
  return ["member-project-access", organizationSlug, workosUserId] as const;
}

/** Loads the projects one member reaches, each time the sheet opens for someone. */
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
    <MemberProjectsSheet
      member={member}
      isPending={query.isPending}
      error={query.isError ? query.error.message : null}
      data={query.data}
      renderProjectLink={(projectId, props) => (
        <OrgNavLink
          {...props}
          ref={undefined}
          href={`/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/settings?section=people`}
        />
      )}
      onOpenChange={onOpenChange}
    />
  );
}
