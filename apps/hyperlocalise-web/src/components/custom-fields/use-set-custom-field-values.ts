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
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  CustomFieldTarget,
  CustomFieldValue,
  CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";

import { patchCustomFieldValues } from "./patch-custom-field-values";

/** What the server takes in one request. */
const IDS_PER_REQUEST = 100;

/** The lists and pages that hold jobs or projects with their values. */
const CACHED_UNDER = {
  job: ["jobs", "job"],
  project: ["translation-projects", "translation-project"],
} as const;

/**
 * Gives jobs or projects new values. Every list and page shows them at once, and shows the old ones
 * again when saving fails. Lists don't load again, so a row that people fill in stays where it is.
 */
export function useSetCustomFieldValues(organizationSlug: string, target: CustomFieldTarget) {
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();

  return useCallback(
    async (ids: readonly string[], values: CustomFieldValues) => {
      const keys = CACHED_UNDER[target].map((key) => [key, organizationSlug]);
      const patch = (update: Parameters<typeof patchCustomFieldValues>[1]) => {
        for (const queryKey of keys) {
          queryClient.setQueriesData({ queryKey }, (data: unknown) =>
            patchCustomFieldValues(data, update),
          );
        }
      };
      const changed = new Set(ids);
      const before = new Map<string, CustomFieldValues>();
      patch((id, held) => {
        if (!changed.has(id)) return held;
        if (!before.has(id)) before.set(id, held);
        return { ...held, ...values };
      });
      const undo = (failed: ReadonlySet<string>) =>
        patch((id, held) => {
          const old = before.get(id);
          if (!old || !failed.has(id)) return held;
          // Only what is still ours: people may have changed it again meanwhile.
          const restored: Record<string, CustomFieldValue> = { ...held };
          for (const [fieldId, value] of Object.entries(values)) {
            if (Object.is(held[fieldId], value)) restored[fieldId] = old[fieldId] ?? null;
          }
          return restored;
        });

      for (let start = 0; start < ids.length; start += IDS_PER_REQUEST) {
        const batch = ids.slice(start, start + IDS_PER_REQUEST);
        try {
          await withGoSvcErrorReason(
            client.customField.setValues(organizationSlug, {
              target,
              ids: batch,
              customFields: values,
            }),
          );
        } catch (error) {
          undo(new Set(ids.slice(start)));
          throw error;
        }
      }
      // Loaded again when people come back to them.
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
      }
    },
    [client, organizationSlug, queryClient, target],
  );
}
