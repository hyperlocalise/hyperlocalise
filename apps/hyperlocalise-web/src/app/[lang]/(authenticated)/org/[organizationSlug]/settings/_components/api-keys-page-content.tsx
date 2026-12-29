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
import { LoadingRows } from "@/components/ui/loading-shapes";
import { PageHeader } from "@/components/ui/page-header";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PlusIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { CopyOnceDialog } from "@/components/ui/copy-once-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { ViewToolbar, ViewToolbarViews } from "@/components/ui/view-toolbar";
import type { ApiKeyPermission } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage, withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import type { HyperlabClientKey } from "@/packages/hyperlab/managing-keys/key";
import { WorkspaceCreateHyperlabKeyDialog } from "../../hyperlab/_components/hyperlab-keys";
import { WorkspaceHyperlabKeysSection } from "../../hyperlab/_components/hyperlab-keys";
import { WorkspaceRevokeHyperlabKeyDialog } from "../../hyperlab/_components/hyperlab-keys";
import { useHyperlabKeysQuery } from "../../hyperlab/_components/hyperlab-keys";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import { keysSectionMessages } from "@/packages/hyperlab/managing-keys/keys-section.messages";
import type { ApiKey } from "@/packages/workspace/managing-api-keys/api-keys";
import { AllApiKeysTable } from "./all-api-keys-table";
import {
  CreateApiKeyDialog,
  EditApiKeyDialog,
  RevokeApiKeyDialog,
} from "@/packages/workspace/managing-api-keys/api-key-dialogs";
import { apiKeysPageContentMessages } from "@/packages/workspace/managing-api-keys/api-keys.messages";
import { ApiKeysTable } from "@/packages/workspace/managing-api-keys/api-keys-table";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";

const apiKeysQueryKey = (organizationSlug: string) => ["api-keys", organizationSlug];

const API_KEY_VIEWS = ["all", "tokens", "hyperlab"] as const;
type ApiKeyView = (typeof API_KEY_VIEWS)[number];

function parseApiKeyView(value: string | null | undefined): ApiKeyView {
  return API_KEY_VIEWS.find((view) => view === value) ?? "all";
}

const tokenKey = (token: ApiKey) => token.id;

export function ApiKeySettingsPageContent({
  organizationSlug,
  hyperlab = null,
}: {
  organizationSlug: string;
  /** Null when the workspace or the member has no Hyperlab: the page then shows tokens only. */
  hyperlab?: { canWrite: boolean } | null;
}) {
  const intl = useIntl();
  const searchParams = useSearchParams();
  const [pickedView, setPickedView] = useState<ApiKeyView | null>(null);
  const view = hyperlab ? (pickedView ?? parseApiKeyView(searchParams?.get("view"))) : "tokens";
  const [isCreateHyperlabOpen, setIsCreateHyperlabOpen] = useState(false);
  const [revokingHyperlabKey, setRevokingHyperlabKey] = useState<HyperlabClientKey | null>(null);
  const hyperlabKeysQuery = useHyperlabKeysQuery(organizationSlug, hyperlab !== null);
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<ApiKey | null>(null);
  const [createdKey, setCreatedKey] = useState<{ name: string; key: string } | null>(null);
  const [revokingKey, setRevokingKey] = useState<ApiKey | null>(null);

  const apiKeysQuery = useQuery({
    queryKey: apiKeysQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        const body = await goSvcClient.apiKey.list(organizationSlug);
        return body;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(apiKeysPageContentMessages.loadFailed)),
          { cause: error },
        );
      }
    },
  });

  const activeKeys = useMemo(
    () => (apiKeysQuery.data?.apiKeys ?? []).filter((key) => !key.revokedAt),
    [apiKeysQuery.data],
  );
  const done = useDoneMark();
  const revoked = useRemovedRow(activeKeys, tokenKey);
  const shownKeys = revoked.rows;

  const refreshKeys = () =>
    queryClient.invalidateQueries({ queryKey: apiKeysQueryKey(organizationSlug) });

  const available = apiKeysQuery.data?.grantablePermissions ?? [];

  const hyperlabKeys = hyperlabKeysQuery.data ?? [];
  const canCreateHyperlabKey = hyperlab?.canWrite === true;

  function selectView(next: string) {
    const nextView = parseApiKeyView(next);
    setPickedView(nextView);
    const url = new URL(window.location.href);
    url.searchParams.set("view", nextView);
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <SettingsPageBody width="settings" data-testid="page-api-keys">
      <Rows spacing="3u">
        <PageHeader
          titleVisibility="visible"
          title={intl.formatMessage(apiKeysPageContentMessages.pageTitle)}
          description={intl.formatMessage(
            hyperlab
              ? apiKeysPageContentMessages.pageDescriptionWithHyperlab
              : apiKeysPageContentMessages.pageDescription,
          )}
        />
        <Row spacing="2u" align="spaceBetween" alignY="center">
          {hyperlab ? (
            <ViewToolbar variant="page">
              <ViewToolbarViews
                views={[
                  {
                    id: "all",
                    label: intl.formatMessage(apiKeysPageContentMessages.viewAll),
                    kind: "system",
                  },
                  {
                    id: "tokens",
                    label: intl.formatMessage(apiKeysPageContentMessages.viewTokens),
                    kind: "system",
                  },
                  {
                    id: "hyperlab",
                    label: intl.formatMessage(apiKeysPageContentMessages.viewHyperlab),
                    kind: "system",
                  },
                ]}
                selectedViewId={view}
                onSelectView={selectView}
              />
            </ViewToolbar>
          ) : (
            <Title tagName="h2" typographyRole="section-title">
              <FormattedMessage {...apiKeysPageContentMessages.activeKeysTitle} />
            </Title>
          )}
          <Box display="flex" flexSize="fixed" flexWrap="wrap" alignX="end" spacing="1u">
            {view !== "hyperlab" ? (
              <Button
                type="button"

                variant={view === "all" ? "outline" : "default"}
                onClick={() => setIsCreateOpen(true)}
                // The new key starts with every permission the person may grant, so wait for that
                // list: opened before it loads, every box stays empty and the key cannot be made.
                disabled={!apiKeysQuery.isSuccess}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage
                  {...(hyperlab
                    ? apiKeysPageContentMessages.createTokenButton
                    : apiKeysPageContentMessages.createButton)}
                />
              </Button>
            ) : null}
            {view !== "tokens" && canCreateHyperlabKey ? (
              <Button
                type="button"

                onClick={() => setIsCreateHyperlabOpen(true)}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...keysSectionMessages.create} />
              </Button>
            ) : null}
          </Box>
        </Row>

        {view === "hyperlab" ? (
          <WorkspaceHyperlabKeysSection
            organizationSlug={organizationSlug}
            canWrite={canCreateHyperlabKey}
            onCreate={() => setIsCreateHyperlabOpen(true)}
          />
        ) : null}
        {view === "all" && hyperlabKeysQuery.isError ? (
          <HyperlabLoadError
            size="compact"
            error={hyperlabKeysQuery.error}
            onRetry={() => void hyperlabKeysQuery.refetch()}
          />
        ) : null}
        {view !== "hyperlab" ? (
          <Box
            tagName="section"
            aria-label={intl.formatMessage(apiKeysPageContentMessages.sectionAriaLabel)}
          >
            {apiKeysQuery.isLoading || (view === "all" && hyperlabKeysQuery.isLoading) ? (
              <LoadingRows
                label={<FormattedMessage {...apiKeysPageContentMessages.loading} />}
                rows={4}
                value
                frame="outline"
              />
            ) : apiKeysQuery.isError ? (
              <LoadError
                title={<FormattedMessage {...apiKeysPageContentMessages.loadErrorTitle} />}
                description={
                  apiKeysQuery.error instanceof Error
                    ? apiKeysQuery.error.message
                    : intl.formatMessage(apiKeysPageContentMessages.loadErrorFallback)
                }
                onRetry={() => void apiKeysQuery.refetch()}
              />
            ) : view === "all" && shownKeys.length + hyperlabKeys.length > 0 ? (
              <AllApiKeysTable
                organizationSlug={organizationSlug}
                tokens={shownKeys}
                done={done}
                revokedMarkAt={revoked.markAt}
                hyperlabKeys={hyperlabKeys}
                canRevokeHyperlabKeys={canCreateHyperlabKey}
                onEditToken={setEditingKey}
                onRevokeToken={setRevokingKey}
                onRevokeHyperlabKey={setRevokingHyperlabKey}
              />
            ) : shownKeys.length === 0 ? (
              <Rows spacing="1u">
                <Text size="small" weight="medium" tone="content">
                  <FormattedMessage {...apiKeysPageContentMessages.emptyTitle} />
                </Text>
                <Text
                  maxWidth="36rem"
                  lineHeight="loose"
                  wrapStyle="pretty"
                  size="small"
                  tone="subtle"
                >
                  <FormattedMessage {...apiKeysPageContentMessages.emptyDescription} />
                </Text>
              </Rows>
            ) : (
              <>
                <ApiKeysTable
                  tokens={shownKeys}
                  done={done}
                  revokedMarkAt={revoked.markAt}
                  canRevoke
                  editLabel={intl.formatMessage(apiKeysPageContentMessages.edit)}
                  onEdit={setEditingKey}
                  neverUsedLabel={intl.formatMessage(apiKeysPageContentMessages.neverUsed)}
                  revokedLabel=""
                  revokeLabel={intl.formatMessage(apiKeysPageContentMessages.revoke)}
                  onRevoke={setRevokingKey}
                />
                <Box tagName="p" paddingTop="1u" textSize="small" textTone="subtle">
                  <FormattedMessage {...apiKeysPageContentMessages.tableNote} />
                </Box>
              </>
            )}
          </Box>
        ) : null}
      </Rows>

      {isCreateHyperlabOpen ? (
        <WorkspaceCreateHyperlabKeyDialog
          organizationSlug={organizationSlug}
          onClose={() => setIsCreateHyperlabOpen(false)}
        />
      ) : null}
      {revokingHyperlabKey ? (
        <WorkspaceRevokeHyperlabKeyDialog
          key={revokingHyperlabKey.id}
          organizationSlug={organizationSlug}
          apiKey={revokingHyperlabKey}
          onClose={() => setRevokingHyperlabKey(null)}
          onRevoked={() =>
            done.show(
              intl.formatMessage(keysSectionMessages.revokedToast, {
                name: revokingHyperlabKey.name,
              }),
              revokingHyperlabKey.id,
            )
          }
        />
      ) : null}

      {isCreateOpen ? (
        <CreateApiKeyDialog
          available={available}
          onClose={() => setIsCreateOpen(false)}
          onCreate={async ({ name, permissions }) => {
            const { apiKey } = await withGoSvcErrorReason(
              goSvcClient.apiKey.create(organizationSlug, {
                name,
                permissions: permissions as ApiKeyPermission[],
              }),
            );
            setIsCreateOpen(false);
            setCreatedKey({ name, key: apiKey.key });
            void refreshKeys();
          }}
        />
      ) : null}
      {createdKey ? (
        <CopyOnceDialog
          title={<FormattedMessage {...apiKeysPageContentMessages.createdDialogTitle} />}
          description={
            <FormattedMessage {...apiKeysPageContentMessages.createdDialogDescription} />
          }
          label={createdKey.name}
          value={createdKey.key}
          copyLabel={<FormattedMessage {...apiKeysPageContentMessages.copyKey} />}
          onClose={() => setCreatedKey(null)}
        />
      ) : null}
      {editingKey ? (
        <EditApiKeyDialog
          key={editingKey.id}
          apiKey={editingKey}
          available={available}
          onClose={() => setEditingKey(null)}
          onSave={async (permissions) => {
            await withGoSvcErrorReason(
              goSvcClient.apiKey.update(
                organizationSlug,
                editingKey.id,
                permissions as ApiKeyPermission[],
              ),
            );
            setEditingKey(null);
            await refreshKeys();
            done.show(intl.formatMessage(doneMarkMessages.saved), editingKey.id);
          }}
        />
      ) : null}
      {revokingKey ? (
        <RevokeApiKeyDialog
          key={revokingKey.id}
          apiKey={revokingKey}
          onClose={() => setRevokingKey(null)}
          onRevoke={async () => {
            await withGoSvcErrorReason(goSvcClient.apiKey.revoke(organizationSlug, revokingKey.id));
            const apiKey = activeKeys.find(({ id }) => id === revokingKey.id);
            if (apiKey) {
              revoked.remove(apiKey, intl.formatMessage(apiKeysPageContentMessages.revoked));
            }
            setRevokingKey(null);
            void refreshKeys();
          }}
        />
      ) : null}
    </SettingsPageBody>
  );
}
