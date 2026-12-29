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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useLayoutEffect, useState } from "react";
import { useIntl } from "react-intl";

import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { useUnsavedChangesLeaveGuard } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard";
import type { HyperlabFlag, HyperlabFlagConfig } from "@/packages/hyperlab/editing-flags/flag";
import { HyperlabFlagPage } from "@/packages/hyperlab/editing-flags/flag-page";
import { HyperlabFlagStore } from "@/packages/hyperlab/editing-flags/flag-store";
import type { HyperlabUsage } from "@/packages/hyperlab/tracking-usage/usage";
import { saveErrorAlertMessages } from "@/packages/hyperlab/explaining-failures/save-error-alert.messages";
import { loadErrorMessages } from "@/packages/hyperlab/showing-pages/load-error.messages";
import { deleteSharedItemMessages } from "@/packages/hyperlab/tracking-usage/delete-shared-item.messages";

import { hyperlabQueryKeys, readHyperlabJson, useHyperlabClient } from "./hyperlab-api";
import { HyperlabAssignmentDialog } from "./hyperlab-assignment-dialog";
import { hyperlabLinks, libraryPaths } from "./hyperlab-links";
import { loadedFrom } from "./hyperlab-queries";

type FlagDetailData = { flag: HyperlabFlag; config: HyperlabFlagConfig; usage?: HyperlabUsage };

export const HyperlabFlagDetail = observer(function HyperlabFlagDetail({
  organizationSlug,
  flagId,
  projectId,
  canWrite,
}: {
  organizationSlug: string;
  flagId: string;
  /** Set inside a project's Releases, for the way back. The flag itself is the workspace's. */
  projectId?: string;
  canWrite: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const [store] = useState(() => new HyperlabFlagStore());
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.isDirty);
  const paths = libraryPaths(organizationSlug, "flags", projectId);
  const links = hyperlabLinks(organizationSlug);
  const queryKey = hyperlabQueryKeys.flag(organizationSlug, flagId);
  const param = { organizationSlug, flagId };
  const saveFailed = intl.formatMessage(saveErrorAlertMessages.saveFailed);

  const detailQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await client.flags[":flagId"].$get({ param });
      return readHyperlabJson<FlagDetailData>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
    },
  });
  const detail = detailQuery.data;
  useAppShellBreadcrumbAppend({
    id: "hyperlab-flag",
    label: detail?.flag.key,
    isLoading: detailQuery.isLoading,
  });
  useLayoutEffect(() => {
    if (detail?.flag && detail.config) {
      store.applyServer(detail.flag, detail.config);
    }
  }, [detail?.flag, detail?.config, store]);

  const invalidate = (...queryKeys: (readonly string[])[]) =>
    Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  const reloadAssignments = (experimentId: string) =>
    invalidate(
      queryKey,
      hyperlabQueryKeys.flags(organizationSlug),
      hyperlabQueryKeys.assignments(organizationSlug),
      hyperlabQueryKeys.experiments(organizationSlug),
      hyperlabQueryKeys.experiment(organizationSlug, experimentId),
    );

  return (
    <>
      {leaveGuardDialog}
      <HyperlabFlagPage
        store={store}
        detail={loadedFrom(detailQuery)}
        canWrite={canWrite}
        onSaveDescription={async (description) =>
          readHyperlabJson(
            await client.flags[":flagId"].$put({ param, json: { description } }),
            saveFailed,
          )
        }
        onSaveConfig={async (value) =>
          readHyperlabJson(
            await client.flags[":flagId"].config.$put({ param, json: { value } }),
            saveFailed,
          )
        }
        onReload={() => invalidate(queryKey, hyperlabQueryKeys.flags(organizationSlug))}
        onUsageChange={(usage) =>
          queryClient.setQueryData<FlagDetailData>(queryKey, (current) =>
            current ? { ...current, usage } : current,
          )
        }
        onDelete={async () => {
          const response = await client.flags[":flagId"].$delete({ param });
          if (!response.ok) {
            await readHyperlabJson(
              response,
              intl.formatMessage(deleteSharedItemMessages.deleteFailed),
            );
          }
        }}
        onDeleted={() => {
          void invalidate(hyperlabQueryKeys.flags(organizationSlug));
          leaveTo(paths.list);
        }}
        onRemoveAssignment={async (assignmentId) => {
          const response = await client.assignments[":assignmentId"].$delete({
            param: { organizationSlug, assignmentId },
          });
          if (!response.ok) {
            await readHyperlabJson(response, saveFailed);
          }
        }}
        onReloadAssignments={reloadAssignments}
        renderAssignmentDialog={(props) =>
          detail ? (
            <HyperlabAssignmentDialog
              {...props}
              organizationSlug={organizationSlug}
              flag={detail.flag}
              onReload={reloadAssignments}
            />
          ) : null
        }
        renderExperimentLink={links.renderExperimentLink}
        renderIssueLink={links.renderIssueLink}
      />
    </>
  );
});
