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
import { Box } from "@/components/ui/layout/box";
import { useId } from "react";
import { observer } from "mobx-react-lite";
import { ArrowLeftIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { getRoleLabel } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-settings-view-model";
import { Button } from "@/components/ui/button";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Field, FieldContent, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { WorkspaceSetupHeadline } from "@/components/workspace-setup/workspace-setup-layout";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { identityTintClass } from "@/lib/primitives/identity-visuals";
import { cn } from "@/lib/primitives/cn";

import { SETUP_INVITE_ROLES, type SetupInvite } from "../store/workspace-setup-store";
import {
  useWorkspaceSetupController,
  useWorkspaceSetupStore,
} from "../store/workspace-setup-store-context";
import { workspaceSetupMessages as messages } from "./workspace-setup.messages";

/** One person on the invite list. Prop-driven so it can be shown on its own. */
export function InviteRow({
  invite,
  onRemove,
}: {
  invite: Pick<SetupInvite, "email" | "role" | "status" | "error">;
  onRemove: () => void;
}) {
  const intl = useIntl();
  return (
    <li className="flex flex-col gap-1 border-b border-border py-2.5 last:border-b-0">
      <Row spacing="1.5u" alignY="center">
        <span
          aria-hidden
          className={cn("size-6 shrink-0 rounded-full", identityTintClass(invite.email))}
        />
        <Text tagName="span" size="small" lineClamp={1} minWidth="0">
          {invite.email}
        </Text>
        <Text tagName="span" size="small" tone="subtle" flexSize="fixed">
          {getRoleLabel(invite.role, intl)}
        </Text>
        {invite.status === "sending" ? (
          <Spinner size="sm" tone="subtle" />
        ) : invite.status === "sent" ? (
          <Text tagName="span" size="small" tone="positive">
            <FormattedMessage {...messages.inviteSent} />
          </Text>
        ) : (
          <Button
            type="button"
            variant="quiet"
            size="icon-xs"
            aria-label={intl.formatMessage(messages.removeInvite, {
              email: invite.email,
            })}
            onClick={onRemove}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </Row>
      {invite.error ? (
        <Box paddingStart="4u">
          <Text size="small" tone="critical" role="alert">
            {invite.error}
          </Text>
        </Box>
      ) : null}
    </li>
  );
}

export const TeamStep = observer(function TeamStep() {
  const intl = useIntl();
  const store = useWorkspaceSetupStore();
  const controller = useWorkspaceSetupController();
  const emailId = useId();
  const busy = store.isSendingInvites;
  const unsentCount = store.unsentInvites.length;

  return (
    <>
      <WorkspaceSetupHeadline
        title={<FormattedMessage {...messages.teamTitle} />}
        detail={<FormattedMessage {...messages.teamDetail} />}
      />
      <Box width="full" maxWidth="step" display="flex" flexDirection="column" spacing="2u">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            store.addInvite();
          }}
        >
          <Field>
            <FieldContent>
              <FieldLabel htmlFor={emailId}>
                <FormattedMessage {...messages.inviteEmailLabel} />
              </FieldLabel>
              <Row spacing="1u" width="auto">
                <Input
                  id={emailId}
                  type="email"
                  autoComplete="off"
                  value={store.inviteEmail}
                  placeholder={intl.formatMessage(messages.inviteEmailPlaceholder)}
                  onChange={(event) => store.setInviteEmail(event.target.value)}
                  aria-invalid={Boolean(store.inviteDraftError)}
                  disabled={busy}
                  autoFocus
                />
                <Field width="xs">
                  <Select
                    value={store.inviteRole}
                    onValueChange={(value) =>
                      store.setInviteRole(value as OrganizationMembershipRole)
                    }
                    disabled={busy}
                  >
                    <SelectTrigger
                      width="full"
                      aria-label={intl.formatMessage(messages.inviteRoleLabel)}
                    >
                      <SelectValue>{getRoleLabel(store.inviteRole, intl)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {SETUP_INVITE_ROLES.map((role) => (
                        <SelectItem key={role} value={role}>
                          {getRoleLabel(role, intl)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Button type="submit" variant="secondary" disabled={busy}>
                  <FormattedMessage {...messages.addInvite} />
                </Button>
              </Row>
              <FieldError>
                {store.inviteDraftError === "email_invalid"
                  ? intl.formatMessage(messages.inviteEmailInvalid)
                  : store.inviteDraftError === "email_duplicate"
                    ? intl.formatMessage(messages.inviteEmailDuplicate)
                    : null}
              </FieldError>
            </FieldContent>
          </Field>
        </form>
        {store.invites.length > 0 ? (
          <List spacing="0">
            {store.invites.map((invite) => (
              <InviteRow
                key={invite.email}
                invite={invite}
                onRemove={() => store.removeInvite(invite.email)}
              />
            ))}
          </List>
        ) : null}
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.languagesHint} />
        </Text>
      </Box>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        {store.canGoBack ? (
          <Button
            type="button"
            size="lg"
            variant="secondary"
            disabled={busy}
            onClick={() => store.back()}
          >
            <ArrowLeftIcon aria-hidden />
            <FormattedMessage {...messages.back} />
          </Button>
        ) : null}
        <Button
          type="button"
          size="lg"
          pending={busy}
          pendingLabel={<FormattedMessage {...messages.sendingInvites} />}
          disabled={unsentCount === 0}
          onClick={() => void controller.sendInvites()}
        >
          <FormattedMessage {...messages.sendInvites} values={{ count: unsentCount }} />
        </Button>
        <Button
          type="button"
          size="lg"
          variant="ghost"
          disabled={busy}
          onClick={() => store.skipInvites()}
        >
          <FormattedMessage {...messages.skipForNow} />
        </Button>
      </Row>
    </>
  );
});
