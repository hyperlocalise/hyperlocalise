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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useRouter, useSearchParams } from "next/navigation";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { StoragePageView } from "@/packages/workspace/connecting-storage/storage-page-view";

import { withDestinationError } from "./cdn-destination-error";
import { cdnDestinationsQueryKey, storageSettingsPath } from "./cdn-destination-paths";

/** Loads and saves the workspace's shared S3 destinations. The URL names the one that is open. */
export function CdnDestinationsPageContent({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  /** Matches what the server allows: `projects:write`. Others can only select destinations. */
  canManage: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const requestedProvider = searchParams.get("add");
  const selectedId = searchParams.get("destination");
  const listPath = storageSettingsPath(organizationSlug);

  const listQuery = useQuery({
    queryKey: cdnDestinationsQueryKey(organizationSlug),
    enabled: !sessionLoading,
    queryFn: ({ signal }) => client.settings.listCdnDestinations(organizationSlug, { signal }),
  });
  const isKnown = listQuery.data?.some((destination) => destination.id === selectedId) ?? false;
  const usageQuery = useQuery({
    queryKey: [...cdnDestinationsQueryKey(organizationSlug), selectedId, "usage"],
    // The server lists the distributions only for members who can change destinations.
    enabled: !sessionLoading && canManage && isKnown,
    staleTime: 0,
    queryFn: ({ signal }) =>
      client.settings.getCdnDestinationUsage(organizationSlug, selectedId ?? "", { signal }),
  });

  return (
    <StoragePageView
      destinations={listQuery.data}
      isPending={listQuery.isPending}
      isError={listQuery.isError}
      selectedId={selectedId}
      canManage={canManage}
      addProvider={
        requestedProvider === null
          ? null
          : requestedProvider === "compatible"
            ? "compatible"
            : "aws"
      }
      usage={{
        data: usageQuery.data,
        isPending: usageQuery.isPending,
        isFetching: usageQuery.isFetching,
        isError: usageQuery.isError,
        onReload: () => void usageQuery.refetch(),
      }}
      renderIntegrationsLink={(props) => (
        <OrgNavLink
          {...props}
          ref={undefined}
          href={`/org/${organizationSlug}/settings/integrations`}
        />
      )}
      renderListLink={(props) => <OrgNavLink {...props} ref={undefined} href={listPath} />}
      renderDestinationLink={(destination, props) => (
        <OrgNavLink
          {...props}
          ref={undefined}
          href={storageSettingsPath(organizationSlug, { destination })}
        />
      )}
      renderDistributionLink={(distribution, props) => (
        <OrgNavLink
          {...props}
          ref={undefined}
          href={`${buildProjectPath(organizationSlug, distribution.projectId, "releases")}?distribution=${distribution.id}`}
        />
      )}
      onRetry={() => void listQuery.refetch()}
      onReload={() =>
        queryClient.invalidateQueries({ queryKey: cdnDestinationsQueryKey(organizationSlug) })
      }
      onAdd={(input) =>
        withDestinationError(client.settings.createCdnDestination(organizationSlug, input))
      }
      onAddClosed={() => {
        // Otherwise a reload opens the form again.
        if (requestedProvider !== null) router.replace(listPath);
      }}
      onUpdate={async (destinationId, change) => {
        await withDestinationError(
          client.settings.updateCdnDestination(organizationSlug, destinationId, change),
        );
      }}
      onTest={async (destinationId) => {
        await withDestinationError(
          client.settings.testCdnDestination(organizationSlug, destinationId),
        );
      }}
      onRemove={(destinationId) =>
        withDestinationError(client.settings.deleteCdnDestination(organizationSlug, destinationId))
      }
      onShowList={() => router.replace(listPath)}
    />
  );
}
