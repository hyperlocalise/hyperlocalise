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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useState, useId } from "react";
import { useIntl } from "react-intl";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client-instance";
import type { LlmProvider } from "@/lib/database/types";
import {
  defaultModelByProvider,
  llmProviderContentEditoralog as catalog,
} from "@/lib/providers/shared/catalog";
import { capabilities } from "@/lib/providers/shared/model-preferences";
import { formatModelName } from "@/lib/models/format-model-name";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { PasswordInput } from "@/components/ui/password-input";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import { ProviderLogo } from "./provider-logo";
import { modelMessages as m } from "./model-picker.messages";
import type { ModelSettings } from "./model-picker";

export const visibleProviders = ["openai", "anthropic", "gemini"] as const;
export function ProviderDialog({
  organizationSlug,
  settings,
  initialProvider,
  onClose,
}: {
  organizationSlug: string;
  settings: ModelSettings;
  initialProvider?: LlmProvider;
  onClose: (choose?: boolean) => void;
}) {
  const { formatMessage: t, formatList } = useIntl();
  const [provider, setProvider] = useState(initialProvider);
  const [key, setKey] = useState("");
  const [replace, setReplace] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const id = useId();
  const client = useQueryClient();
  const connection = settings.connections.find((k) => k.provider === provider);
  const usage = capabilities.filter(
    (c) =>
      settings.preferences[c].source === "byok" && settings.preferences[c].provider === provider,
  );
  const mutation = useMutation({
    mutationFn: async (action: "save" | "remove") => {
      if (!provider) throw new Error("missing_provider");
      const route = apiClient.api.orgs[":organizationSlug"]["provider-credential"];
      const param = { organizationSlug };
      const response =
        action === "save"
          ? await route.$put({
              param,
              json: {
                provider,
                apiKey: key.trim(),
                defaultModel: defaultModelByProvider[provider],
              },
            })
          : await route.$delete({ param, query: { provider } });
      if (!response.ok) throw new Error("provider_update_failed");
      return action;
    },
    onSuccess: async (action) => {
      setKey("");
      await client.invalidateQueries({ queryKey: ["provider-credential", organizationSlug] });
      if (action === "remove") onClose();
    },
  });
  const saving = mutation.isPending;
  const saved = mutation.data === "save";
  const manage = !!connection && !replace && !saved;
  const name = provider ? catalog[provider].label : "";
  const close = () => {
    if (!saving) onClose();
  };
  if (confirm)
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) setConfirm(false);
        }}
        title={t(m.removeTitle, { provider: name })}
        description={t(m.removeInfo)}
        cancelLabel={t(m.cancel)}
        confirmLabel={t(m.remove)}
        destructive
        pending={saving}
        error={mutation.isError ? t(m.deleteFailed) : null}
        onConfirm={() => mutation.mutate("remove")}
      />
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle icon={provider ? <ProviderLogo provider={provider} large /> : undefined}>
            {provider
              ? t(
                  saved
                    ? m.connectedTitle
                    : manage
                      ? m.manageTitle
                      : replace
                        ? m.replace
                        : m.connectTitle,
                  { provider: name },
                )
              : t(m.chooseProvider)}
          </DialogTitle>
          <DialogDescription>
            {!provider
              ? t(m.providersHint)
              : saved
                ? t(m.success)
                : manage && usage.length
                  ? t(m.blocked, { tasks: formatList(usage.map((c) => t(m[c]))) })
                  : t(m.keyInfo, { provider: name })}
          </DialogDescription>
        </DialogHeader>
        {!provider ? (
          <Rows spacing="0.5u">
            {visibleProviders.map((p) => (
              <Button key={p} variant="ghost" align="start" onClick={() => setProvider(p)}>
                <ProviderLogo provider={p} />
                {catalog[p].label}
              </Button>
            ))}
          </Rows>
        ) : manage || saved ? (
          <>
            <Box
              borderRadius="medium"
              border="standard"
              background="muted"
              paddingX="1.5u"
              paddingY="1u"
              textSize="small"
            >
              {connection?.maskedApiKeySuffix}
            </Box>
            <DialogFooter>
              {saved ? (
                <>
                  <Button variant="outline" onClick={close}>
                    {t(m.done)}
                  </Button>
                  <Button onClick={() => onClose(true)}>{t(m.choose)}</Button>
                </>
              ) : (
                <>
                  {!usage.length && (
                    <Button variant="destructive" onClick={() => setConfirm(true)}>
                      {t(m.remove)}
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setReplace(true)}>
                    {t(m.replace)}
                  </Button>
                  {usage.length > 0 && (
                    <Button onClick={() => onClose(true)}>{t(m.preferences)}</Button>
                  )}
                </>
              )}
            </DialogFooter>
          </>
        ) : (
          <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (key.trim() && !saving) mutation.mutate("save");
            }}
          >
            <Field>
              <FieldLabel htmlFor={id}>{t(m.apiKey)}</FieldLabel>
              <PasswordInput
                id={id}
                autoComplete="off"
                size="lg"
                value={key}
                disabled={saving}
                onChange={(e) => {
                  setKey(e.target.value);
                  if (mutation.isError) mutation.reset();
                }}
                placeholder={t(m.placeholder, { provider: name })}
                showLabel={t(m.showKey)}
                hideLabel={t(m.hideKey)}
              />
              {mutation.isError ? (
                <FieldError>{t(m.keyError)}</FieldError>
              ) : (
                <FieldDescription>
                  {t(m.validationHint, {
                    model: formatModelName(defaultModelByProvider[provider]),
                  })}
                </FieldDescription>
              )}
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={close}>
                {t(m.cancel)}
              </Button>
              <Button
                type="submit"
                pending={saving}
                pendingLabel={t(m.validating)}
                disabled={!key.trim()}
              >
                {t(m.validate)}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
