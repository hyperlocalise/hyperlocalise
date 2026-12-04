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

import { type FormEvent, useId, useState } from "react";
import { PlusIcon, TrashIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { VendorTeamMember, VendorTeamRole } from "@/lib/go-svc/go-svc-member-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { PageHeader, WorkspacePageShell } from "../../_components/workspace-resource-shared";
import { vendorTeamPageContentMessages as messages } from "./vendor-team-page-content.messages";

const VENDOR_TEAM_ROLES: VendorTeamRole[] = ["translator", "reviewer"];

const ROLE_LABELS = {
  translator: messages.roleTranslator,
  reviewer: messages.roleReviewer,
} as const satisfies Record<VendorTeamRole, typeof messages.roleTranslator>;

function roleLabel(role: string) {
  return role === "translator" || role === "reviewer" ? ROLE_LABELS[role] : messages.roleOther;
}

export function vendorTeamQueryKey(organizationSlug: string) {
  return ["vendor-team-members", organizationSlug] as const;
}

export function VendorTeamPageContent({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<VendorTeamMember | null>(null);
  const queryKey = vendorTeamQueryKey(organizationSlug);

  const teamQuery = useQuery({
    queryKey,
    enabled: !loading,
    queryFn: async () => {
      try {
        return await client.member.listVendorTeam(organizationSlug);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  const invite = useMutation({
    mutationFn: (input: { email: string; role: VendorTeamRole }) =>
      client.member.inviteToVendorTeam(organizationSlug, input),
    onSuccess: async () => {
      setIsInviteOpen(false);
      await queryClient.invalidateQueries({ queryKey });
      toast.success(intl.formatMessage(messages.invitedToast));
    },
    onError: (error) => {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.inviteFailed)));
    },
  });

  const remove = useMutation({
    mutationFn: (member: VendorTeamMember) =>
      client.member.removeFromVendorTeam(organizationSlug, member.workosUserId),
    onSuccess: async () => {
      setRemoving(null);
      await queryClient.invalidateQueries({ queryKey });
      toast.success(intl.formatMessage(messages.removed));
    },
    onError: (error) => {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.removeFailed)));
    },
  });

  const data = teamQuery.data;
  const others = data?.members.filter((member) => !member.isCurrentUser) ?? [];

  return (
    <WorkspacePageShell>
      <PageHeader
        icon={UsersThreeIcon}
        label={intl.formatMessage(messages.pageLabel)}
        title={data?.team.name ?? intl.formatMessage(messages.pageLabel)}
        actions={
          data ? (
            <Button type="button" className="w-full sm:w-fit" onClick={() => setIsInviteOpen(true)}>
              <PlusIcon />
              <FormattedMessage {...messages.invite} />
            </Button>
          ) : null
        }
      >
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.description} />
        </TypographyP>
      </PageHeader>

      {teamQuery.isPending ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : teamQuery.isError ? (
        <TypographyP size="small" className="text-destructive">
          {teamQuery.error.message}
        </TypographyP>
      ) : data ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {data.members.map((member) => (
            <li key={member.workosUserId} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium">{member.displayName}</span>
                  {member.isCurrentUser ? (
                    <Badge variant="secondary">
                      <FormattedMessage {...messages.you} />
                    </Badge>
                  ) : null}
                  {member.teamRole === "manager" ? (
                    <Badge variant="outline">
                      <FormattedMessage {...messages.manager} />
                    </Badge>
                  ) : null}
                  {member.status === "invited" ? (
                    <Badge variant="outline">
                      <FormattedMessage {...messages.invited} />
                    </Badge>
                  ) : null}
                </div>
                <span className="truncate text-xs text-muted-foreground">
                  {member.email} · {intl.formatMessage(roleLabel(member.role))}
                </span>
              </div>
              {member.canRemove ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setRemoving(member)}>
                  <TrashIcon />
                  <FormattedMessage {...messages.remove} />
                </Button>
              ) : null}
            </li>
          ))}
          {others.length === 0 ? (
            <li className="px-4 py-6 text-sm text-muted-foreground">
              <FormattedMessage {...messages.empty} />
            </li>
          ) : null}
        </ul>
      ) : null}

      {isInviteOpen ? (
        <VendorTeamInviteDialog
          isSaving={invite.isPending}
          onOpenChange={setIsInviteOpen}
          onSubmit={(input) => invite.mutate(input)}
        />
      ) : null}

      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage
                {...messages.removeTitle}
                values={{ name: removing?.displayName ?? "" }}
              />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...messages.removeDescription} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (removing) remove.mutate(removing);
              }}
            >
              {remove.isPending ? <Spinner /> : null}
              <FormattedMessage {...messages.remove} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </WorkspacePageShell>
  );
}

function VendorTeamInviteDialog({
  isSaving,
  onOpenChange,
  onSubmit,
}: {
  isSaving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: { email: string; role: VendorTeamRole }) => void;
}) {
  const intl = useIntl();
  const emailId = useId();
  const roleId = useId();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<VendorTeamRole>("translator");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    onSubmit({ email: trimmed, role });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && isSaving) return;
        onOpenChange(open);
      }}
    >
      <DialogContent className="border-border bg-background text-foreground sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.inviteTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.inviteDescription} />
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={emailId}>
              <FormattedMessage {...messages.emailLabel} />
            </FieldLabel>
            <Input
              id={emailId}
              type="email"
              autoComplete="off"
              required
              value={email}
              disabled={isSaving}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.com"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={roleId}>
              <FormattedMessage {...messages.roleLabel} />
            </FieldLabel>
            <Select
              value={role}
              onValueChange={(value) => {
                if (value) setRole(value as VendorTeamRole);
              }}
              disabled={isSaving}
            >
              <SelectTrigger id={roleId} className="border-border bg-muted">
                <SelectValue>{intl.formatMessage(ROLE_LABELS[role])}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {VENDOR_TEAM_ROLES.map((option) => (
                  <SelectItem
                    key={option}
                    value={option}
                    label={intl.formatMessage(ROLE_LABELS[option])}
                  >
                    {intl.formatMessage(ROLE_LABELS[option])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              <FormattedMessage {...messages.roleHint} />
            </FieldDescription>
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" disabled={isSaving || !email.trim()}>
              {isSaving ? <Spinner /> : null}
              <FormattedMessage {...messages.send} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
