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
import { useEffect } from "react";

import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  MailchimpContent,
  type MailchimpContentKind,
} from "@/packages/automations/choosing-content/mailchimp-content";

import { toLoadedContent } from "./to-loaded-content";

export type MailchimpTreeSelection = Record<MailchimpContentKind, string[]>;

export const MAILCHIMP_TREE_FIELDS: Record<
  MailchimpContentKind,
  "mailchimpCampaignIds" | "mailchimpTemplateIds"
> = {
  campaign: "mailchimpCampaignIds",
  template: "mailchimpTemplateIds",
};

export function pruneMailchimpTreeSelection(
  form: WorkspaceAutomationFormState,
  kind: MailchimpContentKind,
  idsToRemove: readonly string[],
): WorkspaceAutomationFormState {
  const field = MAILCHIMP_TREE_FIELDS[kind];
  const remove = new Set(idsToRemove);
  const nextIds = form[field].filter((id) => !remove.has(id));
  if (nextIds.length === form[field].length) {
    return form;
  }
  return { ...form, [field]: nextIds };
}

export function toggleMailchimpTreeSelection(
  form: WorkspaceAutomationFormState,
  kind: MailchimpContentKind,
  id: string,
): WorkspaceAutomationFormState {
  const field = MAILCHIMP_TREE_FIELDS[kind];
  const ids = form[field];
  return {
    ...form,
    [field]: ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
  };
}

/** Loads what Mailchimp has for the package's `MailchimpContent`. */
export function MailchimpResourceTree({
  organizationSlug,
  enabled,
  connected,
  selection,
  disabled,
  onToggle,
  onPruneSelection,
}: {
  organizationSlug: string;
  enabled: boolean;
  connected: boolean;
  selection: MailchimpTreeSelection;
  disabled?: boolean;
  onToggle: (kind: MailchimpContentKind, id: string) => void;
  onPruneSelection?: (kind: MailchimpContentKind, ids: string[]) => void;
}) {
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const libraryQuery = useQuery({
    queryKey: ["mailchimp-library", organizationSlug],
    enabled: enabled && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { library } = await goSvcClient.marketing.mailchimpLibrary(organizationSlug, {
        signal,
      });
      return library;
    },
  });

  useEffect(() => {
    const loaded = libraryQuery.data;
    if (!loaded || !onPruneSelection) {
      return;
    }
    const unsupportedTemplateIds = loaded.unsupportedTemplates.map((item) => item.id);
    const stale = selection.template.filter((id) => unsupportedTemplateIds.includes(id));
    if (stale.length > 0) {
      onPruneSelection("template", stale);
    }
  }, [libraryQuery.data, onPruneSelection, selection.template]);

  return (
    <MailchimpContent
      library={toLoadedContent(libraryQuery, enabled && goSvcLoading)}
      connected={connected}
      selection={selection}
      disabled={disabled}
      onToggle={onToggle}
    />
  );
}
