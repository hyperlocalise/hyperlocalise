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

import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { List } from "@/components/ui/list";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { type FormEvent, useId, useState, type ReactNode } from "react";
import { PlusIcon, TrashIcon, UserMinusIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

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
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { VendorTeamMember, VendorTeamRole } from "@/lib/go-svc/go-svc-member-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { vendorTeamPageContentMessages as messages } from "./vendor-team-page-content.messages";

const VENDOR_TEAM_ROLES: VendorTeamRole[] = ["translator", "reviewer"];

const ROLE_LABELS = {
  translator: messages.roleTranslator,
  reviewer: messages.roleReviewer,
} as const satisfies Record<VendorTeamRole, typeof messages.roleTranslator>;

function roleLabel(role: string) {
  return role === "translator" || role === "reviewer" ? ROLE_LABELS[role] : messages.roleOther;
}

const NO_MEMBERS: VendorTeamMember[] = [];
const memberKey = (member: VendorTeamMember) => member.workosUserId;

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

  const done = useDoneMark();
  const removed = useRemovedRow(teamQuery.data?.members ?? NO_MEMBERS, memberKey);
  const inviteFailure = useFailureNotice();
  const invite = useMutation({
    onMutate: inviteFailure.clear,
    mutationFn: (input: { email: string; role: VendorTeamRole }) =>
      client.member.inviteToVendorTeam(organizationSlug, input),
    onSuccess: async ({ member }) => {
      setIsInviteOpen(false);
      await queryClient.invalidateQueries({ queryKey });
      done.show(intl.formatMessage(messages.invitationSent), member.workosUserId);
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.inviteFailed);
      inviteFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const remove = useMutation({
    mutationFn: (member: VendorTeamMember) =>
      client.member.removeFromVendorTeam(organizationSlug, member.workosUserId),
    onSuccess: async (_result, member) => {
      removed.remove(member, intl.formatMessage(doneMarkMessages.removed));
      setRemoving(null);
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  const data = teamQuery.data;
  const others = removed.rows.filter((member) => !member.isCurrentUser);

  return (
    <PageShell data-testid="page-my-team">
      <PageHeader
        title={data?.team.name ?? intl.formatMessage(messages.pageLabel)}
        actions={
          data ? (
            <Button type="button" width="full-on-mobile" onClick={() => setIsInviteOpen(true)}>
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
        <Box display="flex" alignX="center" paddingY="5u">
          <Spinner />
        </Box>
      ) : teamQuery.isError ? (
        <TypographyP size="small" tone="critical">
          {teamQuery.error.message}
        </TypographyP>
      ) : data ? (
        <List variant="divided" frame="outline">
          {removed.rows.map((member) => {
            const removedMark = removed.markAt(member.workosUserId);
            return (
              <Box
                tagName="li"
                key={member.workosUserId}
                display="flex"
                flexWrap="wrap"
                alignY="center"
                spacing="1.5u"
                paddingX="2u"
                paddingY="1.5u"
              >
                <Box display="grid" minWidth="0" flexSize="grow" spacing="0.25u">
                  <Row
                    spacing="1u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <Text tagName="span" lineClamp={1} size="small" weight="medium">
                      {member.displayName}
                    </Text>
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
                    {removedMark ?? done.markAt(member.workosUserId)}
                  </Row>
                  <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
                    {member.email} · {intl.formatMessage(roleLabel(member.role))}
                  </Text>
                </Box>
                {member.canRemove && !removedMark ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setRemoving(member)}
                  >
                    <TrashIcon />
                    <FormattedMessage {...messages.remove} />
                  </Button>
                ) : null}
              </Box>
            );
          })}
          {others.length === 0 ? (
            <Box tagName="li" paddingX="2u" paddingY="3u" textSize="small" textTone="subtle">
              <FormattedMessage {...messages.empty} />
            </Box>
          ) : null}
        </List>
      ) : null}

      {isInviteOpen ? (
        <VendorTeamInviteDialog
          isSaving={invite.isPending}
          failure={inviteFailure.notice}
          onOpenChange={(open) => {
            setIsInviteOpen(open);
            inviteFailure.clear();
          }}
          onSubmit={(input) => invite.mutate(input)}
        />
      ) : null}

      <DeleteDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setRemoving(null);
          remove.reset();
        }}
        title={
          <FormattedMessage
            {...messages.removeTitle}
            values={{ name: removing?.displayName ?? "" }}
          />
        }
        description={<FormattedMessage {...messages.removeDescription} />}
        warning={<FormattedMessage {...messages.removeWarning} />}
        icon={UserMinusIcon}
        confirmLabel={<FormattedMessage {...messages.removeConfirm} />}
        pending={remove.isPending}
        failure={
          remove.isError ? (
            <FailureNotice
              title={intl.formatMessage(messages.removeFailed)}
              reason={goSvcErrorMessage(remove.error, "")}
            />
          ) : null
        }
        onConfirm={() => {
          if (removing) remove.mutate(removing);
        }}
      />
    </PageShell>
  );
}

function VendorTeamInviteDialog({
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  isSaving: boolean;
  /** Says why no invitation was sent. */
  failure: ReactNode;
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
      <DialogContent>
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
              <SelectTrigger id={roleId}>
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
          {failure}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" pending={isSaving} disabled={!email.trim()}>
              <FormattedMessage {...messages.send} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
