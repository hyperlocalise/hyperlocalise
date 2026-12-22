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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { TypographyP } from "@/components/ui/typography";

import { useHyperlabWorkspace } from "../store/hyperlab-workspace-context";

import { hyperlabMessages as messages } from "./hyperlab.messages";
import {
  useHyperlabClient,
  hyperlabQueryKeys,
  readHyperlabJson,
  type HyperlabFlag,
} from "./hyperlab-api";
import { hyperlabLibraryMessages as libraryMessages } from "./hyperlab-library.messages";
import { libraryPaths } from "./hyperlab-usage";
import { RequestErrorText } from "./hyperlab-usage-ui";

/** The keys the API accepts. It checks again. */
const FLAG_KEY_PATTERN = /^[a-z0-9._-]+$/;

export const HyperlabCreateFlagDialog = observer(function HyperlabCreateFlagDialog({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId?: string;
}) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const { ui } = useHyperlabWorkspace();
  const open = ui.createFlagOpen;
  const { key, kind, description } = ui.createFlagDraft;
  const isKeyValid = FLAG_KEY_PATTERN.test(key);
  const kindItems = [
    { value: "experiment", label: intl.formatMessage(libraryMessages.kindExperiment) },
    { value: "config", label: intl.formatMessage(libraryMessages.kindConfig) },
  ];

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await client.flags.$post({
        param: { organizationSlug },
        json: { key, kind, description: description || undefined },
      });
      const body = await readHyperlabJson<{ flag: HyperlabFlag }>(
        response,
        intl.formatMessage(libraryMessages.createFlagFailed),
      );
      return body.flag;
    },
    onSuccess: async (flag) => {
      toast.success(intl.formatMessage(messages.createSuccess));
      ui.resetCreateFlagDialog();
      await queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.flags(organizationSlug) });
      router.push(libraryPaths(organizationSlug, "flags", projectId).item(flag.id));
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        createMutation.reset();
        ui.setCreateFlagOpen(next);
      }}
    >
      <DialogTrigger render={<Button type="button" size="sm" />}>
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.createFlag} />
      </DialogTrigger>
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
              <FormattedMessage {...libraryMessages.createFlagIntro} />
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="hyperlab-new-flag-key">
                <FormattedMessage {...libraryMessages.columnFlag} />
              </FieldLabel>
              <Input
                id="hyperlab-new-flag-key"
                value={key}
                onChange={(event) => ui.patchCreateFlagDraft({ key: event.target.value })}
                placeholder="japan-checkout-cta"
                aria-invalid={key !== "" && !isKeyValid}
                required
              />
              {key === "" || isKeyValid ? (
                <FieldDescription>
                  <FormattedMessage {...libraryMessages.createFlagKeyHint} />
                </FieldDescription>
              ) : (
                <FieldError>
                  <FormattedMessage {...libraryMessages.flagKeyProblem} />
                </FieldError>
              )}
            </Field>
            <Field>
              <FieldLabel>
                <FormattedMessage {...libraryMessages.filterKind} />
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
                <FormattedMessage {...libraryMessages.description} />
              </FieldLabel>
              <Input
                id="hyperlab-new-flag-note"
                value={description}
                onChange={(event) => ui.patchCreateFlagDraft({ description: event.target.value })}
              />
            </Field>
          </FieldGroup>
          {createMutation.error ? (
            <TypographyP size="small" tone="critical" role="alert">
              <RequestErrorText
                error={createMutation.error}
                fallback={<FormattedMessage {...libraryMessages.createFlagFailed} />}
              />
            </TypographyP>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={!isKeyValid || createMutation.isPending}>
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
