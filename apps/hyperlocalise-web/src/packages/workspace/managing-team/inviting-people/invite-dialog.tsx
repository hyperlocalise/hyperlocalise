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
import { type FormEvent, useId, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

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

import { myTeamMessages as messages } from "../my-team.messages";
import { TEAM_ROLES, TEAM_ROLE_LABELS, type TeamRole } from "../team-member";

/** Asks for the email address and role of the person to invite. */
export function InviteDialog({
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  isSaving: boolean;
  /** Says why no invitation was sent. */
  failure: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: { email: string; role: TeamRole }) => void;
}) {
  const intl = useIntl();
  const emailId = useId();
  const roleId = useId();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("translator");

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
                if (value) setRole(value as TeamRole);
              }}
              disabled={isSaving}
            >
              <SelectTrigger id={roleId}>
                <SelectValue>{intl.formatMessage(TEAM_ROLE_LABELS[role])}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TEAM_ROLES.map((option) => (
                  <SelectItem
                    key={option}
                    value={option}
                    label={intl.formatMessage(TEAM_ROLE_LABELS[option])}
                  >
                    {intl.formatMessage(TEAM_ROLE_LABELS[option])}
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
