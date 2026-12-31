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

import { useMemo } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { BrandLogomark } from "@/components/brand/brand-logomark";
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { createApiClient } from "@/lib/api-client";
import { resolveTmsIntegrationConfigs } from "@/lib/integrations/workspace-integrations";
import { CROWDIN_OAUTH_SCOPE_GUIDE } from "@/lib/providers/adapters/crowdin/crowdin-oauth-scopes";
import { PHRASE_OAUTH_SCOPE_GUIDE } from "@/lib/providers/adapters/phrase/phrase-oauth-scopes";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import { SUPPORT_EMAIL } from "@/lib/support-contact";
import type { TranslationSystemInput } from "@/packages/integrations/connecting-translation-systems/tms-provider-credential-panel";
import {
  TranslationSystemsList,
  type TranslationSystem,
} from "@/packages/integrations/connecting-translation-systems/translation-systems-list";

import { tmsUserConnectCtaQueryKey } from "../../_hooks/use-tms-user-connect-cta";
import { integrationsPageContentMessages as messages } from "./integrations-page-content.messages";
import { readApiFailure } from "./read-api-failure";

const credentialsApi =
  createApiClient().api.orgs[":organizationSlug"]["external-tms-provider-credential"];

const OAUTH_SCOPES: Partial<Record<ExternalTmsProviderKind, TranslationSystemScopes>> = {
  crowdin: CROWDIN_OAUTH_SCOPE_GUIDE,
  phrase: PHRASE_OAUTH_SCOPE_GUIDE,
};

type TranslationSystemScopes = Extract<
  TranslationSystem,
  { oauthRedirectUri: string }
>["oauthScopes"];

function oauthRedirectUri(organizationSlug: string, kind: ExternalTmsProviderKind) {
  return typeof window === "undefined"
    ? ""
    : `${window.location.origin}/api/orgs/${encodeURIComponent(organizationSlug)}/external-tms-provider-credential/${kind}/oauth/callback`;
}

/** Saves a connection with the request of its system and of how people sign in to it. */
async function saveCredential(
  organizationSlug: string,
  providerKind: ExternalTmsProviderKind,
  region: string | null,
  { method, ...input }: TranslationSystemInput,
) {
  const param = { organizationSlug };
  if (method === "pat") {
    return credentialsApi.crowdin["pat-setup"].$post({ param, json: input });
  }
  if ("secret" in input) {
    const { secret, ...json } = input;
    return credentialsApi.$put({
      param,
      json: { providerKind, secretMaterial: secret, ...json, ...(region ? { region } : {}) },
    });
  }
  switch (providerKind) {
    case "crowdin":
      return credentialsApi.crowdin["oauth-app"].$post({ param, json: input });
    case "phrase":
      return credentialsApi.phrase["oauth-app"].$post({ param, json: input });
    case "lokalise":
      return credentialsApi.lokalise["oauth-app"].$post({ param, json: input });
    case "smartling":
      throw new Error("Smartling connects with an API token");
  }
}

export function WorkspaceTranslationSystemsList({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const externalTmsEnabled = useExternalTmsEnabled();
  const credentialsKey = ["external-tms-credentials", organizationSlug];
  const credentialsQuery = useQuery({
    queryKey: credentialsKey,
    enabled: externalTmsEnabled,
    queryFn: async () => {
      const response = await credentialsApi.$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new Error("Couldn't fetch external TMS credentials");
      }
      const body = await response.json();
      return {
        credentials: body.externalTmsProviderCredentials,
        active: body.activeExternalTmsProviderCredential ?? null,
      };
    },
  });
  // While TMSs are off, a saved one still counts as an integration, so people can disconnect it.
  const savedKindsQuery = useQuery({
    queryKey: [...credentialsKey, "saved"],
    enabled: !externalTmsEnabled && !disabled,
    queryFn: async () => {
      const response = await credentialsApi.saved.$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new Error("Couldn't fetch saved external TMS credentials");
      }
      return (await response.json()).providerKinds;
    },
  });
  const credentials = credentialsQuery.data?.credentials;
  const configs = useMemo(() => resolveTmsIntegrationConfigs(intl), [intl]);

  const systems = configs.map((config): TranslationSystem => {
    const { name, detail } = config;
    if (config.providerKind === "native") {
      return {
        kind: "native",
        name,
        detail,
        logo: <BrandLogomark alt="" width={20} height={20} />,
      };
    }
    const kind = config.providerKind;
    const credential = credentials?.find((item) => item.providerKind === kind);
    return {
      kind,
      name,
      detail,
      logo: config.icon ? (
        <SimpleBrandIcon icon={config.icon} colored />
      ) : (
        <IntegrationLogo src={config.logo} />
      ),
      comingSoon: config.comingSoon,
      credential,
      oauthScopes: OAUTH_SCOPES[kind],
      oauthRedirectUri: oauthRedirectUri(organizationSlug, kind),
    };
  });

  /** Fetches again what depends on which systems are connected. */
  const refresh = (queryKeys: readonly (readonly string[])[] = []) =>
    Promise.all(
      [credentialsKey, ["tms-provider-connection", organizationSlug], ...queryKeys].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    );

  /** A draft to us, for a workspace that can't connect a system by itself. */
  const askLink = (tms: string) => {
    const values = { tms, workspace: organizationSlug };
    const subject = encodeURIComponent(intl.formatMessage(messages.tmsRequestSubject, values));
    const body = encodeURIComponent(intl.formatMessage(messages.tmsRequestBody, values));
    return <a href={`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`} />;
  };

  return (
    <TranslationSystemsList
      askLink={externalTmsEnabled ? undefined : askLink}
      savedKinds={savedKindsQuery.data}
      systems={systems}
      activeKind={credentialsQuery.data?.active?.providerKind ?? null}
      canManage={!disabled}
      isLoading={credentialsQuery.isLoading || savedKindsQuery.isLoading}
      projectsLink={<OrgNavLink href={`/org/${organizationSlug}/projects`} />}
      onSave={async (kind, input) => {
        const region = credentials?.find((item) => item.providerKind === kind)?.region ?? null;
        const response = await saveCredential(organizationSlug, kind, region, input);
        if (!response.ok) {
          throw new Error((await readApiFailure(response)).message ?? "");
        }
        // Every member signs in to these with an account of their own.
        await refresh(
          input.method === "api_token"
            ? []
            : [
                [`${kind}-user-connection`, organizationSlug],
                tmsUserConnectCtaQueryKey(organizationSlug),
              ],
        );
      }}
      onDisconnect={async (providerKind) => {
        const response = await credentialsApi[":providerKind"].$delete({
          param: { organizationSlug, providerKind },
        });
        if (!response.ok) {
          throw new Error((await readApiFailure(response)).error ?? "");
        }
        await refresh();
      }}
    />
  );
}
