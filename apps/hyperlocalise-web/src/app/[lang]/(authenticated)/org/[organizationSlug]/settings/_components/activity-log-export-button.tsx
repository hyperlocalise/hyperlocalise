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
import { ClockCounterClockwiseIcon, ExportIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { hasCapability } from "@/api/auth/policy";
import { useAppShellRole } from "@/components/app-shell/store/app-shell-role-context";
import { MissingPlanFeature } from "@/components/billing/plan-button";
import { usePlanLimits } from "@/components/billing/use-plan-limits";
import { Button } from "@/components/ui/button";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  ActivityLogExportDialog,
  isExportOnItsWay,
} from "@/packages/workspace/following-activity/activity-log-export-dialog";
import { activityLogExportMessages as messages } from "@/packages/workspace/following-activity/activity-log-export.messages";

/** How often a file that is on its way is looked for. */
const EXPORT_POLL_MS = 3_000;

/**
 * Exports the activity log, for admins. It shows once a plan has exports, or while there are files
 * left from one.
 */
export function ActivityLogExportButton({
  organizationSlug,
  historyDays,
}: {
  organizationSlug: string;
  historyDays: number | null;
}) {
  const role = useAppShellRole();
  const canExport = role !== null && hasCapability(role, "activity_logs:export");
  const { client, loading } = useGoSvcClient();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const queryKey = ["activity-log-exports", organizationSlug];
  const { data } = useQuery({
    queryKey,
    queryFn: () => client.activityLog.exports(organizationSlug),
    enabled: canExport && !loading,
    retry: false,
    refetchInterval: ({ state }) =>
      open && state.data?.exports.some(isExportOnItsWay) ? EXPORT_POLL_MS : false,
  });
  const { data: limits } = usePlanLimits(organizationSlug, { enabled: canExport });

  if (!canExport || !data) return null;
  if (!data.available && !data.exports.length && !limits?.featurePlans.activity_log_export) {
    return null;
  }
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <ExportIcon />
        <FormattedMessage {...messages.open} />
      </Button>
      <ActivityLogExportDialog
        open={open}
        onOpenChange={setOpen}
        exports={data.exports}
        historyDays={historyDays}
        unavailable={
          data.available ? undefined : (
            <MissingPlanFeature
              organizationSlug={organizationSlug}
              feature="activity_log_export"
              icon={<ClockCounterClockwiseIcon />}
            />
          )
        }
        onExport={async (range) => {
          await withGoSvcErrorReason(client.activityLog.startExport(organizationSlug, range));
          await queryClient.invalidateQueries({ queryKey });
        }}
        onDownload={async (exportId) => {
          const { url } = await withGoSvcErrorReason(
            client.activityLog.downloadExport(organizationSlug, exportId),
          );
          window.location.assign(url);
        }}
      />
    </>
  );
}
