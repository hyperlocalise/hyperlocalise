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
import { schema, type DatabaseTransaction } from "@/lib/database/client";
import type {
  OtaDistributionEventDetails,
  OtaDistributionEventKind,
} from "@/lib/database/schema/ota";
import type { OtaDistribution } from "@/lib/database/types";

/** Records a change to a distribution, in the transaction that makes it. */
export async function recordOtaDistributionEvent(
  tx: DatabaseTransaction,
  input: {
    distribution: Pick<OtaDistribution, "id" | "organizationId" | "projectId">;
    kind: OtaDistributionEventKind;
    actorUserId: string | null;
    details?: OtaDistributionEventDetails;
    createdAt?: Date;
  },
): Promise<void> {
  await tx.insert(schema.otaDistributionEvents).values({
    organizationId: input.distribution.organizationId,
    projectId: input.distribution.projectId,
    distributionId: input.distribution.id,
    kind: input.kind,
    actorUserId: input.actorUserId,
    details: input.details ?? {},
    ...(input.createdAt ? { createdAt: input.createdAt } : {}),
  });
}
