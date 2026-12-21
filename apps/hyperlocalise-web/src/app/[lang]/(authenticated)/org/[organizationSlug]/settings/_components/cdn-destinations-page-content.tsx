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
import { PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import type { CdnDestination } from "@/lib/go-svc/go-svc-settings-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { CdnDestinationFormDialog } from "./cdn-destination-form-dialog";
import {
  CdnDestinationEditImpact,
  RemoveCdnDestinationDialog,
} from "./cdn-destination-usage-dialogs";
import { cdnDestinationsPageContentMessages as messages } from "./cdn-destinations-page-content.messages";
import { SettingsPageBody, SettingsPageHeader } from "./settings-page-chrome";

function queryKey(organizationSlug: string) {
  return ["cdn-destinations", organizationSlug];
}

export function CdnDestinationsPageContent({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [removing, setRemoving] = useState<CdnDestination | null>(null);
  const [editing, setEditing] = useState<CdnDestination | null>(null);

  const listQuery = useQuery({
    queryKey: queryKey(organizationSlug),
    enabled: !sessionLoading,
    queryFn: ({ signal }) => client.settings.listCdnDestinations(organizationSlug, { signal }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: queryKey(organizationSlug) });

  const destinations = listQuery.data ?? [];

  return (
    <SettingsPageBody width="wide">
      <Rows spacing="4u">
        <Row spacing="2u" align="spaceBetween" alignY="start">
          <div className="min-w-0 flex-1">
            <SettingsPageHeader title={intl.formatMessage(messages.pageTitle)} />
            <TypographyP className="mt-1 max-w-2xl" size="small" tone="subtle">
              <FormattedMessage {...messages.pageDescription} />
            </TypographyP>
          </div>
          <Button type="button" className="shrink-0" onClick={() => setIsCreateOpen(true)}>
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.addButton} />
          </Button>
        </Row>

        <section aria-label={intl.formatMessage(messages.sectionAriaLabel)}>
          {listQuery.isPending ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.loading} />
            </TypographyP>
          ) : listQuery.isError ? (
            <div className="flex flex-wrap items-center gap-3">
              <TypographyP size="small" weight="medium" tone="critical">
                <FormattedMessage {...messages.loadFailed} />
              </TypographyP>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void listQuery.refetch()}
              >
                <FormattedMessage {...messages.retry} />
              </Button>
            </div>
          ) : destinations.length === 0 ? (
            <Rows spacing="1u">
              <TypographyP size="small" weight="medium" tone="content">
                <FormattedMessage {...messages.emptyTitle} />
              </TypographyP>
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.emptyDescription} />
              </TypographyP>
            </Rows>
          ) : (
            <ul className="divide-y rounded-lg border">
              {destinations.map((destination) => (
                <li key={destination.id} className="grid gap-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="grid min-w-0 gap-1">
                      <TypographyP size="small" weight="medium">
                        {destination.name}
                      </TypographyP>
                      <TypographyP size="xsmall" tone="subtle">
                        {destination.bucket} · {destination.region}
                        {destination.usePathStyle ? " · path-style" : ""}
                      </TypographyP>
                      <code className="truncate font-mono text-xs">
                        {destination.publicBaseUrl}
                      </code>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">…{destination.maskedSecretSuffix}</Badge>
                        <Badge variant="outline">{destination.validationStatus}</Badge>
                        <DestinationUsageBadges destination={destination} />
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing(destination)}
                      >
                        <PencilSimpleIcon data-icon="inline-start" />
                        <FormattedMessage {...messages.edit} />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={destination.activeDistributionCount ? "outline" : "destructive"}
                        onClick={() => setRemoving(destination)}
                      >
                        <FormattedMessage
                          {...(destination.activeDistributionCount
                            ? messages.usage
                            : messages.remove)}
                        />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Rows>

      {isCreateOpen ? (
        <CdnDestinationFormDialog
          onClose={() => setIsCreateOpen(false)}
          onSubmit={async (input) => {
            await client.settings.createCdnDestination(organizationSlug, input);
            toast.success(intl.formatMessage(messages.created));
            setIsCreateOpen(false);
            await invalidate();
          }}
        />
      ) : null}

      {editing ? (
        <CdnDestinationFormDialog
          key={editing.id}
          destination={editing}
          onClose={() => setEditing(null)}
          renderImpact={(change) => (
            <CdnDestinationEditImpact
              organizationSlug={organizationSlug}
              destination={editing}
              change={change}
            />
          )}
          onSubmit={async (input) => {
            await client.settings.updateCdnDestination(organizationSlug, editing.id, input);
            toast.success(intl.formatMessage(messages.updated));
            setEditing(null);
            await invalidate();
          }}
        />
      ) : null}

      {removing ? (
        <RemoveCdnDestinationDialog
          key={removing.id}
          organizationSlug={organizationSlug}
          destination={removing}
          onClose={() => setRemoving(null)}
          onRemoved={async () => {
            setRemoving(null);
            toast.success(intl.formatMessage(messages.deleted));
            await invalidate();
          }}
        />
      ) : null}
    </SettingsPageBody>
  );
}

function DestinationUsageBadges({ destination }: { destination: CdnDestination }) {
  const active = destination.activeDistributionCount ?? 0;
  const revoked = destination.revokedDistributionCount ?? 0;
  if (active === 0 && revoked === 0) {
    return (
      <Badge variant="outline">
        <FormattedMessage {...messages.notUsed} />
      </Badge>
    );
  }
  return (
    <>
      {active > 0 ? (
        <Badge variant="secondary">
          <FormattedMessage {...messages.usedByActive} values={{ count: active }} />
        </Badge>
      ) : null}
      {revoked > 0 ? (
        <Badge variant="outline">
          <FormattedMessage {...messages.usedByRevoked} values={{ count: revoked }} />
        </Badge>
      ) : null}
    </>
  );
}
