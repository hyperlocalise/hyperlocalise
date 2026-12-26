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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { ProjectIconPicker } from "@/packages/projects/choosing-project-icons/project-icon-picker";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";

import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";
import { translationProjectQueryKey } from "../../_components/project-page-shell";
import { projectIconSettingMessages } from "./project-icon-setting.messages";

const projectsQueryKey = (organizationSlug: string) => ["translation-projects", organizationSlug];

/**
 * The icon button beside a native project's name in settings. Each pick saves at once and shows
 * right away; a failed save puts the previous icon back.
 */
export function ProjectIconSetting({
  organizationSlug,
  project,
  failure,
  disabled = false,
}: {
  organizationSlug: string;
  project: ProjectListRow;
  /** Kept by the parent, which shows the notice under the row of fields. */
  failure: FailureNoticeState;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const projectKey = translationProjectQueryKey(organizationSlug, project.id);

  const saveIcon = useMutation({
    mutationFn: (icon: ProjectIcon | null) =>
      goSvcClient.project.update(organizationSlug, project.id, { icon }),
    onMutate: async (icon) => {
      failure.clear();
      await queryClient.cancelQueries({ queryKey: projectKey });
      const previous = queryClient.getQueryData<ProjectListRow>(projectKey);
      queryClient.setQueryData<ProjectListRow>(projectKey, (current) =>
        current ? { ...current, icon } : current,
      );
      return { previous };
    },
    onError: (error, _icon, context) => {
      if (context?.previous) {
        queryClient.setQueryData(projectKey, context.previous);
      }
      const title = intl.formatMessage(projectIconSettingMessages.saveFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: projectKey }),
        queryClient.invalidateQueries({ queryKey: projectsQueryKey(organizationSlug) }),
      ]),
  });

  return (
    <ProjectIconPicker
      value={resolveProjectIcon(project.icon, project.id)}
      isCustom={project.icon != null}
      onChange={(icon) => saveIcon.mutate(icon)}
      onReset={() => saveIcon.mutate(null)}
      disabled={disabled}
      size="sm"
    />
  );
}
