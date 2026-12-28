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
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { IntercomHelpCenterSummary } from "@/lib/intercom/articles-api";
import { isIntercomRestEndpoint } from "@/lib/intercom/constants";
import { uniqueLocales } from "@/packages/automations/choosing-content/source-language-field";

function resolveIntercomFormLocales(input: {
  helpCenterLocales: readonly string[];
  collectionLocales: readonly string[];
  sourceLocale: string;
}): string[] {
  if (input.helpCenterLocales.length > 0) {
    return [...input.helpCenterLocales];
  }
  if (input.collectionLocales.length > 0) {
    return [...input.collectionLocales];
  }
  const sourceLocale = input.sourceLocale.trim();
  return sourceLocale ? [sourceLocale] : [];
}

export function applyIntercomHelpCenter(
  form: WorkspaceAutomationFormState,
  center: IntercomHelpCenterSummary,
): WorkspaceAutomationFormState {
  const nextSourceLocale = center.defaultLocale?.trim() || form.intercomSourceLocale.trim() || "en";
  return {
    ...form,
    intercomHelpCenterId: center.id,
    intercomHelpCenterLocales: resolveIntercomFormLocales({
      helpCenterLocales: center.locales ?? [],
      collectionLocales: [],
      sourceLocale: nextSourceLocale,
    }),
    intercomSourceLocale: nextSourceLocale,
    intercomCollectionIds: [],
  };
}

/** What the Intercom tool can choose from: Help Centers and the collections of the chosen one. */
export function useIntercomContent({
  organizationSlug,
  form,
  intercomConnected,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  intercomConnected: boolean;
}) {
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const canLoad = form.intercomEnabled && intercomConnected;
  const helpCentersQuery = useQuery({
    queryKey: ["intercom-help-centers", organizationSlug],
    enabled: canLoad && !goSvcLoading,
    queryFn: async ({ signal }) => {
      try {
        const body = await goSvcClient.cms.listIntercomHelpCenters(organizationSlug, { signal });
        return {
          restEndpoint: isIntercomRestEndpoint(body.restEndpoint) ? body.restEndpoint : null,
          helpCenters: body.helpCenters,
        };
      } catch {
        throw new Error("Couldn't load Intercom help centers");
      }
    },
  });

  const canLoadCollections = canLoad && Boolean(form.intercomHelpCenterId);
  const collectionsQuery = useQuery({
    queryKey: ["intercom-collections", organizationSlug, form.intercomHelpCenterId],
    enabled: canLoadCollections && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const body = await goSvcClient.cms.listIntercomCollections(
        organizationSlug,
        form.intercomHelpCenterId,
        { signal },
      );
      return body.collections;
    },
  });

  const helpCenters = useMemo(
    () => helpCentersQuery.data?.helpCenters ?? [],
    [helpCentersQuery.data?.helpCenters],
  );
  const selectedHelpCenter = helpCenters.find(
    (center) => String(center.id) === String(form.intercomHelpCenterId),
  );
  const connectedRestEndpoint = helpCentersQuery.data?.restEndpoint;

  return {
    canLoad,
    canLoadCollections,
    collectionsQuery,
    connectedRestEndpoint,
    helpCenters,
    helpCentersQuery,
    selectedHelpCenter,
  };
}

/**
 * Picks the first Help Center, and keeps the region and languages the same as in Intercom.
 *
 * It runs for as long as the tool is in the list, because its settings are not always on screen.
 */
export function useIntercomDefaults({
  onChange,
  ...input
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  intercomConnected: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const { form, intercomConnected } = input;
  const { collectionsQuery, connectedRestEndpoint, helpCenters, selectedHelpCenter } =
    useIntercomContent(input);

  useEffect(() => {
    if (!connectedRestEndpoint || connectedRestEndpoint === form.intercomRestEndpoint) {
      return;
    }
    onChange({
      ...form,
      intercomRestEndpoint: connectedRestEndpoint,
    });
  }, [connectedRestEndpoint, form, form.intercomRestEndpoint, onChange]);

  useEffect(() => {
    if (!form.intercomEnabled || !intercomConnected || form.intercomHelpCenterId.trim()) {
      return;
    }
    const firstHelpCenter = helpCenters[0];
    if (!firstHelpCenter) {
      return;
    }
    onChange(applyIntercomHelpCenter(form, firstHelpCenter));
  }, [form, helpCenters, intercomConnected, onChange]);

  useEffect(() => {
    if (!form.intercomHelpCenterId) {
      return;
    }

    const nextLocales = resolveIntercomFormLocales({
      helpCenterLocales: selectedHelpCenter?.locales ?? [],
      collectionLocales: uniqueLocales(
        (collectionsQuery.data ?? []).flatMap((collection) => collection.locales),
      ),
      sourceLocale: selectedHelpCenter?.defaultLocale || form.intercomSourceLocale,
    });
    if (nextLocales.length === 0) {
      return;
    }

    const localesUnchanged =
      nextLocales.length === form.intercomHelpCenterLocales.length &&
      nextLocales.every((locale) => form.intercomHelpCenterLocales.includes(locale));
    const currentSourceLocale = form.intercomSourceLocale.trim();
    const nextSourceLocale = nextLocales.includes(currentSourceLocale)
      ? currentSourceLocale
      : selectedHelpCenter?.defaultLocale?.trim() || nextLocales[0] || currentSourceLocale;
    if (localesUnchanged && nextSourceLocale === form.intercomSourceLocale) {
      return;
    }

    onChange({
      ...form,
      intercomHelpCenterLocales: [...nextLocales],
      intercomSourceLocale: nextSourceLocale,
    });
  }, [collectionsQuery.data, form, selectedHelpCenter, onChange]);
}
