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
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { DueDate } from "@/components/ui/due-date";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Title } from "@/components/ui/typography";
import { LanguageList } from "@/components/ui/language";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import {
  getCrowdinLanguageLabel,
  getCrowdinTargetLocales,
  getProviderPayloadString,
} from "../../../../../jobs/_components/provider-crowdin-job-display";

import { type ProviderBackedJobFields } from "./job-detail-types";
import { jobProviderDetailSectionViewMessages as messages } from "./job-provider-detail-section-view.messages";

export type JobProviderExternalLinkRenderer = (props: { href: string; label: string }) => ReactNode;

export type JobProviderSourceFilesRenderer = (props: {
  job: ProviderBackedJobFields;
  organizationSlug: string;
  projectId: string;
}) => ReactNode;

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  const intl = useIntl();

  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-break-word text-sm text-subtle-foreground">
        {value ?? intl.formatMessage(messages.emptyValue)}
      </dd>
    </div>
  );
}

function defaultRenderExternalLink({
  href,
  label,
}: Parameters<JobProviderExternalLinkRenderer>[0]) {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-foreground underline decoration-border underline-offset-4 hover:decoration-muted-foreground"
    >
      {label}
    </Link>
  );
}

export function JobProviderDetailSectionView({
  job,
  organizationSlug,
  projectId,
  renderExternalLink = defaultRenderExternalLink,
  renderSourceFiles,
  showProviderMetadata = true,
}: {
  job: ProviderBackedJobFields;
  organizationSlug: string;
  projectId: string | null;
  renderExternalLink?: JobProviderExternalLinkRenderer;
  renderSourceFiles?: JobProviderSourceFilesRenderer;
  showProviderMetadata?: boolean;
}) {
  const intl = useIntl();
  const crowdinDescription =
    getProviderPayloadString(job.externalProviderPayload, "description")?.trim() ?? "";
  const [sourceFilesExpanded, setSourceFilesExpanded] = useState(false);

  return (
    <>
      {showProviderMetadata ? (
        <Box
          display="flex"
          flexDirection="column"
          spacing="1.5u"
          tagName="section"
          borderRadius="medium"
          border="standard"
          background="muted"
          padding="2u"
        >
          <Row
            spacing="1.5u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <Title tagName="h2" typographyRole="card-title">
              <FormattedMessage {...messages.providerDetailsHeading} />
            </Title>
            <Badge variant="outline" capitalization="capitalize">
              {job.externalProviderKind}
            </Badge>
          </Row>
          <dl className="divide-y divide-border">
            <DetailRow
              label={intl.formatMessage(messages.labelProviderTitle)}
              value={job.externalTitle}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelProviderStatus)}
              value={job.externalStatus}
            />
            {job.externalProviderKind === "crowdin" ? (
              <>
                <DetailRow
                  label={intl.formatMessage(messages.labelLanguage)}
                  value={
                    getCrowdinLanguageLabel(job.externalProviderPayload) ??
                    intl.formatMessage(messages.emptyValue)
                  }
                />
                <DetailRow
                  label={intl.formatMessage(messages.labelTargetLocales)}
                  value={
                    <LanguageList
                      locales={getCrowdinTargetLocales(
                        job.externalProviderPayload,
                        job.externalTargetLocales ?? [],
                      )}
                      show="full"
                      empty={intl.formatMessage(messages.emptyValue)}
                    />
                  }
                />
                <div className="grid gap-1 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-sm text-muted-foreground">
                    <FormattedMessage {...messages.labelDescription} />
                  </dt>
                  <dd className="min-w-0 text-sm text-subtle-foreground">
                    {crowdinDescription ? (
                      <MarkdownPreview
                        value={crowdinDescription}
                        className="border-border bg-transparent"
                      />
                    ) : (
                      intl.formatMessage(messages.emptyValue)
                    )}
                  </dd>
                </div>
              </>
            ) : (
              <DetailRow
                label={intl.formatMessage(messages.labelTargetLocales)}
                value={
                  job.externalTargetLocales?.length ? (
                    <LanguageList locales={job.externalTargetLocales} show="full" />
                  ) : null
                }
              />
            )}
            <DetailRow
              label={intl.formatMessage(messages.labelAssignees)}
              value={job.externalAssignedUsers?.join(", ")}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelDeadline)}
              value={<DueDate value={job.externalDueDate} />}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelExternalJobId)}
              value={job.externalJobId}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelExternalTaskId)}
              value={job.externalTaskId}
            />
            <DetailRow
              label={intl.formatMessage(messages.labelProviderLink)}
              value={
                job.externalUrl
                  ? renderExternalLink({
                      href: job.externalUrl,
                      label: intl.formatMessage(messages.openInProvider, {
                        providerKind: getTmsProviderBranding(job.externalProviderKind).name,
                      }),
                    })
                  : intl.formatMessage(messages.emptyValue)
              }
            />
            <DetailRow label={intl.formatMessage(messages.labelRawError)} value={job.lastError} />
          </dl>
        </Box>
      ) : null}

      {projectId && renderSourceFiles ? (
        <Box
          tagName="section"
          borderRadius="medium"
          border="standard"
          background="muted"
          padding="2u"
        >
          <Row
            spacing="1.5u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <Title tagName="h2" typographyRole="card-title">
              <FormattedMessage {...messages.sourceFilesHeading} />
            </Title>
            {!sourceFilesExpanded ? (
              <Button size="sm" variant="outline" onClick={() => setSourceFilesExpanded(true)}>
                <FormattedMessage {...messages.showSourceFiles} />
              </Button>
            ) : null}
          </Row>
          {sourceFilesExpanded ? (
            renderSourceFiles({ job, organizationSlug, projectId })
          ) : (
            <Box tagName="p" textSize="small" textTone="subtle" paddingTop="1.5u">
              <FormattedMessage {...messages.sourceFilesCollapsedHint} />
            </Box>
          )}
        </Box>
      ) : null}
    </>
  );
}
