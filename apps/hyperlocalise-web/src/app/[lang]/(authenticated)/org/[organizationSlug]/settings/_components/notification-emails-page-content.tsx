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

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client-instance";
import { SUPPORTED_APP_LOCALES } from "@/lib/app-i18n/locales";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  emailTextProblem,
  emailVariables,
  type NotificationEmailLocale,
} from "@/lib/notifications/notification-email-texts";
import type {
  EmailDraft,
  EmailRules,
  SavedEmail,
  SaveEmailResult,
} from "@/packages/workspace/writing-emails/emails";
import { EmailsPageView } from "@/packages/workspace/writing-emails/emails-page-view";
import type { LoadEmailPreview } from "@/packages/workspace/writing-emails/use-email-preview";

const RULES: EmailRules = {
  locales: SUPPORTED_APP_LOCALES,
  variables: emailVariables,
  problem: emailTextProblem,
};

const asRequest = (draft: EmailDraft) => ({
  ...draft,
  locale: draft.locale as NotificationEmailLocale,
});

/** Loads, saves and tries out the workspace's own words for its notification emails. */
export function NotificationEmailsPageContent({
  organizationSlug,
  userEmail,
}: {
  organizationSlug: string;
  userEmail: string;
}) {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const queryKey = ["notification-emails", organizationSlug];

  const emailsQuery = useQuery({
    queryKey,
    enabled: !loading,
    queryFn: async ({ signal }) =>
      (await client.notificationEmail.list(organizationSlug, { signal })).notificationEmails,
  });

  const loadPreview = useCallback<LoadEmailPreview>(
    async (draft, layout, signal) => {
      const response = await apiClient.api.orgs[":organizationSlug"][
        "notification-emails"
      ].preview.$post(
        { param: { organizationSlug }, json: { ...asRequest(draft), layout } },
        { init: { signal } },
      );
      if (!response.ok) throw new Error(`preview answered ${response.status}`);
      return (await response.json()).preview;
    },
    [organizationSlug],
  );

  function putInList(saved: SavedEmail) {
    queryClient.setQueryData<SavedEmail[]>(queryKey, (emails = []) => [
      ...emails.filter(({ type, locale }) => type !== saved.type || locale !== saved.locale),
      saved,
    ]);
  }

  async function save(draft: EmailDraft, expectedRevision: number): Promise<SaveEmailResult> {
    const { type, locale, subject, message } = draft;
    try {
      const { notificationEmail } = await client.notificationEmail.save(
        organizationSlug,
        { type, locale },
        { subject, message, expectedRevision },
      );
      putInList(notificationEmail);
      return { status: "saved", saved: notificationEmail };
    } catch (error) {
      if (error instanceof GoSvcClientError && error.code === "notification_email_changed") {
        const { data } = await emailsQuery.refetch();
        const latest = data?.find((email) => email.type === type && email.locale === locale);
        return { status: "changed", latest: latest ?? null };
      }
      return withGoSvcErrorReason(Promise.reject(error));
    }
  }

  async function sendTest(draft: EmailDraft) {
    const response = await apiClient.api.orgs[":organizationSlug"][
      "notification-emails"
    ].test.$post({ param: { organizationSlug }, json: asRequest(draft) });
    if (response.ok) return;
    const body: { message?: unknown } | null = await response.json().catch(() => null);
    throw new Error(typeof body?.message === "string" ? body.message : "");
  }

  return (
    <EmailsPageView
      saved={emailsQuery.data}
      isError={emailsQuery.isError}
      onRetry={() => void emailsQuery.refetch()}
      rules={RULES}
      testAddress={userEmail}
      loadPreview={loadPreview}
      onSave={save}
      onSendTest={sendTest}
    />
  );
}
