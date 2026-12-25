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

import { useId, useMemo, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { WarningIcon, CaretDownIcon, LinkBreakIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CollapsibleTrigger } from "@/components/ui/collapsible";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { ItemStack } from "@/components/ui/item";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TypographyMuted } from "@/components/ui/typography";
import { hasCapability } from "@/api/auth/policy";
import { createApiClient } from "@/lib/api-client";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import {
  resolveTmsIntegrationConfigs,
  workspacePipesCmsSlugs,
  workspacePipesSeoToolSlugs,
  type TmsIntegrationConfig,
} from "@/lib/integrations/workspace-integrations";
import { cn } from "@/lib/primitives/cn";
import type {
  ExternalTmsProviderCredentialListItem,
  ExternalTmsProviderCredentialSummary,
} from "@/lib/providers/contracts/external-tms-provider-credential";
import {
  OAUTH_AUTH_MODE,
  PAT_AUTH_MODE,
} from "@/lib/providers/contracts/external-tms-provider-credential";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import { getTmsUserOAuthErrorCopy } from "@/lib/providers/credentials/tms-user-oauth-error-copy";
import {
  IntegrationCategoryLabel,
  IntegrationRow,
  IntegrationRowFrame,
} from "@/packages/integrations/browsing-integrations/integration-row";
import { integrationRowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";
import { cdnDestinationsPageContentMessages } from "@/packages/workspace/connecting-storage/destinations.messages";

import { tmsUserConnectCtaQueryKey } from "../../_hooks/use-tms-user-connect-cta";
import { StorageIntegrationsSection } from "../../settings/_components/storage-integrations-section";
import {
  CollaborationIntegrationsSection,
  CustomerEngagementIntegrationsSection,
  ExperimentationIntegrationsSection,
  GuidelineIntegrationsSection,
  SourceControlIntegrationsSection,
} from "./agent-integrations-section";
import { agentIntegrationsSectionMessages } from "./agent-integrations-section.messages";
import { AhrefsConnectionPanel } from "./ahrefs-connection-panel";
import { integrationsPageContentMessages } from "./integrations-page-content.messages";
import { McpServerConnectionPanel } from "./mcp-server-connection-panel";
import { PipesConnectionPanel } from "./pipes-connection-panel";
import { TmsProviderCredentialPanel } from "./tms-provider-credential-panel";
import { WorkspaceCanvaConnectionPanel } from "./workspace-canva-connection-panel";
import { WorkspaceContentfulConnectionPanel } from "./workspace-contentful-connection-panel";
import { WorkspaceFigmaConnectionPanel } from "./workspace-figma-connection-panel";
import { WorkspaceSanityConnectionPanel } from "./workspace-sanity-connection-panel";
import { WorkspaceSemrushConnectionPanel } from "./workspace-semrush-connection-panel";
import { WorkspaceStoryblokConnectionPanel } from "./workspace-storyblok-connection-panel";
import { WorkspaceWebflowConnectionPanel } from "./workspace-webflow-connection-panel";
import { WorkspaceZendeskConnectionPanel } from "./workspace-zendesk-connection-panel";
import { WorkspaceZernioConnectionPanel } from "./workspace-zernio-connection-panel";

const api = createApiClient();

const INTEGRATION_CATEGORY_IDS = [
  "source-control",
  "collaboration",
  "tms",
  "cms",
  "guidelines",
  "customer-engagement",
  "experimentation",
  "seo-tools",
  "mcp-servers",
  "storage",
] as const;

type IntegrationCategoryId = (typeof INTEGRATION_CATEGORY_IDS)[number];

type IntegrationCategoryFilter = "all" | IntegrationCategoryId;

const PROVIDER_INTEGRATION_CATEGORY_IDS = new Set<IntegrationCategoryId>([
  "tms",
  "cms",
  "experimentation",
  "seo-tools",
  "mcp-servers",
]);

const INTEGRATION_CATEGORY_MESSAGES = {
  "source-control": agentIntegrationsSectionMessages.sourceControlCategory,
  tms: integrationsPageContentMessages.tmsCategory,
  cms: integrationsPageContentMessages.cmsCategory,
  guidelines: agentIntegrationsSectionMessages.guidelinesCategory,
  experimentation: integrationsPageContentMessages.experimentationCategory,
  "seo-tools": integrationsPageContentMessages.seoToolsCategory,
  "mcp-servers": integrationsPageContentMessages.mcpServersCategory,
  storage: cdnDestinationsPageContentMessages.sectionTitle,
  collaboration: agentIntegrationsSectionMessages.collaborationCategory,
  "customer-engagement": agentIntegrationsSectionMessages.customerEngagementCategory,
} as const;

function IntegrationCategorySection({
  categoryId,
  children,
}: {
  categoryId: IntegrationCategoryId;
  children: ReactNode;
}) {
  return (
    <Rows spacing="1.5u">
      <IntegrationCategoryLabel>
        <FormattedMessage {...INTEGRATION_CATEGORY_MESSAGES[categoryId]} />
      </IntegrationCategoryLabel>
      <ItemStack>{children}</ItemStack>
    </Rows>
  );
}

type IntegrationsPageContentProps = {
  organizationSlug: string;
  membershipRole: OrganizationMembershipRole;
  canManageProviderIntegrations: boolean;
  errorCode?: string | null;
};

function canManageIntegrations(role: OrganizationMembershipRole) {
  return hasCapability(role, "integrations:write");
}

function canManageAgents(role: OrganizationMembershipRole) {
  return hasCapability(role, "provider_credentials:write");
}

function useExternalTmsCredentials(organizationSlug: string) {
  return useQuery({
    queryKey: ["external-tms-credentials", organizationSlug],
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["external-tms-provider-credential"].$get({
        param: { organizationSlug },
      });
      if (!res.ok) {
        throw new Error("Couldn't fetch external TMS credentials");
      }

      const data = await res.json();
      return {
        credentials: data.externalTmsProviderCredentials as ExternalTmsProviderCredentialListItem[],
        activeCredential:
          (data.activeExternalTmsProviderCredential as ExternalTmsProviderCredentialSummary | null) ??
          null,
      };
    },
  });
}

function useSaveExternalTmsCredential(
  organizationSlug: string,
  onSaved: () => void,
  onError: (error: Error) => void,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      providerKind: ExternalTmsProviderKind;
      displayName: string;
      secretMaterial: string;
      region?: string;
      baseUrl?: string;
    }) => {
      const res = await api.api.orgs[":organizationSlug"]["external-tms-provider-credential"].$put({
        param: { organizationSlug },
        json: payload,
      });
      if (!res.ok) {
        const error = await res
          .json()
          .catch(() => ({ error: "external_tms_provider_save_failed" }));
        throw new Error(
          "message" in error && typeof error.message === "string"
            ? error.message
            : "Couldn't save external TMS provider",
        );
      }

      const data = await res.json();
      return data.externalTmsProviderCredential;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["external-tms-credentials", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["tms-provider-connection", organizationSlug],
        }),
      ]);
      onSaved();
    },
    onError,
  });
}

function buildTmsOAuthAppPayload(input: {
  displayName: string;
  oauthClientId: string;
  oauthClientSecret: string;
  baseUrl: string;
}) {
  const payload: {
    displayName: string;
    oauthClientId?: string;
    oauthClientSecret?: string;
    baseUrl?: string;
  } = {
    displayName: input.displayName.trim(),
  };

  const oauthClientId = input.oauthClientId.trim();
  const oauthClientSecret = input.oauthClientSecret.trim();
  if (oauthClientId && oauthClientSecret) {
    payload.oauthClientId = oauthClientId;
    payload.oauthClientSecret = oauthClientSecret;
  }

  const baseUrl = input.baseUrl.trim();
  if (baseUrl) {
    payload.baseUrl = baseUrl;
  }

  return payload;
}

function useSaveCrowdinPatSetup(
  organizationSlug: string,
  onSaved: () => void,
  onError: (error: Error) => void,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: { displayName: string; baseUrl?: string }) => {
      const res = await api.api.orgs[":organizationSlug"][
        "external-tms-provider-credential"
      ].crowdin["pat-setup"].$post({
        param: { organizationSlug },
        json: payload,
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "crowdin_pat_setup_failed" }));
        throw new Error(
          "message" in error && typeof error.message === "string"
            ? error.message
            : "Couldn't save Crowdin personal access token settings",
        );
      }

      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["external-tms-credentials", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["tms-provider-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["crowdin-user-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: tmsUserConnectCtaQueryKey(organizationSlug),
        }),
      ]);
      onSaved();
    },
    onError,
  });
}

function useSaveCrowdinOAuthApp(
  organizationSlug: string,
  onSaved: () => void,
  onError: (error: Error) => void,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      displayName: string;
      oauthClientId?: string;
      oauthClientSecret?: string;
      baseUrl?: string;
    }) => {
      const res = await api.api.orgs[":organizationSlug"][
        "external-tms-provider-credential"
      ].crowdin["oauth-app"].$post({
        param: { organizationSlug },
        json: payload,
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "crowdin_oauth_start_failed" }));
        throw new Error(
          "message" in error && typeof error.message === "string"
            ? error.message
            : "Couldn't start Crowdin OAuth",
        );
      }

      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["external-tms-credentials", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["tms-provider-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["crowdin-user-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: tmsUserConnectCtaQueryKey(organizationSlug),
        }),
      ]);
      onSaved();
    },
    onError,
  });
}

function useSavePhraseOAuthApp(
  organizationSlug: string,
  onSaved: () => void,
  onError: (error: Error) => void,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      displayName: string;
      oauthClientId?: string;
      oauthClientSecret?: string;
      baseUrl?: string;
    }) => {
      const res = await api.api.orgs[":organizationSlug"][
        "external-tms-provider-credential"
      ].phrase["oauth-app"].$post({
        param: { organizationSlug },
        json: payload,
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "phrase_oauth_start_failed" }));
        throw new Error(
          "message" in error && typeof error.message === "string"
            ? error.message
            : "Couldn't start Phrase OAuth",
        );
      }

      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["external-tms-credentials", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["tms-provider-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["phrase-user-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: tmsUserConnectCtaQueryKey(organizationSlug),
        }),
      ]);
      onSaved();
    },
    onError,
  });
}

function useSaveLokaliseOAuthApp(
  organizationSlug: string,
  onSaved: () => void,
  onError: (error: Error) => void,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      displayName: string;
      oauthClientId?: string;
      oauthClientSecret?: string;
      baseUrl?: string;
    }) => {
      const res = await api.api.orgs[":organizationSlug"][
        "external-tms-provider-credential"
      ].lokalise["oauth-app"].$post({
        param: { organizationSlug },
        json: payload,
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "lokalise_oauth_start_failed" }));
        throw new Error(
          "message" in error && typeof error.message === "string"
            ? error.message
            : "Couldn't start Lokalise OAuth",
        );
      }

      return res.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["external-tms-credentials", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["tms-provider-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["lokalise-user-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: tmsUserConnectCtaQueryKey(organizationSlug),
        }),
      ]);
      onSaved();
    },
    onError,
  });
}

function TmsIntegrationRow({
  integration,
  credential,
  activeExternalProviderKind,
  organizationSlug,
  userIsAdmin,
  expanded,
  onExpandedChange,
  isLoading = false,
  failure,
  done,
  children,
}: {
  integration: TmsIntegrationConfig;
  credential?: ExternalTmsProviderCredentialListItem;
  activeExternalProviderKind?: ExternalTmsProviderKind | null;
  organizationSlug: string;
  userIsAdmin: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  isLoading?: boolean;
  isLast?: boolean;
  failure?: ReactNode;
  done?: ReactNode;
  children?: ReactNode;
}) {
  const intl = useIntl();
  const isIncluded = integration.providerKind === "native";
  const isConnected = isIncluded || !!credential;
  const isComingSoon = !isIncluded && Boolean(integration.comingSoon);
  const integrationProviderKind =
    integration.providerKind === "native" ? null : integration.providerKind;
  const isBlockedByActiveProvider =
    !isComingSoon &&
    integrationProviderKind !== null &&
    integrationProviderKind !== "crowdin" &&
    Boolean(activeExternalProviderKind) &&
    activeExternalProviderKind !== integrationProviderKind &&
    !isConnected;
  const showPanel = userIsAdmin && !isComingSoon && !isBlockedByActiveProvider;

  return (
    <IntegrationRowFrame
      open={showPanel && expanded}
      onOpenChange={onExpandedChange}
      highlighted={expanded}
      icon={
        "icon" in integration && integration.icon ? (
          <SimpleBrandIcon icon={integration.icon} colored={isConnected && !isComingSoon} />
        ) : (
          <Image src={integration.logo} alt="" width={30} height={30} />
        )
      }
      iconMuted={!isConnected || isComingSoon}
      name={integration.name}
      description={integration.detail}
      nameExtra={
        isIncluded ? (
          <Badge variant="outline">
            <FormattedMessage {...integrationRowMessages.included} />
          </Badge>
        ) : null
      }
      showPanel={showPanel}
      failure={failure}
      done={done}
      action={
        isLoading && !isIncluded && userIsAdmin ? (
          <Skeleton height={8} width={23} aria-hidden />
        ) : isIncluded ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            render={<Link href={`/org/${organizationSlug}/projects`} />}
          >
            {intl.formatMessage(integrationsPageContentMessages.viewProjects)}
          </Button>
        ) : isComingSoon ? (
          <Button type="button" variant="outline" size="sm" disabled>
            <FormattedMessage {...integrationRowMessages.comingSoon} />
          </Button>
        ) : isBlockedByActiveProvider ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabledReason={intl.formatMessage(
              integrationsPageContentMessages.disconnectTmsTooltip,
            )}
          >
            <FormattedMessage {...integrationRowMessages.connect} />
          </Button>
        ) : userIsAdmin && showPanel ? (
          <CollapsibleTrigger
            render={
              <Button type="button" variant={isConnected ? "outline" : "default"} size="sm">
                {isConnected ? (
                  <FormattedMessage {...integrationRowMessages.manage} />
                ) : (
                  <FormattedMessage {...integrationRowMessages.connect} />
                )}
                <CaretDownIcon
                  className={cn("size-3.5 transition-transform", expanded && "rotate-180")}
                />
              </Button>
            }
          />
        ) : isConnected ? (
          <Badge variant="outline">
            <FormattedMessage {...integrationRowMessages.viewOnly} />
          </Badge>
        ) : (
          <TypographyMuted>
            <FormattedMessage {...integrationRowMessages.adminsCanConnect} />
          </TypographyMuted>
        )
      }
    >
      {children}
    </IntegrationRowFrame>
  );
}

function useDeleteExternalTmsCredential(organizationSlug: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (providerKind: ExternalTmsProviderKind) => {
      const res = await api.api.orgs[":organizationSlug"]["external-tms-provider-credential"][
        ":providerKind"
      ].$delete({
        param: { organizationSlug, providerKind },
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "delete_failed" }));
        throw new Error("error" in error ? String(error.error) : "Couldn't disconnect provider");
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["external-tms-credentials", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["tms-provider-connection", organizationSlug],
        }),
      ]);
    },
  });
}

export function IntegrationsPageContent({
  organizationSlug,
  membershipRole,
  canManageProviderIntegrations,
  errorCode,
}: IntegrationsPageContentProps) {
  const intl = useIntl();
  const integrationError = getTmsUserOAuthErrorCopy(errorCode ?? null);
  const [categoryFilter, setCategoryFilter] = useState<IntegrationCategoryFilter>("all");
  const [categoryListRef] = useAutoAnimate<HTMLDivElement>();

  const { data: externalTmsCredentialState, isLoading: isLoadingExternalTms } =
    useExternalTmsCredentials(organizationSlug);
  const externalTmsCredentials = externalTmsCredentialState?.credentials;
  const activeExternalTmsProviderCredential = externalTmsCredentialState?.activeCredential ?? null;
  const [expandedTmsProvider, setExpandedTmsProvider] = useState<ExternalTmsProviderKind | null>(
    null,
  );
  const tmsIntegrations = useMemo<readonly TmsIntegrationConfig[]>(
    () => resolveTmsIntegrationConfigs(intl),
    [intl],
  );
  const tmsFailure = useFailureNotice();
  const tmsDone = useDoneMark();
  const showTmsSaved = () => tmsDone.show(intl.formatMessage(doneMarkMessages.saved), "save");
  const showTmsSaveFailure = (error: Error) => {
    const provider = tmsIntegrations.find((item) => item.providerKind === expandedTmsProvider);
    tmsFailure.show(
      intl.formatMessage(integrationsPageContentMessages.saveTmsFailed, {
        providerName: provider?.name ?? "",
      }),
      error,
    );
  };
  const saveExternalTms = useSaveExternalTmsCredential(
    organizationSlug,
    showTmsSaved,
    showTmsSaveFailure,
  );
  const saveCrowdinOAuthApp = useSaveCrowdinOAuthApp(
    organizationSlug,
    showTmsSaved,
    showTmsSaveFailure,
  );
  const saveCrowdinPatSetup = useSaveCrowdinPatSetup(
    organizationSlug,
    showTmsSaved,
    showTmsSaveFailure,
  );
  const savePhraseOAuthApp = useSavePhraseOAuthApp(
    organizationSlug,
    showTmsSaved,
    showTmsSaveFailure,
  );
  const saveLokaliseOAuthApp = useSaveLokaliseOAuthApp(
    organizationSlug,
    showTmsSaved,
    showTmsSaveFailure,
  );
  const deleteExternalTms = useDeleteExternalTmsCredential(organizationSlug);
  const [tmsDisplayName, setTmsDisplayName] = useState("");
  const [tmsSecret, setTmsSecret] = useState("");
  const [tmsOauthClientId, setTmsOauthClientId] = useState("");
  const [tmsOauthClientSecret, setTmsOauthClientSecret] = useState("");
  const [tmsBaseUrl, setTmsBaseUrl] = useState("");
  const [tmsCrowdinAuthMode, setTmsCrowdinAuthMode] = useState<
    typeof OAUTH_AUTH_MODE | typeof PAT_AUTH_MODE
  >(OAUTH_AUTH_MODE);
  const [disconnectingTmsProvider, setDisconnectingTmsProvider] =
    useState<ExternalTmsProviderKind | null>(null);
  const tmsDisplayNameFieldId = useId();
  const tmsSecretFieldId = useId();
  const tmsOauthClientIdFieldId = useId();
  const tmsOauthClientSecretFieldId = useId();
  const tmsOauthRedirectUriFieldId = useId();
  const tmsBaseUrlFieldId = useId();
  const tmsCrowdinAuthModeFieldId = useId();
  const userIsAdmin = canManageIntegrations(membershipRole);
  const userCanManageAgents = canManageAgents(membershipRole);
  const visibleCategoryIds = INTEGRATION_CATEGORY_IDS.filter(
    (categoryId) =>
      canManageProviderIntegrations || !PROVIDER_INTEGRATION_CATEGORY_IDS.has(categoryId),
  );
  const showCategory = (categoryId: IntegrationCategoryId) =>
    categoryFilter === "all" || categoryFilter === categoryId;

  const disconnectingTmsProviderName = disconnectingTmsProvider
    ? tmsIntegrations.find((integration) => integration.providerKind === disconnectingTmsProvider)
        ?.name
    : null;
  function loadTmsProviderForm(
    providerKind: ExternalTmsProviderKind,
    existingCredential?: ExternalTmsProviderCredentialListItem,
  ) {
    setTmsDisplayName(existingCredential?.displayName ?? "");
    setTmsSecret("");
    setTmsOauthClientId("");
    setTmsOauthClientSecret("");
    setTmsBaseUrl(existingCredential?.baseUrl ?? "");
    setTmsCrowdinAuthMode(
      existingCredential?.providerKind === "crowdin" &&
        (existingCredential.authMode === PAT_AUTH_MODE ||
          existingCredential.authMode === "api_token")
        ? PAT_AUTH_MODE
        : OAUTH_AUTH_MODE,
    );
  }

  function handleTmsExpandedChange(
    providerKind: ExternalTmsProviderKind,
    existingCredential: ExternalTmsProviderCredentialListItem | undefined,
    expanded: boolean,
  ) {
    tmsFailure.clear();
    if (expanded) {
      loadTmsProviderForm(providerKind, existingCredential);
      setExpandedTmsProvider(providerKind);
      return;
    }

    setExpandedTmsProvider(null);
  }

  return (
    <PageShell minWidth="0" data-testid="page-workspace-integrations">
      <PageHeader title={intl.formatMessage(integrationsPageContentMessages.pageTitle)} />

      {integrationError ? (
        <Alert variant="destructive">
          <WarningIcon />
          <AlertTitle>{integrationError.title}</AlertTitle>
          <AlertDescription>{integrationError.description}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs
        value={categoryFilter}
        onValueChange={(value) => setCategoryFilter(value as IntegrationCategoryFilter)}
      >
        <div className="min-w-0 max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="all">
              <FormattedMessage {...integrationsPageContentMessages.categoryFilterAll} />
            </TabsTrigger>
            {visibleCategoryIds.map((categoryId) => (
              <TabsTrigger key={categoryId} value={categoryId}>
                <FormattedMessage {...INTEGRATION_CATEGORY_MESSAGES[categoryId]} />
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <Rows ref={categoryListRef} spacing="3u">
          {showCategory("source-control") ? (
            <IntegrationCategorySection categoryId="source-control">
              <SourceControlIntegrationsSection
                organizationSlug={organizationSlug}
                userCanManage={userCanManageAgents}
                userIsAdmin={userIsAdmin}
              />
            </IntegrationCategorySection>
          ) : null}
          {showCategory("collaboration") ? (
            <IntegrationCategorySection categoryId="collaboration">
              <CollaborationIntegrationsSection
                organizationSlug={organizationSlug}
                userCanManage={userCanManageAgents}
                userIsAdmin={userIsAdmin}
                userCanConnectIssueTrackers={hasCapability(membershipRole, "reviews:approve")}
              />
            </IntegrationCategorySection>
          ) : null}
          {showCategory("tms") && canManageProviderIntegrations ? (
            <IntegrationCategorySection categoryId="tms">
              {tmsIntegrations.map((integration, index) => {
                const tmsCredential =
                  integration.providerKind === "native"
                    ? undefined
                    : externalTmsCredentials?.find(
                        (item) => item.providerKind === integration.providerKind,
                      );

                return (
                  <TmsIntegrationRow
                    key={integration.name}
                    integration={integration}
                    credential={tmsCredential}
                    activeExternalProviderKind={activeExternalTmsProviderCredential?.providerKind}
                    organizationSlug={organizationSlug}
                    userIsAdmin={userIsAdmin}
                    isLoading={isLoadingExternalTms}
                    failure={
                      expandedTmsProvider === integration.providerKind ? tmsFailure.notice : null
                    }
                    done={tmsDone.markAt(integration.providerKind)}
                    isLast={index === tmsIntegrations.length - 1}
                    expanded={
                      integration.providerKind !== "native" &&
                      expandedTmsProvider === integration.providerKind
                    }
                    onExpandedChange={(expanded) => {
                      if (integration.providerKind === "native") {
                        return;
                      }
                      handleTmsExpandedChange(integration.providerKind, tmsCredential, expanded);
                    }}
                  >
                    {userIsAdmin &&
                    integration.providerKind !== "native" &&
                    expandedTmsProvider === integration.providerKind ? (
                      <TmsProviderCredentialPanel
                        providerKind={integration.providerKind}
                        providerName={integration.name}
                        credential={tmsCredential}
                        organizationSlug={organizationSlug}
                        userIsAdmin={userIsAdmin}
                        displayName={tmsDisplayName}
                        onDisplayNameChange={setTmsDisplayName}
                        secret={tmsSecret}
                        onSecretChange={setTmsSecret}
                        crowdinAuthMode={tmsCrowdinAuthMode}
                        onCrowdinAuthModeChange={setTmsCrowdinAuthMode}
                        oauthClientId={tmsOauthClientId}
                        onOauthClientIdChange={setTmsOauthClientId}
                        oauthClientSecret={tmsOauthClientSecret}
                        onOauthClientSecretChange={setTmsOauthClientSecret}
                        baseUrl={tmsBaseUrl}
                        onBaseUrlChange={setTmsBaseUrl}
                        onDisconnect={() => setDisconnectingTmsProvider(integration.providerKind)}
                        onSave={() => {
                          tmsFailure.clear();
                          const oauthPayload = buildTmsOAuthAppPayload({
                            displayName: tmsDisplayName,
                            oauthClientId: tmsOauthClientId,
                            oauthClientSecret: tmsOauthClientSecret,
                            baseUrl: tmsBaseUrl,
                          });

                          if (integration.providerKind === "crowdin") {
                            if (tmsCrowdinAuthMode === PAT_AUTH_MODE) {
                              saveCrowdinPatSetup.mutate(
                                {
                                  displayName: tmsDisplayName.trim(),
                                  ...(tmsBaseUrl.trim() ? { baseUrl: tmsBaseUrl.trim() } : {}),
                                },
                                {
                                  onSuccess: () => {},
                                },
                              );
                              return;
                            }

                            saveCrowdinOAuthApp.mutate(oauthPayload, {
                              onSuccess: () => {
                                setTmsOauthClientId("");
                                setTmsOauthClientSecret("");
                              },
                            });
                            return;
                          }
                          if (integration.providerKind === "phrase") {
                            savePhraseOAuthApp.mutate(oauthPayload, {
                              onSuccess: () => {
                                setTmsOauthClientId("");
                                setTmsOauthClientSecret("");
                              },
                            });
                            return;
                          }
                          if (integration.providerKind === "lokalise") {
                            saveLokaliseOAuthApp.mutate(oauthPayload, {
                              onSuccess: () => {
                                setTmsOauthClientId("");
                                setTmsOauthClientSecret("");
                              },
                            });
                            return;
                          }
                          saveExternalTms.mutate(
                            {
                              providerKind: integration.providerKind,
                              displayName: tmsDisplayName.trim(),
                              secretMaterial: tmsSecret.trim(),
                              ...(tmsCredential?.region ? { region: tmsCredential.region } : {}),
                              ...(tmsBaseUrl.trim() ? { baseUrl: tmsBaseUrl.trim() } : {}),
                            },
                            {
                              onSuccess: () => {
                                setTmsSecret("");
                              },
                            },
                          );
                        }}
                        isSaving={
                          saveExternalTms.isPending ||
                          saveCrowdinOAuthApp.isPending ||
                          saveCrowdinPatSetup.isPending ||
                          savePhraseOAuthApp.isPending ||
                          saveLokaliseOAuthApp.isPending
                        }
                        savedLabel={tmsDone.labelAt("save")}
                        isDisconnecting={deleteExternalTms.isPending}
                        displayNameFieldId={tmsDisplayNameFieldId}
                        secretFieldId={tmsSecretFieldId}
                        oauthClientIdFieldId={tmsOauthClientIdFieldId}
                        oauthClientSecretFieldId={tmsOauthClientSecretFieldId}
                        redirectUriFieldId={tmsOauthRedirectUriFieldId}
                        baseUrlFieldId={tmsBaseUrlFieldId}
                        crowdinAuthModeFieldId={tmsCrowdinAuthModeFieldId}
                      />
                    ) : null}
                  </TmsIntegrationRow>
                );
              })}
            </IntegrationCategorySection>
          ) : null}
          {showCategory("cms") && canManageProviderIntegrations ? (
            <IntegrationCategorySection categoryId="cms">
              <IntegrationRow
                name={intl.formatMessage(
                  integrationsPageContentMessages.contentPublishingFilesName,
                )}
                description={intl.formatMessage(
                  integrationsPageContentMessages.contentPublishingFilesDetail,
                )}
                icon={<IntegrationLogo src={brandLogomarkSrc} />}
                iconMuted
                action="coming-soon"
              />
              <WorkspaceContentfulConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
              />
              <WorkspaceCanvaConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
              />
              <WorkspaceFigmaConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
              />
              <WorkspaceSanityConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
              />
              <WorkspaceWebflowConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
              />
              <WorkspaceStoryblokConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
              />
              <WorkspaceZendeskConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
              />
              {workspacePipesCmsSlugs.map((slug, index) => (
                <PipesConnectionPanel
                  key={slug}
                  organizationSlug={organizationSlug}
                  provider={slug}
                  disabled={!userIsAdmin}
                  isLast={index === workspacePipesCmsSlugs.length - 1}
                />
              ))}
            </IntegrationCategorySection>
          ) : null}
          {showCategory("guidelines") ? (
            <IntegrationCategorySection categoryId="guidelines">
              <GuidelineIntegrationsSection
                organizationSlug={organizationSlug}
                userIsAdmin={userIsAdmin}
              />
            </IntegrationCategorySection>
          ) : null}
          {showCategory("customer-engagement") ? (
            <IntegrationCategorySection categoryId="customer-engagement">
              {canManageProviderIntegrations ? (
                <WorkspaceZernioConnectionPanel
                  organizationSlug={organizationSlug}
                  disabled={!userIsAdmin}
                />
              ) : null}
              <CustomerEngagementIntegrationsSection
                organizationSlug={organizationSlug}
                userIsAdmin={userIsAdmin}
                showPipes={canManageProviderIntegrations}
              />
            </IntegrationCategorySection>
          ) : null}
          {showCategory("experimentation") && canManageProviderIntegrations ? (
            <IntegrationCategorySection categoryId="experimentation">
              <ExperimentationIntegrationsSection organizationSlug={organizationSlug} />
            </IntegrationCategorySection>
          ) : null}
          {showCategory("seo-tools") && canManageProviderIntegrations ? (
            <IntegrationCategorySection categoryId="seo-tools">
              <IntegrationRow
                name={intl.formatMessage(integrationsPageContentMessages.hyperSeoName)}
                description={intl.formatMessage(integrationsPageContentMessages.hyperSeoDetail)}
                icon={<IntegrationLogo src={brandLogomarkSrc} />}
                iconMuted
                action="coming-soon"
              />
              <WorkspaceSemrushConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
              />
              <AhrefsConnectionPanel organizationSlug={organizationSlug} disabled={!userIsAdmin} />
              {workspacePipesSeoToolSlugs.map((slug, index) => (
                <PipesConnectionPanel
                  key={slug}
                  organizationSlug={organizationSlug}
                  provider={slug}
                  disabled={!userIsAdmin}
                  isLast={index === workspacePipesSeoToolSlugs.length - 1}
                />
              ))}
            </IntegrationCategorySection>
          ) : null}
          {showCategory("mcp-servers") && canManageProviderIntegrations ? (
            <IntegrationCategorySection categoryId="mcp-servers">
              <McpServerConnectionPanel
                organizationSlug={organizationSlug}
                disabled={!userIsAdmin}
                isLast
              />
            </IntegrationCategorySection>
          ) : null}
          {showCategory("storage") ? (
            <IntegrationCategorySection categoryId="storage">
              <StorageIntegrationsSection
                organizationSlug={organizationSlug}
                canManage={hasCapability(membershipRole, "projects:write")}
              />
            </IntegrationCategorySection>
          ) : null}
        </Rows>
      </Tabs>

      {canManageProviderIntegrations ? (
        <DeleteDialog
          open={disconnectingTmsProvider !== null}
          onOpenChange={(open) => {
            setDisconnectingTmsProvider(open ? disconnectingTmsProvider : null);
            if (!open) deleteExternalTms.reset();
          }}
          title={intl.formatMessage(integrationsPageContentMessages.disconnectTmsDialogTitle, {
            providerName:
              disconnectingTmsProviderName ??
              intl.formatMessage(integrationsPageContentMessages.disconnectTmsDialogTitleFallback),
          })}
          description={intl.formatMessage(
            integrationsPageContentMessages.disconnectTmsDialogDescription,
            { providerName: disconnectingTmsProviderName ?? "" },
          )}
          warning={intl.formatMessage(integrationsPageContentMessages.disconnectTmsDialogWarning)}
          confirmLabel={intl.formatMessage(integrationsPageContentMessages.disconnectTmsConfirm, {
            providerName: disconnectingTmsProviderName ?? "",
          })}
          icon={LinkBreakIcon}
          pending={deleteExternalTms.isPending}
          failure={
            deleteExternalTms.isError ? (
              <FailureNotice
                title={intl.formatMessage(integrationsPageContentMessages.disconnectTmsFailed, {
                  providerName: disconnectingTmsProviderName ?? "",
                })}
                reason={deleteExternalTms.error.message}
              />
            ) : null
          }
          onConfirm={() => {
            if (!disconnectingTmsProvider) {
              return;
            }

            deleteExternalTms.mutate(disconnectingTmsProvider, {
              onSuccess: () => {
                setDisconnectingTmsProvider(null);
                setExpandedTmsProvider(null);
                tmsDone.show(
                  intl.formatMessage(doneMarkMessages.disconnected),
                  disconnectingTmsProvider,
                );
                setTmsDisplayName("");
                setTmsSecret("");
                setTmsBaseUrl("");
                setTmsCrowdinAuthMode(OAUTH_AUTH_MODE);
              },
            });
          }}
        />
      ) : null}
    </PageShell>
  );
}
