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

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { distributionsMessages as messages } from "@/packages/releases/browsing-distributions/distributions.messages";
import { CreateDistributionDialog } from "@/packages/releases/setting-up-distributions/create-distribution-dialog";
import {
  DestinationMissing,
  type DistributionDraft,
  type ResourceNameCollision,
} from "@/packages/releases/setting-up-distributions/distribution-draft";
import { DestinationFormSheet } from "@/packages/workspace/connecting-storage/destination-form-sheet";

import { withDestinationError } from "../../../../settings/_components/cdn-destination-error";
import {
  DistributionRequestError,
  distributionsApi,
  requireOk,
  type DistributionsScope,
  type OtaDistributionsData,
} from "./distributions-api";

type CheckedFiles = Pick<DistributionDraft, "format" | "branchName" | "fileIds">;

function useResourceNameCheck(scope: DistributionsScope, draft: CheckedFiles) {
  const intl = useIntl();
  const fileIds = [...draft.fileIds].sort();
  return useQuery({
    queryKey: [
      "ota-distribution-check",
      scope.organizationSlug,
      scope.projectId,
      draft.branchName,
      fileIds,
    ],
    enabled: draft.format === "android_xml" && fileIds.length > 0,
    queryFn: async (): Promise<ResourceNameCollision[]> => {
      const response = await requireOk(
        await distributionsApi().check.$post({
          param: scope,
          json: { fileIds, branchName: draft.branchName },
        }),
        intl.formatMessage(messages.actionFailed),
      );
      const body = (await response.json()) as {
        check: { resourceNameCollisions: ResourceNameCollision[] };
      };
      return body.check.resourceNameCollisions;
    },
  });
}

/** Creates a distribution, and connects storage for it. Mount it when it opens. */
export function WorkspaceCreateDistributionDialog({
  scope,
  data,
  canConnectStorage,
  onDestinationAdded,
  onClose,
  onCreated,
}: {
  scope: DistributionsScope;
  data: OtaDistributionsData;
  /** Whether the server lets this member save a destination. Others choose a saved one. */
  canConnectStorage: boolean;
  /** Reloads the saved destinations. */
  onDestinationAdded: () => Promise<void>;
  onClose: () => void;
  onCreated: (distributionId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [checked, setChecked] = useState<CheckedFiles>({
    format: "json",
    branchName: "",
    fileIds: [],
  });
  const check = useResourceNameCheck(scope, checked);

  async function create(draft: DistributionDraft) {
    const actionFailed = intl.formatMessage(messages.actionFailed);
    let distributionId: string;
    try {
      const response = await requireOk(
        await distributionsApi().$post({ param: scope, json: draft }),
        actionFailed,
      );
      const body = (await response.json()) as { distribution: { id: string } };
      distributionId = body.distribution.id;
    } catch (error) {
      if (!(error instanceof DistributionRequestError)) {
        throw new Error(actionFailed);
      }
      if (error.code === "destination_not_found") {
        await onDestinationAdded();
        throw new DestinationMissing(error.message);
      }
      throw error;
    }
    await onCreated(distributionId);
  }

  return (
    <CreateDistributionDialog
      options={data}
      check={check}
      onDraftChange={setChecked}
      renderStorageDialog={
        canConnectStorage
          ? ({ forDistribution, onClose: closeStorage, onConnected }) => (
              <DestinationFormSheet
                forDistribution={forDistribution}
                onClose={closeStorage}
                onSubmit={async (input) => {
                  const destination = await withDestinationError(
                    client.settings.createCdnDestination(scope.organizationSlug, input),
                  );
                  await onDestinationAdded();
                  onConnected({ id: destination.id, name: destination.name });
                }}
              />
            )
          : undefined
      }
      onClose={onClose}
      onCreate={create}
    />
  );
}
