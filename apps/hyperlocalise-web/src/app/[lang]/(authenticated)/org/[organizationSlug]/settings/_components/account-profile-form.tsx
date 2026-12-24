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
import { useMutation } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { accountProfileFormMessages as messages } from "./account-profile-form.messages";

export function AccountProfileForm({
  email,
  firstName,
  lastName,
}: {
  email: string;
  firstName: string;
  lastName: string;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { client } = useGoSvcClient();
  const [first, setFirst] = useState(firstName);
  const [last, setLast] = useState(lastName);
  const [savedFirst, setSavedFirst] = useState(firstName);
  const [savedLast, setSavedLast] = useState(lastName);
  const [editing, setEditing] = useState<"first" | "last" | null>(null);

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: (next: { firstName: string; lastName: string }) =>
      client.account.updateProfile(next),
    onSuccess: (account) => {
      setSavedFirst(account.firstName ?? "");
      setSavedLast(account.lastName ?? "");
      setFirst(account.firstName ?? "");
      setLast(account.lastName ?? "");
      setEditing(null);
    },
    onError: (error) => {
      setFirst(savedFirst);
      setLast(savedLast);
      const title = intl.formatMessage(messages.saveError);
      failure.show(title, goSvcErrorMessage(error, title));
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
    saveMutation.mutate({ firstName: trimmedFirst, lastName: trimmedLast });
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
              disabled={editing !== null || saveMutation.isPending}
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
            disabled={saveMutation.isPending}
            onChange={(event) => setFirst(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !isComposing(event)) {
                event.preventDefault();
                persist();
              }
            }}
            width="fill"
          />
          <Button
            type="button"
            variant="outline"
            onClick={cancelEdit}
            disabled={saveMutation.isPending}
          >
            {intl.formatMessage(messages.cancel)}
          </Button>
          <Button type="button" onClick={persist} disabled={saveMutation.isPending}>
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
              disabled={editing !== null || saveMutation.isPending}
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
            disabled={saveMutation.isPending}
            onChange={(event) => setLast(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !isComposing(event)) {
                event.preventDefault();
                persist();
              }
            }}
            width="fill"
          />
          <Button
            type="button"
            variant="outline"
            onClick={cancelEdit}
            disabled={saveMutation.isPending}
          >
            {intl.formatMessage(messages.cancel)}
          </Button>
          <Button type="button" onClick={persist} disabled={saveMutation.isPending}>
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
