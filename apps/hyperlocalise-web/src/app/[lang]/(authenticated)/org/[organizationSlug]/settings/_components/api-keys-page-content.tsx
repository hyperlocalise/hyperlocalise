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
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckIcon, CopyIcon, PlusIcon, ProhibitIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import type { ApiKeyPermission } from "@/lib/go-svc/go-svc-client.types";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyH4, TypographyP } from "@/components/ui/typography";
import { ViewToolbar, ViewToolbarViews } from "@/components/ui/view-toolbar";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import type { HyperlabClientKey } from "../../hyperlab/_components/hyperlab-api";
import {
  CreateHyperlabKeyDialog,
  HyperlabKeysSection,
  RevokeHyperlabKeyDialog,
  useHyperlabKeysQuery,
} from "../../hyperlab/_components/hyperlab-keys";
import { hyperlabKeysMessages } from "../../hyperlab/_components/hyperlab-keys.messages";
import { HyperlabLoadError } from "../../hyperlab/_components/hyperlab-ui";
import { type AccessTokenSummary } from "./access-token-lifecycle";
import { AllApiKeysTable } from "./all-api-keys-table";
import { apiKeysPageContentMessages } from "./api-keys-page-content.messages";
import { SettingsAccessTokenTable } from "./settings-access-token-table";
import { SettingsPageBody, SettingsPageHeader } from "./settings-page-chrome";

const apiKeysQueryKey = (organizationSlug: string) => ["api-keys", organizationSlug];

const API_KEY_VIEWS = ["all", "tokens", "hyperlab"] as const;
type ApiKeyView = (typeof API_KEY_VIEWS)[number];

function parseApiKeyView(value: string | null | undefined): ApiKeyView {
  return API_KEY_VIEWS.find((view) => view === value) ?? "all";
}

const scopeRows = [
  { label: "jobs", read: "jobs:read", write: "jobs:write" },
  { label: "files", read: "files:read", write: "files:write" },
  { label: "memories", read: "memories:read", write: "memories:write" },
  { label: "reports", read: "reports:read", write: null },
] as const;

function PermissionSelector({
  value,
  available,
  onChange,
}: {
  value: string[];
  available: string[];
  onChange: (value: string[]) => void;
}) {
  const intl = useIntl();
  function toggle(scope: string) {
    onChange(value.includes(scope) ? value.filter((item) => item !== scope) : [...value, scope]);
  }
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">
        <FormattedMessage {...apiKeysPageContentMessages.permissionsLabel} />
      </legend>
      <p className="text-sm text-muted-foreground">
        <FormattedMessage {...apiKeysPageContentMessages.permissionsHelp} />
      </p>
      <div className="overflow-hidden rounded-lg border border-border">
        <div className="grid grid-cols-[1fr_4rem_4rem] bg-muted px-3 py-2 text-xs font-medium text-muted-foreground">
          <FormattedMessage {...apiKeysPageContentMessages.resource} />
          <FormattedMessage {...apiKeysPageContentMessages.read} />
          <FormattedMessage {...apiKeysPageContentMessages.write} />
        </div>
        {scopeRows.map((row) => (
          <div
            key={row.label}
            className="grid grid-cols-[1fr_4rem_4rem] items-center border-t border-border px-3 py-2.5 text-sm"
          >
            <span>{intl.formatMessage(apiKeysPageContentMessages[row.label])}</span>
            {[row.read, row.write].map((scope, index) =>
              scope ? (
                <input
                  key={scope}
                  type="checkbox"
                  className="size-4 accent-primary"
                  aria-label={scope}
                  checked={value.includes(scope)}
                  disabled={!available.includes(scope) && !value.includes(scope)}
                  onChange={() => toggle(scope)}
                />
              ) : (
                <span key={index} className="text-muted-foreground">
                  —
                </span>
              ),
            )}
          </div>
        ))}
      </div>
    </fieldset>
  );
}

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
  const [permissions, setPermissions] = useState<string[]>([]);
  const [editingKey, setEditingKey] = useState<AccessTokenSummary | null>(null);
  const [editPermissions, setEditPermissions] = useState<string[]>([]);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);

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

  const createKey = useMutation({
    mutationFn: async (name: string) => {
      try {
        return await goSvcClient.apiKey.create(organizationSlug, {
          name,
          permissions: permissions as ApiKeyPermission[],
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(apiKeysPageContentMessages.createFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async (data) => {
      setCreatedKey(data.apiKey.key);
      setNewKeyName("");
      await queryClient.invalidateQueries({ queryKey: apiKeysQueryKey(organizationSlug) });
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const updateKey = useMutation({
    mutationFn: async () => {
      if (!editingKey) return;
      try {
        await goSvcClient.apiKey.update(
          organizationSlug,
          editingKey.id,
          editPermissions as ApiKeyPermission[],
        );
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(apiKeysPageContentMessages.updateFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      setEditingKey(null);
      await queryClient.invalidateQueries({ queryKey: apiKeysQueryKey(organizationSlug) });
      toast.success(intl.formatMessage(apiKeysPageContentMessages.updated));
    },
    onError: (error) => toast.error(error.message),
  });

  const revokeKey = useMutation({
    mutationFn: async (apiKeyId: string) => {
      try {
        await goSvcClient.apiKey.revoke(organizationSlug, apiKeyId);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(apiKeysPageContentMessages.revokeFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      setRevokingKeyId(null);
      await queryClient.invalidateQueries({ queryKey: apiKeysQueryKey(organizationSlug) });
      toast.success(intl.formatMessage(apiKeysPageContentMessages.revokedToast));
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  function handleCreateSubmit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    createKey.mutate(newKeyName.trim());
  }

  function handleCopyKey(key: string) {
    navigator.clipboard
      .writeText(key)
      .then(() => {
        setCopied(true);
        toast.success(intl.formatMessage(apiKeysPageContentMessages.copiedToast));
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {
        toast.error(intl.formatMessage(apiKeysPageContentMessages.copyFailedToast));
      });
  }

  function handleCloseCreateDialog() {
    setIsCreateOpen(false);
    setCreatedKey(null);
    setCopied(false);
    setNewKeyName("");
    setPermissions([]);
  }

  const apiKeys = apiKeysQuery.data?.apiKeys ?? [];
  const available = apiKeysQuery.data?.grantablePermissions ?? [];
  const activeKeys = apiKeys.filter((k) => !k.revokedAt);

  const hyperlabKeys = hyperlabKeysQuery.data ?? [];
  const canCreateHyperlabKey = hyperlab?.canWrite === true;

  function selectView(next: string) {
    const nextView = parseApiKeyView(next);
    setPickedView(nextView);
    const url = new URL(window.location.href);
    url.searchParams.set("view", nextView);
    window.history.replaceState(window.history.state, "", url);
  }

  function startEditing(token: AccessTokenSummary) {
    setEditingKey(token);
    setEditPermissions([...token.permissions]);
  }

  return (
    <SettingsPageBody width="settings" data-testid="page-api-keys">
      <Rows spacing="3u">
        <SettingsPageHeader
          title={intl.formatMessage(apiKeysPageContentMessages.pageTitle)}
          description={intl.formatMessage(
            hyperlab
              ? apiKeysPageContentMessages.pageDescriptionWithHyperlab
              : apiKeysPageContentMessages.pageDescription,
          )}
          visible
        />
        <Row spacing="2u" align="spaceBetween" alignY="center">
          {hyperlab ? (
            <ViewToolbar className="min-w-0 bg-transparent px-0">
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
            <TypographyH4 className="pb-0">
              <FormattedMessage {...apiKeysPageContentMessages.activeKeysTitle} />
            </TypographyH4>
          )}
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            {view !== "hyperlab" ? (
              <Button
                type="button"
                className="shrink-0"
                variant={view === "all" ? "outline" : "default"}
                onClick={() => {
                  setPermissions([...available]);
                  setIsCreateOpen(true);
                }}
                // The new key starts with every permission the person may grant, so wait for that
                // list: opened before it loads, every box stays empty and the key cannot be made.
                disabled={createKey.isPending || !apiKeysQuery.isSuccess}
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
                className="shrink-0"
                onClick={() => setIsCreateHyperlabOpen(true)}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...hyperlabKeysMessages.create} />
              </Button>
            ) : null}
          </div>
        </Row>

        {view === "hyperlab" ? (
          <HyperlabKeysSection
            organizationSlug={organizationSlug}
            canWrite={canCreateHyperlabKey}
            onCreate={() => setIsCreateHyperlabOpen(true)}
          />
        ) : null}
        {view === "all" && hyperlabKeysQuery.isError ? (
          <HyperlabLoadError
            error={hyperlabKeysQuery.error}
            onRetry={() => void hyperlabKeysQuery.refetch()}
          />
        ) : null}
        {view !== "hyperlab" ? (
          <section aria-label={intl.formatMessage(apiKeysPageContentMessages.sectionAriaLabel)}>
            {apiKeysQuery.isLoading || (view === "all" && hyperlabKeysQuery.isLoading) ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...apiKeysPageContentMessages.loading} />
              </TypographyP>
            ) : apiKeysQuery.isError ? (
              <Rows spacing="0.5u">
                <TypographyP size="small" weight="medium" tone="critical">
                  <FormattedMessage {...apiKeysPageContentMessages.loadErrorTitle} />
                </TypographyP>
                <TypographyP size="small" tone="subtle">
                  {apiKeysQuery.error instanceof Error
                    ? apiKeysQuery.error.message
                    : intl.formatMessage(apiKeysPageContentMessages.loadErrorFallback)}
                </TypographyP>
              </Rows>
            ) : view === "all" && activeKeys.length + hyperlabKeys.length > 0 ? (
              <AllApiKeysTable
                organizationSlug={organizationSlug}
                tokens={activeKeys}
                hyperlabKeys={hyperlabKeys}
                canRevokeHyperlabKeys={canCreateHyperlabKey}
                onEditToken={startEditing}
                onRevokeToken={(token) => setRevokingKeyId(token.id)}
                onRevokeHyperlabKey={setRevokingHyperlabKey}
              />
            ) : activeKeys.length === 0 ? (
              <Rows spacing="1u">
                <TypographyP size="small" weight="medium" tone="content">
                  <FormattedMessage {...apiKeysPageContentMessages.emptyTitle} />
                </TypographyP>
                <TypographyP
                  className="max-w-xl leading-6"
                  wrapStyle="pretty"
                  size="small"
                  tone="subtle"
                >
                  <FormattedMessage {...apiKeysPageContentMessages.emptyDescription} />
                </TypographyP>
              </Rows>
            ) : (
              <>
                <SettingsAccessTokenTable
                  tokens={activeKeys}
                  canRevoke
                  editLabel={intl.formatMessage(apiKeysPageContentMessages.edit)}
                  onEdit={startEditing}
                  neverUsedLabel={intl.formatMessage(apiKeysPageContentMessages.neverUsed)}
                  revokedLabel=""
                  revokeLabel={intl.formatMessage(apiKeysPageContentMessages.revoke)}
                  onRevoke={(token) => setRevokingKeyId(token.id)}
                  revokePending={revokeKey.isPending}
                />
                <p className="mt-2 text-sm leading-5 text-muted-foreground">
                  <FormattedMessage {...apiKeysPageContentMessages.tableNote} />
                </p>
              </>
            )}
          </section>
        ) : null}
      </Rows>

      {isCreateHyperlabOpen ? (
        <CreateHyperlabKeyDialog
          organizationSlug={organizationSlug}
          onClose={() => setIsCreateHyperlabOpen(false)}
        />
      ) : null}
      {revokingHyperlabKey ? (
        <RevokeHyperlabKeyDialog
          key={revokingHyperlabKey.id}
          organizationSlug={organizationSlug}
          apiKey={revokingHyperlabKey}
          onClose={() => setRevokingHyperlabKey(null)}
        />
      ) : null}

      <Dialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseCreateDialog();
          else setIsCreateOpen(true);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {createdKey ? (
                <FormattedMessage {...apiKeysPageContentMessages.createdDialogTitle} />
              ) : (
                <FormattedMessage {...apiKeysPageContentMessages.createDialogTitle} />
              )}
            </DialogTitle>
            <DialogDescription>
              {createdKey ? (
                <FormattedMessage {...apiKeysPageContentMessages.createdDialogDescription} />
              ) : (
                <FormattedMessage {...apiKeysPageContentMessages.createDialogDescription} />
              )}
            </DialogDescription>
          </DialogHeader>

          {createdKey ? (
            <div className="grid gap-4">
              <div className="relative">
                <Input readOnly value={createdKey} className="pr-24 font-mono text-sm" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="absolute top-1/2 right-2 -translate-y-1/2"
                  onClick={() => handleCopyKey(createdKey)}
                >
                  {copied ? (
                    <>
                      <CheckIcon className="size-4" />
                      <FormattedMessage {...apiKeysPageContentMessages.copied} />
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-4" />
                      <FormattedMessage {...apiKeysPageContentMessages.copy} />
                    </>
                  )}
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreateSubmit} className="grid gap-4">
              <Field className="gap-2">
                <FieldLabel htmlFor="key-name">
                  <FormattedMessage {...apiKeysPageContentMessages.keyNameLabel} />
                </FieldLabel>
                <Input
                  id="key-name"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder={intl.formatMessage(apiKeysPageContentMessages.keyNamePlaceholder)}
                />
              </Field>
              <PermissionSelector
                value={permissions}
                available={available}
                onChange={setPermissions}
              />
            </form>
          )}

          <DialogFooter>
            {createdKey ? (
              <Button type="button" onClick={handleCloseCreateDialog} className="w-full sm:w-fit">
                <CheckIcon data-icon="inline-start" />
                <FormattedMessage {...apiKeysPageContentMessages.done} />
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCloseCreateDialog}
                  className="w-full sm:w-fit"
                >
                  <FormattedMessage {...apiKeysPageContentMessages.cancel} />
                </Button>
                <Button
                  type="button"
                  onClick={handleCreateSubmit}
                  disabled={!newKeyName.trim() || permissions.length === 0 || createKey.isPending}
                  className="w-full sm:w-fit"
                >
                  <PlusIcon data-icon="inline-start" />
                  {createKey.isPending ? (
                    <FormattedMessage {...apiKeysPageContentMessages.creating} />
                  ) : (
                    <FormattedMessage {...apiKeysPageContentMessages.createKey} />
                  )}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editingKey !== null} onOpenChange={(open) => !open && setEditingKey(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...apiKeysPageContentMessages.editTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...apiKeysPageContentMessages.editDescription} />
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm font-medium">{editingKey?.name}</p>
          <PermissionSelector
            value={editPermissions}
            available={available}
            onChange={setEditPermissions}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditingKey(null)}
              disabled={updateKey.isPending}
            >
              <FormattedMessage {...apiKeysPageContentMessages.cancel} />
            </Button>
            <Button onClick={() => updateKey.mutate()} disabled={updateKey.isPending}>
              <FormattedMessage
                {...(updateKey.isPending
                  ? apiKeysPageContentMessages.saving
                  : apiKeysPageContentMessages.save)}
              />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={revokingKeyId !== null}
        onOpenChange={(open) => !open && setRevokingKeyId(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...apiKeysPageContentMessages.revokeDialogTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...apiKeysPageContentMessages.revokeDialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRevokingKeyId(null)}
              className="w-full sm:w-fit"
            >
              <FormattedMessage {...apiKeysPageContentMessages.cancel} />
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (revokingKeyId) revokeKey.mutate(revokingKeyId);
              }}
              disabled={revokeKey.isPending}
              className="w-full sm:w-fit"
            >
              <ProhibitIcon data-icon="inline-start" />
              {revokeKey.isPending ? (
                <FormattedMessage {...apiKeysPageContentMessages.revoking} />
              ) : (
                <FormattedMessage {...apiKeysPageContentMessages.revokeKey} />
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsPageBody>
  );
}
