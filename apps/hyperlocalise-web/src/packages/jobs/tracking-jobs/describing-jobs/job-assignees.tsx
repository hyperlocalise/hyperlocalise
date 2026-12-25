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
import { useIntl } from "react-intl";

import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import type { TrackedJob } from "../tracked-job";
import { jobAssigneesMessages as messages } from "./job-assignees.messages";

const MAX_VISIBLE_ASSIGNEES = 2;

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export function JobAssignees({ job }: { job: Pick<TrackedJob, "assigneeNames" | "isAgent"> }) {
  const intl = useIntl();
  const users = job.assigneeNames;

  if (users.length === 0) {
    if (!job.isAgent) return null;
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Avatar
              data-slot="avatar"
              size="xs"
              role="img"
              aria-label={intl.formatMessage(messages.assigneeAgent)}
            />
          }
        >
          <AvatarFallback tone="category2">
            <UnicornIcon className="size-[70%]" />
          </AvatarFallback>
        </TooltipTrigger>
        <TooltipContent>{intl.formatMessage(messages.assigneeAgent)}</TooltipContent>
      </Tooltip>
    );
  }

  const visible = users.slice(0, MAX_VISIBLE_ASSIGNEES);
  const hiddenCount = users.length - visible.length;

  return (
    <Tooltip>
      <TooltipTrigger render={<AvatarGroup role="img" aria-label={users.join(", ")} />}>
        {visible.map((user) => (
          <Avatar key={user} size="xs">
            <AvatarFallback>{getInitials(user)}</AvatarFallback>
          </Avatar>
        ))}
        {hiddenCount > 0 ? (
          <AvatarGroupCount>
            {intl.formatMessage(messages.moreAssignees, { count: hiddenCount })}
          </AvatarGroupCount>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{users.join(", ")}</TooltipContent>
    </Tooltip>
  );
}
