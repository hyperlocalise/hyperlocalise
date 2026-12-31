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
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { splitPinned } from "@/packages/projects/tracking-projects/pinned-projects";

import { breadcrumbCrumbSelectorMessages as messages } from "./breadcrumb-crumb-selector.messages";

/** Every project in the workspace as an ID and a name, the pinned ones first, for the breadcrumb and command menu. */
export function useOrganizationProjectOptions(
  organizationSlug: string,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  return useQuery({
    queryKey: ["translation-projects", organizationSlug, "breadcrumb"] as const,
    enabled,
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        const { pinned, others } = splitPinned(body.projects);
        return [...pinned, ...others].map((project) => ({
          value: project.id,
          label: project.name,
        }));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.projectsLoadError)), {
          cause: error,
        });
      }
    },
  });
}
