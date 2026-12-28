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

import { useEffect, useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";

import { ContentChecklist } from "./choosing-content/content-checklist";
import {
  ContentConnectionRow,
  type ContentConnection,
  type ContentConnectionProps,
} from "./choosing-content/content-connection-row";
import { TokenField } from "./choosing-content/token-field";
import { webflowConnectionPanelMessages as messages } from "./webflow-connection-panel.messages";

export type WebflowConnection = ContentConnection & { siteId: string; collectionIds: string[] };

/** What a token gives access to. */
export type WebflowDiscovery = {
  sites: readonly { id: string; displayName: string }[];
  /** The site that the collections are from. */
  site: { id: string; displayName: string } | null;
  collections: readonly { id: string; displayName: string; slug: string }[];
  scopes: { sitesRead: boolean };
};

/** Connects a Webflow site, and chooses which of its collections are synced. */
export function WebflowConnectionPanel({
  onDiscover,
  onSave,
  ...props
}: ContentConnectionProps<WebflowConnection> & {
  /** Without a token it uses the saved one. Rejects with the reason. */
  onDiscover: (input: { siteToken?: string; siteId?: string }) => Promise<WebflowDiscovery>;
  /** `siteToken` is left out to keep the saved one. Rejects with the reason. */
  onSave: (connection: {
    displayName: string;
    siteId: string;
    collectionIds: string[];
    siteToken?: string;
  }) => Promise<void>;
}) {
  const { connection } = props;
  const intl = useIntl();
  const failure = useFailureNotice();
  const displayNameId = useId();
  const [displayName, setDisplayName] = useState(props.service.name);
  const [siteToken, setSiteToken] = useState("");
  const [siteId, setSiteId] = useState("");
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [discovery, setDiscovery] = useState<WebflowDiscovery | null>(null);

  useEffect(() => {
    if (!connection) {
      return;
    }
    setDisplayName(connection.displayName);
    setSiteId(connection.siteId);
    setCollectionIds(connection.collectionIds);
  }, [connection]);

  const discover = useAction({
    onStart: failure.clear,
    run: () =>
      onDiscover({
        siteToken: siteToken.trim() || undefined,
        siteId: siteId.trim() || undefined,
      }),
    onDone: (result, _input: void) => {
      setDiscovery(result);
      if (!siteId && result.site?.id) {
        setSiteId(result.site.id);
      }
      if (!displayName.trim() && result.site?.displayName) {
        setDisplayName(result.site.displayName);
      }
      if (!connection) {
        setCollectionIds(result.collections.map((collection) => collection.id));
      }
    },
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.discoverFailed), error),
  });

  const collections = discovery?.collections ?? [];
  const sites = discovery?.sites ?? [];
  // The collections are from one site, so another site needs another look before it can be saved.
  const canSave = discovery !== null && siteId !== "" && discovery.site?.id === siteId;

  return (
    <ContentConnectionRow
      {...props}
      messages={messages}
      failure={failure}
      canSave={canSave}
      onSave={async () => {
        const token = siteToken.trim();
        await onSave({
          displayName: displayName.trim() || props.service.name,
          siteId,
          collectionIds,
          ...(token ? { siteToken: token } : {}),
        });
        setSiteToken("");
      }}
      onDisconnected={() => {
        setDiscovery(null);
        setCollectionIds([]);
      }}
    >
      <Field>
        <FieldLabel htmlFor={displayNameId}>
          <FormattedMessage {...messages.displayNameLabel} />
        </FieldLabel>
        <Input
          id={displayNameId}
          value={displayName}
          onChange={(event) => setDisplayName(event.currentTarget.value)}
        />
      </Field>
      <EditOnly>
        <TokenField
          label={messages.siteTokenLabel}
          description={messages.siteTokenDescription}
          placeholder={connection ? messages.siteTokenKeepPlaceholder : undefined}
          showLabel={messages.showToken}
          hideLabel={messages.hideToken}
          value={siteToken}
          onValueChange={(token) => {
            setSiteToken(token);
            setDiscovery(null);
          }}
        />
      </EditOnly>

      <EditOnly>
        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          <Button
            type="button"
            variant="secondary"
            disabled={!props.isReady || discover.isPending}
            onClick={() => discover.start()}
          >
            <FormattedMessage {...messages.testDiscover} />
          </Button>
        </Row>
      </EditOnly>

      {discovery && sites.length === 0 ? (
        <Text tone="critical" size="small" role="alert">
          <FormattedMessage
            {...(discovery.scopes.sitesRead ? messages.noSites : messages.tokenRejected)}
          />
        </Text>
      ) : null}

      {sites.length > 0 ? (
        <Field>
          <FieldLabel>
            <FormattedMessage {...messages.siteLabel} />
          </FieldLabel>
          <Select
            value={siteId}
            onValueChange={(value) => {
              if (!value) {
                return;
              }
              setSiteId(value);
              setCollectionIds([]);
              // Collections belong to the previously discovered site. Clear
              // them (keeping the site list) so a stale collection cannot be
              // saved against the new site before re-discovering.
              setDiscovery((previous) =>
                previous ? { ...previous, site: null, collections: [] } : previous,
              );
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder={intl.formatMessage(messages.selectSite)}>
                {sites.find((site) => site.id === siteId)?.displayName}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sites.map((site) => (
                <SelectItem key={site.id} value={site.id}>
                  {site.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {collections.length > 0 ? (
        <ContentChecklist
          legend={<FormattedMessage {...messages.collectionsLabel} />}
          options={collections.map(({ id, displayName: name, slug }) => ({ id, name, slug }))}
          checkedIds={collectionIds}
          onCheckedIdsChange={setCollectionIds}
        />
      ) : null}
    </ContentConnectionRow>
  );
}
