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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useLayoutEffect, useState } from "react";
import { useIntl } from "react-intl";

import { useUnsavedChangesLeaveGuard } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { audiencePageMessages } from "@/packages/hyperlab/building-audiences/audience-page.messages";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import {
  HyperlabAudiencePage,
  type AudienceChange,
} from "@/packages/hyperlab/building-audiences/audience-page";
import { HyperlabAudienceStore } from "@/packages/hyperlab/building-audiences/audience-store";
import type { HyperlabUsage } from "@/packages/hyperlab/tracking-usage/usage";
import { saveErrorAlertMessages } from "@/packages/hyperlab/explaining-failures/save-error-alert.messages";
import { loadErrorMessages } from "@/packages/hyperlab/showing-pages/load-error.messages";
import { deleteSharedItemMessages } from "@/packages/hyperlab/tracking-usage/delete-shared-item.messages";

import { hyperlabQueryKeys, readHyperlabJson, useHyperlabClient } from "./hyperlab-api";
import { hyperlabLinks, libraryPaths } from "./hyperlab-links";
import { createHyperlabAudienceQuerySource, loadedFrom } from "./hyperlab-queries";

type AudienceDetailData = { audience: HyperlabAudience; usage?: HyperlabUsage };

export const HyperlabAudienceDetail = observer(function HyperlabAudienceDetail({
  organizationSlug,
  audienceId,
  projectId,
  canWrite,
}: {
  organizationSlug: string;
  /** Null creates a new audience. */
  audienceId: string | null;
  /** Set inside a project's Releases, for the way back. The audience itself is the workspace's. */
  projectId?: string;
  canWrite: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const [store] = useState(() => new HyperlabAudienceStore());
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.isDirty);
  const paths = libraryPaths(organizationSlug, "audiences", projectId);
  const isNew = audienceId === null;
  const queryKey = hyperlabQueryKeys.audience(organizationSlug, audienceId ?? "new");

  useLayoutEffect(() => {
    if (audienceId === null) {
      store.startNew();
      return;
    }
    return store.attachSource(
      createHyperlabAudienceQuerySource(queryClient, { organizationSlug, audienceId }),
    );
  }, [audienceId, organizationSlug, queryClient, store]);

  const detailQuery = useQuery({
    queryKey,
    enabled: !isNew,
    queryFn: async () => {
      const response = await client.audiences[":audienceId"].$get({
        param: { organizationSlug, audienceId: audienceId ?? "" },
      });
      return readHyperlabJson<AudienceDetailData>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
    },
  });
  useAppShellBreadcrumbAppend({
    id: "hyperlab-audience",
    label: isNew
      ? intl.formatMessage(audiencePageMessages.newAudienceTitle)
      : detailQuery.data?.audience.name,
    isLoading: detailQuery.isLoading,
  });
  const patchDetail = (patch: Partial<AudienceDetailData>) =>
    queryClient.setQueryData<AudienceDetailData>(queryKey, (current) =>
      current ? { ...current, ...patch } : current,
    );

  const refreshShared = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.audiences(organizationSlug) }),
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.experiments(organizationSlug) }),
    ]);

  async function save(json: AudienceChange) {
    const response = isNew
      ? await client.audiences.$post({ param: { organizationSlug }, json })
      : await client.audiences[":audienceId"].$put({
          param: { organizationSlug, audienceId },
          json,
        });
    const body = await readHyperlabJson<{ audience: HyperlabAudience }>(
      response,
      intl.formatMessage(saveErrorAlertMessages.saveFailed),
    );
    return body.audience;
  }

  return (
    <>
      {leaveGuardDialog}
      <HyperlabAudiencePage
        store={store}
        detail={loadedFrom(detailQuery)}
        isNew={isNew}
        canWrite={canWrite}
        onSave={save}
        onSaved={async (saved) => {
          if (isNew) {
            void refreshShared();
            leaveTo(paths.item(saved.id));
            return;
          }
          patchDetail({ audience: saved });
          await refreshShared();
        }}
        onReload={async () => {
          const fresh = await detailQuery.refetch();
          return fresh.isError ? null : (fresh.data ?? null);
        }}
        onUsageChange={(usage) => patchDetail({ usage })}
        onNewer={(audience) => patchDetail({ audience })}
        onDelete={async () => {
          const response = await client.audiences[":audienceId"].$delete({
            param: { organizationSlug, audienceId: audienceId ?? "" },
          });
          if (!response.ok) {
            await readHyperlabJson(
              response,
              intl.formatMessage(deleteSharedItemMessages.deleteFailed),
            );
          }
        }}
        onDeleted={() => {
          void refreshShared();
          leaveTo(paths.list);
        }}
        listLink={<OrgNavLink href={paths.list} />}
        renderExperimentLink={hyperlabLinks(organizationSlug).renderExperimentLink}
      />
    </>
  );
});
