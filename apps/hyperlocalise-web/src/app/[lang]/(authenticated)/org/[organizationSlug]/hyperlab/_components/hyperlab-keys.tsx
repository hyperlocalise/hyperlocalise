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
import { useState, type SyntheticEvent } from "react";
import Link from "next/link";
import {
  ArrowSquareOutIcon,
  CheckIcon,
  CopyIcon,
  PlusIcon,
  ProhibitIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";

import { HYPERLOCALISE_DOCS_ORIGIN } from "../../_components/overview/overview-developer-resource-urls";
import {
  HyperlabRequestError,
  hyperlabQueryKeys,
  readHyperlabJson,
  useHyperlabClient,
  type HyperlabClientKey,
} from "./hyperlab-api";
import { hyperlabKeysMessages as messages } from "./hyperlab-keys.messages";
import {
  HyperlabEmptyState,
  HyperlabLoadError,
  HyperlabLoadingRows,
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "./hyperlab-ui";

const KEY_NAME_MAX_LENGTH = 128;
const HYPERLAB_KEY_GUIDE_URL = `${HYPERLOCALISE_DOCS_ORIGIN}/platform/hyperlab#for-developers`;

export function useHyperlabKeysQuery(organizationSlug: string, enabled: boolean) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys.keys(organizationSlug),
    enabled,
    queryFn: async () => {
      const response = await client.keys.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ keys: HyperlabClientKey[] }>(
        response,
        intl.formatMessage(messages.loadFailed),
      );
      return body.keys;
    },
  });
}

export function ApiKeyStatusBadge({ revoked }: { revoked: boolean }) {
  return revoked ? (
    <Badge variant="outline" className="bg-muted text-subtle-foreground">
      <FormattedMessage {...messages.statusRevoked} />
    </Badge>
  ) : (
    <Badge variant="outline" className="border-success-border bg-success-muted text-success">
      <FormattedMessage {...messages.statusActive} />
    </Badge>
  );
}

function KeyDate({ value }: { value: string | null }) {
  const intl = useIntl();
  return value ? (
    <time dateTime={value} className="whitespace-nowrap tabular-nums">
      {intl.formatDate(value, { dateStyle: "medium" })}
    </time>
  ) : (
    <FormattedMessage {...messages.neverUsed} />
  );
}

export function HyperlabKeysSection({
  organizationSlug,
  canWrite,
  onCreate,
}: {
  organizationSlug: string;
  canWrite: boolean;
  onCreate: () => void;
}) {
  const intl = useIntl();
  const [revoking, setRevoking] = useState<HyperlabClientKey | null>(null);
  const keysQuery = useHyperlabKeysQuery(organizationSlug, true);
  const keys = keysQuery.data;

  let body;
  if (keysQuery.isPending) {
    body = <HyperlabLoadingRows rows={3} />;
  } else if (!keys) {
    body = <HyperlabLoadError error={keysQuery.error} onRetry={() => void keysQuery.refetch()} />;
  } else if (keys.length === 0) {
    body = (
      <HyperlabEmptyState
        title={<FormattedMessage {...messages.emptyTitle} />}
        description={
          <FormattedMessage {...(canWrite ? messages.emptyDescription : messages.emptyReadOnly)} />
        }
        action={
          canWrite ? (
            <Button type="button" size="sm" onClick={onCreate}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.create} />
            </Button>
          ) : null
        }
      />
    );
  } else {
    body = (
      <HyperlabTable
        headers={[
          <FormattedMessage key="name" {...messages.columnName} />,
          <FormattedMessage key="prefix" {...messages.columnPrefix} />,
          <FormattedMessage key="created" {...messages.columnCreated} />,
          <FormattedMessage key="used" {...messages.columnLastUsed} />,
          <FormattedMessage key="status" {...messages.columnStatus} />,
          <span key="actions" className="relative">
            <span className="sr-only">
              <FormattedMessage {...messages.columnActions} />
            </span>
          </span>,
        ]}
      >
        {keys.map((key) => (
          <HyperlabTableRow key={key.id}>
            <HyperlabTableCell>
              <span className="font-medium break-words">{key.name}</span>
            </HyperlabTableCell>
            <HyperlabTableCell>
              <code className="font-mono text-xs text-muted-foreground">{key.keyPrefix}…</code>
            </HyperlabTableCell>
            <HyperlabTableCell>
              <KeyDate value={key.createdAt} />
            </HyperlabTableCell>
            <HyperlabTableCell>
              <KeyDate value={key.lastUsedAt} />
            </HyperlabTableCell>
            <HyperlabTableCell>
              <ApiKeyStatusBadge revoked={key.revokedAt !== null} />
            </HyperlabTableCell>
            <HyperlabTableCell className="px-4 py-3 text-end align-middle">
              {canWrite && !key.revokedAt ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  aria-label={intl.formatMessage(messages.revokeLabel, { name: key.name })}
                  onClick={() => setRevoking(key)}
                >
                  <FormattedMessage {...messages.revoke} />
                </Button>
              ) : null}
            </HyperlabTableCell>
          </HyperlabTableRow>
        ))}
      </HyperlabTable>
    );
  }

  return (
    <section className="flex flex-col gap-3" data-testid="hyperlab-keys">
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.intro} />
      </TypographyP>
      {/* A failed refresh keeps the list, so a revoke dialog stays open over it. */}
      {keys && keysQuery.isError ? (
        <HyperlabLoadError error={keysQuery.error} onRetry={() => void keysQuery.refetch()} />
      ) : null}
      {body}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.copyNote} />
        </TypographyP>
        <div className="flex flex-wrap gap-1">
          <ViewHyperlabFlagsLink organizationSlug={organizationSlug} />
          <Button
            size="sm"
            variant="link"
            nativeButton={false}
            render={<a href={HYPERLAB_KEY_GUIDE_URL} target="_blank" rel="noreferrer" />}
          >
            <FormattedMessage {...messages.guide} />
            <ArrowSquareOutIcon data-icon="inline-end" />
          </Button>
        </div>
      </div>
      {revoking ? (
        <RevokeHyperlabKeyDialog
          key={revoking.id}
          organizationSlug={organizationSlug}
          apiKey={revoking}
          onClose={() => setRevoking(null)}
        />
      ) : null}
    </section>
  );
}

export function ViewHyperlabFlagsLink({ organizationSlug }: { organizationSlug: string }) {
  return (
    <Button
      size="sm"
      variant="link"
      nativeButton={false}
      render={<Link href={buildHyperlabPath(organizationSlug, "flags")} />}
    >
      <FormattedMessage {...messages.viewFlags} />
    </Button>
  );
}

type RevealedKey = { name: string; prefix: string; secret: string };

/**
 * Creates a key and shows its secret once. The secret lives only in this component's state: not
 * in the query or mutation cache, a store, storage, the URL or a toast. Closing drops it.
 */
export function CreateHyperlabKeyDialog({
  organizationSlug,
  onClose,
}: {
  organizationSlug: string;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const [name, setName] = useState("");
  const [revealed, setRevealed] = useState<RevealedKey | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [confirmingDismiss, setConfirmingDismiss] = useState(false);

  const createMutation = useMutation({
    // Returns nothing, because what a mutation returns stays in the cache.
    mutationFn: async () => {
      const response = await client.keys.$post({
        param: { organizationSlug },
        json: { name: name.trim() },
      });
      const { key } = await readHyperlabJson<{ key: HyperlabClientKey & { secret: string } }>(
        response,
        intl.formatMessage(messages.createFailed),
      );
      setRevealed({ name: key.name, prefix: key.keyPrefix, secret: key.secret });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.keys(organizationSlug) }),
  });

  function requestClose() {
    // The request may still make a key, and this dialog is the only place that can show it.
    if (createMutation.isPending && !revealed) {
      return;
    }
    if (revealed && copyState !== "copied") {
      setConfirmingDismiss(true);
      return;
    }
    onClose();
  }

  function handleSubmit(event: SyntheticEvent) {
    event.preventDefault();
    if (name.trim() && !createMutation.isPending) {
      createMutation.mutate();
    }
  }

  async function copySecret(secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => (open ? undefined : requestClose())}>
        <DialogContent className="sm:max-w-lg">
          {revealed ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  <FormattedMessage {...messages.revealTitle} />
                </DialogTitle>
                <DialogDescription>
                  <FormattedMessage {...messages.revealDescription} />
                </DialogDescription>
              </DialogHeader>
              <Field>
                <FieldLabel htmlFor="hyperlab-key-secret">
                  <FormattedMessage {...messages.secretLabel} />
                </FieldLabel>
                <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                  <Input
                    id="hyperlab-key-secret"
                    readOnly
                    value={revealed.secret}
                    className="font-mono text-sm"
                    autoComplete="off"
                    onFocus={(event) => event.target.select()}
                  />
                  <Button type="button" onClick={() => void copySecret(revealed.secret)}>
                    {copyState === "copied" ? (
                      <CheckIcon data-icon="inline-start" />
                    ) : (
                      <CopyIcon data-icon="inline-start" />
                    )}
                    <FormattedMessage
                      {...(copyState === "copied" ? messages.copied : messages.copy)}
                    />
                  </Button>
                </div>
                <FieldDescription>
                  <FormattedMessage
                    {...messages.revealNote}
                    values={{ prefix: <code>{revealed.prefix}</code> }}
                  />
                </FieldDescription>
              </Field>
              <span className="sr-only" role="status">
                {copyState === "copied" ? intl.formatMessage(messages.copied) : null}
              </span>
              {copyState === "failed" ? (
                <Alert variant="destructive" announce="urgent">
                  <AlertDescription>
                    <FormattedMessage {...messages.copyFailed} />
                  </AlertDescription>
                </Alert>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant={copyState === "copied" ? "default" : "outline"}
                  onClick={requestClose}
                >
                  <FormattedMessage {...messages.done} />
                </Button>
              </DialogFooter>
            </>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
              <DialogHeader>
                <DialogTitle>
                  <FormattedMessage {...messages.create} />
                </DialogTitle>
                <DialogDescription>
                  <FormattedMessage {...messages.createDescription} />
                </DialogDescription>
              </DialogHeader>
              <Field>
                <FieldLabel htmlFor="hyperlab-key-name">
                  <FormattedMessage {...messages.nameLabel} />
                </FieldLabel>
                <Input
                  id="hyperlab-key-name"
                  value={name}
                  maxLength={KEY_NAME_MAX_LENGTH}
                  autoComplete="off"
                  placeholder={intl.formatMessage(messages.namePlaceholder)}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
                <FieldDescription>
                  <FormattedMessage {...messages.nameHint} />
                </FieldDescription>
              </Field>
              {createMutation.isError ? (
                <Alert variant="destructive" announce="urgent">
                  <AlertDescription>
                    {createMutation.error instanceof HyperlabRequestError
                      ? createMutation.error.message
                      : intl.formatMessage(messages.createFailed)}
                  </AlertDescription>
                </Alert>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={requestClose}
                  disabled={createMutation.isPending}
                >
                  <FormattedMessage {...messages.cancel} />
                </Button>
                <Button type="submit" disabled={!name.trim() || createMutation.isPending}>
                  {createMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
                  <FormattedMessage
                    {...(createMutation.isPending ? messages.creating : messages.createSubmit)}
                  />
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmingDismiss} onOpenChange={setConfirmingDismiss}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.dismissTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...messages.dismissDescription}
                values={{ name: revealed?.name ?? "" }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...messages.dismissStay} />
            </AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={onClose}>
              <FormattedMessage {...messages.dismissConfirm} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function RevokeHyperlabKeyDialog({
  organizationSlug,
  apiKey,
  onClose,
}: {
  organizationSlug: string;
  apiKey: HyperlabClientKey;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const revokeMutation = useMutation({
    mutationFn: async () => {
      const response = await client.keys[":keyId"].$delete({
        param: { organizationSlug, keyId: apiKey.id },
      });
      await readHyperlabJson(response, intl.formatMessage(messages.revokeFailedDescription));
    },
    onSuccess: () => {
      toast.success(intl.formatMessage(messages.revokedToast, { name: apiKey.name }));
      onClose();
    },
    // After a failure too: the list must show the status the server has, never a guess.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.keys(organizationSlug) }),
  });

  return (
    <AlertDialog open onOpenChange={(open) => !open && !revokeMutation.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage {...messages.revokeTitle} values={{ name: apiKey.name }} />
          </AlertDialogTitle>
          <AlertDialogDescription>
            <FormattedMessage {...messages.revokeDescription} />
          </AlertDialogDescription>
        </AlertDialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg border border-border p-3 text-sm">
          <dt className="text-muted-foreground">
            <FormattedMessage {...messages.columnPrefix} />
          </dt>
          <dd className="font-mono text-xs leading-5">{apiKey.keyPrefix}…</dd>
          <dt className="text-muted-foreground">
            <FormattedMessage {...messages.columnLastUsed} />
          </dt>
          <dd>
            <KeyDate value={apiKey.lastUsedAt} />
          </dd>
        </dl>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.revokeAdvice} />
        </TypographyP>
        {revokeMutation.isError ? (
          <Alert variant="destructive" announce="urgent">
            <AlertTitle>
              <FormattedMessage {...messages.revokeFailedTitle} />
            </AlertTitle>
            <AlertDescription>
              {revokeMutation.error instanceof HyperlabRequestError &&
              revokeMutation.error.status < 500
                ? revokeMutation.error.message
                : intl.formatMessage(messages.revokeFailedDescription)}
            </AlertDescription>
          </Alert>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={revokeMutation.isPending}>
            <FormattedMessage {...messages.cancel} />
          </AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={revokeMutation.isPending}
            onClick={() => revokeMutation.mutate()}
          >
            {revokeMutation.isPending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <ProhibitIcon data-icon="inline-start" />
            )}
            <FormattedMessage
              {...(revokeMutation.isPending ? messages.revoking : messages.revokeConfirm)}
            />
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
