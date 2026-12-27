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
import { useIntl } from "react-intl";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { goSvcErrorMessage, withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  CustomField,
  CustomFieldDraft,
} from "@/packages/custom-fields/defining-fields/custom-field";

import { customFieldsMessages as messages } from "./custom-fields.messages";

const NO_FIELDS: CustomField[] = [];

/**
 * The workspace's own fields, and what the dialogs and the settings page do to them. Outside
 * vendors never see them, so for them nothing is loaded.
 */
export function useCustomFields(organizationSlug: string, { enabled = true } = {}) {
  const intl = useIntl();
  const session = useOptionalAppShellSession();
  const isVendor = session?.isVendor ?? false;
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const queryKey = ["custom-fields", organizationSlug] as const;
  const query = useQuery({
    queryKey,
    enabled: enabled && !isVendor,
    queryFn: async () => {
      try {
        return await client.customField.list(organizationSlug);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  const change = (update: (fields: CustomField[]) => CustomField[]) =>
    queryClient.setQueryData<CustomField[]>(queryKey, (fields) => fields && update(fields));
  const replace = (field: CustomField) =>
    change((fields) => fields.map((item) => (item.id === field.id ? field : item)));

  return {
    query,
    fields: query.data ?? NO_FIELDS,
    /** Managers set the fields up. The server checks it too. */
    canManage: !isVendor && (session?.canManageJobs ?? false),
    actions: {
      save: async (draft: CustomFieldDraft, field: CustomField | null) => {
        if (!field) {
          const added = await withGoSvcErrorReason(
            client.customField.create(organizationSlug, draft),
          );
          change((fields) => [...fields, added]);
          return added;
        }
        const { type: _type, ...body } = draft;
        const saved = await withGoSvcErrorReason(
          client.customField.update(organizationSlug, field.id, body),
        );
        replace(saved);
        return saved;
      },
      remove: async (field: CustomField) => {
        await withGoSvcErrorReason(client.customField.delete(organizationSlug, field.id));
        change((fields) => fields.filter((item) => item.id !== field.id));
      },
      /** Moves them at once, and back when it fails. */
      reorder: async (fieldIds: string[]) => {
        const before = queryClient.getQueryData<CustomField[]>(queryKey);
        change((fields) =>
          fields.toSorted((a, b) => fieldIds.indexOf(a.id) - fieldIds.indexOf(b.id)),
        );
        try {
          await withGoSvcErrorReason(client.customField.order(organizationSlug, fieldIds));
        } catch (error) {
          queryClient.setQueryData(queryKey, before);
          void queryClient.invalidateQueries({ queryKey });
          throw error;
        }
      },
      loadUsage: (field: CustomField) => client.customField.usage(organizationSlug, field.id),
      addOption: async (field: CustomField, name: string) => {
        const option = await withGoSvcErrorReason(
          client.customField.addOption(organizationSlug, field.id, name),
        );
        change((fields) =>
          fields.map((item) =>
            item.id === field.id && !item.options.some((known) => known.id === option.id)
              ? { ...item, options: [...item.options, option] }
              : item,
          ),
        );
        return option;
      },
    },
  };
}
