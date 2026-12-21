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
import { type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

import { useHyperlabWorkspace } from "../store/hyperlab-workspace-context";

import { hyperlabMessages as messages } from "./hyperlab.messages";
import {
  useHyperlabClient,
  hyperlabQueryKeys,
  readHyperlabJson,
  type HyperlabAudience,
  type HyperlabClientKey,
  type HyperlabFlag,
} from "./hyperlab-api";

function CreateDialogTrigger({ children }: { children: ReactNode }) {
  return (
    <DialogTrigger render={<Button type="button" />}>
      <PlusIcon data-icon="inline-start" />
      {children}
    </DialogTrigger>
  );
}

export const HyperlabCreateFlagDialog = observer(function HyperlabCreateFlagDialog({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const { ui } = useHyperlabWorkspace();
  const open = ui.createFlagOpen;
  const { key, kind, description } = ui.createFlagDraft;
  const kindItems = [
    { value: "experiment", label: intl.formatMessage(messages.flagKindExperiment) },
    { value: "config", label: intl.formatMessage(messages.flagKindConfig) },
  ];

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await client.flags.$post({
        param: { organizationSlug },
        json: { key, kind, description: description || undefined },
      });
      const body = await readHyperlabJson<{ flag: HyperlabFlag }>(
        response,
        intl.formatMessage(messages.loadError),
      );
      return body.flag;
    },
    onSuccess: async (flag) => {
      toast.success(intl.formatMessage(messages.createSuccess));
      ui.resetCreateFlagDialog();
      await queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.flags(organizationSlug) });
      router.push(`/org/${organizationSlug}/hyperlab/flags/${flag.id}`);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : intl.formatMessage(messages.loadError));
    },
  });

  return (
    <Dialog open={open} onOpenChange={(next) => ui.setCreateFlagOpen(next)}>
      <CreateDialogTrigger>
        <FormattedMessage {...messages.createFlag} />
      </CreateDialogTrigger>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.createFlagTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.createFlagDescription} />
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="hyperlab-new-flag-key">
                <FormattedMessage {...messages.flagKeyLabel} />
              </FieldLabel>
              <Input
                id="hyperlab-new-flag-key"
                value={key}
                onChange={(event) => ui.patchCreateFlagDraft({ key: event.target.value })}
                placeholder="japan-checkout-cta"
                required
              />
              <FieldDescription>
                <FormattedMessage {...messages.flagKeyHint} />
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel>
                <FormattedMessage {...messages.flagKindLabel} />
              </FieldLabel>
              <Select
                value={kind}
                items={kindItems}
                onValueChange={(next) => {
                  if (next === "experiment" || next === "config") {
                    ui.patchCreateFlagDraft({ kind: next });
                  }
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {kindItems.map((item) => (
                      <SelectItem key={item.value} value={item.value} label={item.label}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription>
                <FormattedMessage {...messages.flagKindHint} />
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="hyperlab-new-flag-note">
                <FormattedMessage {...messages.flagDescriptionLabel} />
              </FieldLabel>
              <Input
                id="hyperlab-new-flag-note"
                value={description}
                onChange={(event) => ui.patchCreateFlagDraft({ description: event.target.value })}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={!key.trim() || createMutation.isPending}>
              {createMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlusIcon data-icon="inline-start" />
              )}
              <FormattedMessage
                {...(createMutation.isPending ? messages.creating : messages.createFlag)}
              />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});

export const HyperlabCreateAudienceDialog = observer(function HyperlabCreateAudienceDialog({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const { ui } = useHyperlabWorkspace();
  const open = ui.createAudienceOpen;
  const { name, description } = ui.createAudienceDraft;

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await client.audiences.$post({
        param: { organizationSlug },
        json: { name, description: description || undefined },
      });
      const body = await readHyperlabJson<{ audience: HyperlabAudience }>(
        response,
        intl.formatMessage(messages.loadError),
      );
      return body.audience;
    },
    onSuccess: async (audience) => {
      toast.success(intl.formatMessage(messages.createSuccess));
      ui.resetCreateAudienceDialog();
      await queryClient.invalidateQueries({
        queryKey: hyperlabQueryKeys.audiences(organizationSlug),
      });
      router.push(`/org/${organizationSlug}/hyperlab/audiences/${audience.id}`);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : intl.formatMessage(messages.loadError));
    },
  });

  return (
    <Dialog open={open} onOpenChange={(next) => ui.setCreateAudienceOpen(next)}>
      <CreateDialogTrigger>
        <FormattedMessage {...messages.createAudience} />
      </CreateDialogTrigger>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.createAudienceTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.createAudienceDescription} />
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="hyperlab-new-audience-name">
                <FormattedMessage {...messages.audienceNameLabel} />
              </FieldLabel>
              <Input
                id="hyperlab-new-audience-name"
                value={name}
                onChange={(event) => ui.patchCreateAudienceDraft({ name: event.target.value })}
                placeholder={intl.formatMessage(messages.audienceNamePlaceholder)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="hyperlab-new-audience-note">
                <FormattedMessage {...messages.audienceDescriptionLabel} />
              </FieldLabel>
              <Textarea
                id="hyperlab-new-audience-note"
                value={description}
                onChange={(event) =>
                  ui.patchCreateAudienceDraft({ description: event.target.value })
                }
                rows={3}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={!name.trim() || createMutation.isPending}>
              {createMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlusIcon data-icon="inline-start" />
              )}
              <FormattedMessage
                {...(createMutation.isPending ? messages.creating : messages.createAudience)}
              />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});

export const HyperlabCreateKeyDialog = observer(function HyperlabCreateKeyDialog({
  organizationSlug,
  onCreated,
}: {
  organizationSlug: string;
  onCreated: (secret: string) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const { ui } = useHyperlabWorkspace();
  const open = ui.createKeyOpen;
  const name = ui.createKeyName;

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await client.keys.$post({
        param: { organizationSlug },
        json: { name },
      });
      return readHyperlabJson<{ key: HyperlabClientKey }>(
        response,
        intl.formatMessage(messages.loadError),
      );
    },
    onSuccess: async (body) => {
      toast.success(intl.formatMessage(messages.createSuccess));
      ui.resetCreateKeyDialog();
      onCreated(body.key.secret ?? "");
      await queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.keys(organizationSlug) });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : intl.formatMessage(messages.loadError));
    },
  });

  return (
    <Dialog open={open} onOpenChange={(next) => ui.setCreateKeyOpen(next)}>
      <CreateDialogTrigger>
        <FormattedMessage {...messages.createKey} />
      </CreateDialogTrigger>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.createKeyTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.createKeyDescription} />
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="hyperlab-new-key-name">
              <FormattedMessage {...messages.keyNameLabel} />
            </FieldLabel>
            <Input
              id="hyperlab-new-key-name"
              value={name}
              onChange={(event) => ui.setCreateKeyName(event.target.value)}
              placeholder={intl.formatMessage(messages.keyNamePlaceholder)}
              required
            />
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={!name.trim() || createMutation.isPending}>
              {createMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlusIcon data-icon="inline-start" />
              )}
              <FormattedMessage
                {...(createMutation.isPending ? messages.creating : messages.createKey)}
              />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});
