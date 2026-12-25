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
import { isComposing } from "@ui-sdk/core";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { accountProfileFormMessages as messages } from "./account-details.messages";

type ProfileName = { firstName: string; lastName: string };

/** Someone's name and email. They change one part of the name at a time. */
export function AccountDetails({
  email,
  firstName,
  lastName,
  onSave,
}: ProfileName & {
  email: string;
  /** Gives the name as it was saved. */
  onSave: (name: ProfileName) => Promise<ProfileName>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [first, setFirst] = useState(firstName);
  const [last, setLast] = useState(lastName);
  const [savedFirst, setSavedFirst] = useState(firstName);
  const [savedLast, setSavedLast] = useState(lastName);
  const [editing, setEditing] = useState<"first" | "last" | null>(null);

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: (saved) => {
      setSavedFirst(saved.firstName);
      setSavedLast(saved.lastName);
      setFirst(saved.firstName);
      setLast(saved.lastName);
      setEditing(null);
    },
    onFail: (_name, error) => {
      setFirst(savedFirst);
      setLast(savedLast);
      failure.show(intl.formatMessage(messages.saveError), error);
    },
  });

  function persist() {
    const trimmedFirst = first.trim();
    const trimmedLast = last.trim();
    if (trimmedFirst === "") {
      setFirst(savedFirst);
      failure.show(
        intl.formatMessage(messages.saveError),
        intl.formatMessage(messages.firstNameRequired),
      );
      return;
    }
    if (trimmedFirst === savedFirst && trimmedLast === savedLast) {
      setFirst(trimmedFirst);
      setLast(trimmedLast);
      setEditing(null);
      return;
    }
    save.start({ firstName: trimmedFirst, lastName: trimmedLast });
  }

  function cancelEdit() {
    setFirst(savedFirst);
    setLast(savedLast);
    setEditing(null);
    failure.clear();
  }

  return (
    <SettingsSection title={intl.formatMessage(messages.sectionTitle)}>
      <SettingsItem label={intl.formatMessage(messages.firstName)}>
        {editing === "first" ? null : (
          <>
            <Text tagName="span" size="small" tone="subtle">
              {first}
            </Text>
            <Button
              type="button"
              variant="quiet"
              size="icon-sm"
              aria-label={intl.formatMessage(messages.editField, {
                label: intl.formatMessage(messages.firstName),
              })}
              disabled={editing !== null || save.isPending}
              onClick={() => setEditing("first")}
            >
              <PencilSimpleIcon aria-hidden />
            </Button>
          </>
        )}
      </SettingsItem>
      {editing === "first" ? (
        <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u" paddingBottom="2u">
          <Input
            aria-label={intl.formatMessage(messages.firstName)}
            autoFocus
            value={first}
            disabled={save.isPending}
            onChange={(event) => setFirst(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !isComposing(event)) {
                event.preventDefault();
                persist();
              }
            }}
            width="fill"
          />
          <Button type="button" variant="outline" onClick={cancelEdit} disabled={save.isPending}>
            {intl.formatMessage(messages.cancel)}
          </Button>
          <Button type="button" onClick={persist} disabled={save.isPending}>
            {intl.formatMessage(messages.save)}
          </Button>
        </Box>
      ) : null}
      {editing === "first" && failure.notice ? (
        <Box paddingBottom="2u">{failure.notice}</Box>
      ) : null}
      <SettingsItem label={intl.formatMessage(messages.lastName)}>
        {editing === "last" ? null : (
          <>
            <Text tagName="span" size="small" tone="subtle">
              {last}
            </Text>
            <Button
              type="button"
              variant="quiet"
              size="icon-sm"
              aria-label={intl.formatMessage(messages.editField, {
                label: intl.formatMessage(messages.lastName),
              })}
              disabled={editing !== null || save.isPending}
              onClick={() => setEditing("last")}
            >
              <PencilSimpleIcon aria-hidden />
            </Button>
          </>
        )}
      </SettingsItem>
      {editing === "last" ? (
        <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u" paddingBottom="2u">
          <Input
            aria-label={intl.formatMessage(messages.lastName)}
            autoFocus
            value={last}
            disabled={save.isPending}
            onChange={(event) => setLast(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !isComposing(event)) {
                event.preventDefault();
                persist();
              }
            }}
            width="fill"
          />
          <Button type="button" variant="outline" onClick={cancelEdit} disabled={save.isPending}>
            {intl.formatMessage(messages.cancel)}
          </Button>
          <Button type="button" onClick={persist} disabled={save.isPending}>
            {intl.formatMessage(messages.save)}
          </Button>
        </Box>
      ) : null}
      {editing === "last" && failure.notice ? <Box paddingBottom="2u">{failure.notice}</Box> : null}
      <SettingsItem label={intl.formatMessage(messages.email)}>
        <Text tagName="span" size="small" tone="subtle">
          {email}
        </Text>
      </SettingsItem>
    </SettingsSection>
  );
}
