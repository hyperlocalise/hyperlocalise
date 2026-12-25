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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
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
import { useAction } from "@/hooks/use-action";
import {
  isStoryblokRegion,
  STORYBLOK_REGIONS,
  type StoryblokRegion,
} from "@/lib/storyblok/constants";

import { ContentChecklist } from "./choosing-content/content-checklist";
import {
  ContentConnectionRow,
  type ContentConnection,
  type ContentConnectionProps,
} from "./choosing-content/content-connection-row";
import { TokenField } from "./choosing-content/token-field";
import { storyblokConnectionPanelMessages as messages } from "./storyblok-connection-panel.messages";

const REGION_LABELS: Record<StoryblokRegion, MessageDescriptor> = {
  eu: messages.regionEu,
  us: messages.regionUs,
  ca: messages.regionCa,
  ap: messages.regionAp,
  cn: messages.regionCn,
};

export type StoryblokConnection = ContentConnection & {
  region: StoryblokRegion;
  spaceId: string;
  folderSlugs: string[];
};

/** What a token gives access to. */
export type StoryblokDiscovery = {
  spaces: readonly { id: string; name: string }[];
  /** The space that the folders are from. */
  space: {
    id: string;
    name: string;
    languages: readonly { code: string; name: string }[];
  } | null;
  folders: readonly { id: string; name: string; fullSlug: string }[];
  /** Not every plan can export translations. */
  translationExportAvailable: boolean;
};

/** Connects a Storyblok space, and chooses which of its folders are synced. */
export function StoryblokConnectionPanel({
  onDiscover,
  onSave,
  ...props
}: ContentConnectionProps<StoryblokConnection> & {
  /** Without a token it uses the saved one. Rejects with the reason. */
  onDiscover: (input: {
    region: StoryblokRegion;
    accessToken?: string;
    spaceId?: string;
  }) => Promise<StoryblokDiscovery>;
  /** `accessToken` is left out to keep the saved one. Rejects with the reason. */
  onSave: (connection: {
    displayName: string;
    region: StoryblokRegion;
    spaceId: string;
    folderSlugs: string[];
    accessToken?: string;
  }) => Promise<void>;
}) {
  const { connection } = props;
  const intl = useIntl();
  const failure = useFailureNotice();
  const displayNameId = useId();
  const [displayName, setDisplayName] = useState(props.service.name);
  const [region, setRegion] = useState<StoryblokRegion>("eu");
  const [accessToken, setAccessToken] = useState("");
  const [spaceId, setSpaceId] = useState("");
  const [folderSlugs, setFolderSlugs] = useState<string[]>([]);
  const [discovery, setDiscovery] = useState<StoryblokDiscovery | null>(null);
  const disabled = !props.canManage;

  useEffect(() => {
    if (!connection) {
      return;
    }
    setDisplayName(connection.displayName);
    setRegion(connection.region);
    setSpaceId(connection.spaceId);
    setFolderSlugs(connection.folderSlugs);
  }, [connection]);

  const discover = useAction({
    onStart: failure.clear,
    run: (input: { spaceId: string }) =>
      onDiscover({
        region,
        accessToken: accessToken.trim() || undefined,
        spaceId: input.spaceId.trim() || undefined,
      }),
    onDone: (result) => {
      setDiscovery(result);
      if (!result.space) {
        return;
      }
      setSpaceId(result.space.id);
      if ((!displayName.trim() || displayName === props.service.name) && result.space.name) {
        setDisplayName(result.space.name);
      }
    },
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.discoverFailed), error),
  });

  const spaces = discovery?.spaces ?? [];
  const folders = discovery?.folders ?? [];
  const languages = discovery?.space?.languages ?? [];
  // The folders and languages are from one space, and its plan must allow the export.
  const discoveredSelectedSpace = spaceId !== "" && discovery?.space?.id === spaceId;
  const canSave = discoveredSelectedSpace && Boolean(discovery?.translationExportAvailable);

  return (
    <ContentConnectionRow
      {...props}
      messages={messages}
      failure={failure}
      canSave={canSave}
      onSave={async () => {
        const token = accessToken.trim();
        if (!connection && !token) {
          throw new Error(intl.formatMessage(messages.tokenRequired));
        }
        if (!spaceId) {
          throw new Error(intl.formatMessage(messages.spaceRequired));
        }
        await onSave({
          displayName: displayName.trim() || props.service.name,
          region,
          spaceId,
          folderSlugs,
          ...(token ? { accessToken: token } : {}),
        });
        setAccessToken("");
      }}
      onDisconnected={() => {
        setDiscovery(null);
        setFolderSlugs([]);
      }}
    >
      <Field>
        <FieldLabel htmlFor={displayNameId}>
          <FormattedMessage {...messages.displayNameLabel} />
        </FieldLabel>
        <Input
          id={displayNameId}
          value={displayName}
          disabled={disabled}
          onChange={(event) => setDisplayName(event.currentTarget.value)}
        />
      </Field>
      <Field>
        <FieldLabel>
          <FormattedMessage {...messages.regionLabel} />
        </FieldLabel>
        <FieldDescription>
          <FormattedMessage {...messages.regionDescription} />
        </FieldDescription>
        <Select
          value={region}
          disabled={disabled}
          onValueChange={(value) => {
            if (!isStoryblokRegion(value)) {
              return;
            }
            setRegion(value);
            // A space is in one region only.
            setSpaceId("");
            setFolderSlugs([]);
            setDiscovery(null);
          }}
        >
          <SelectTrigger>
            <SelectValue>{intl.formatMessage(REGION_LABELS[region])}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {STORYBLOK_REGIONS.map((option) => (
              <SelectItem key={option} value={option}>
                <FormattedMessage {...REGION_LABELS[option]} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <TokenField
        label={messages.accessTokenLabel}
        description={messages.accessTokenDescription}
        placeholder={connection ? messages.accessTokenKeepPlaceholder : undefined}
        showLabel={messages.showToken}
        hideLabel={messages.hideToken}
        value={accessToken}
        disabled={disabled}
        onValueChange={(token) => {
          setAccessToken(token);
          setDiscovery(null);
        }}
      />

      <Row spacing="1u" wrap="wrap" constrainChildren={false}>
        <Button
          type="button"
          variant="secondary"
          disabled={disabled || !props.isReady || discover.isPending}
          onClick={() => discover.start({ spaceId })}
        >
          <FormattedMessage {...messages.loadSpaces} />
        </Button>
      </Row>

      {spaces.length > 0 ? (
        <Field>
          <FieldLabel>
            <FormattedMessage {...messages.spaceLabel} />
          </FieldLabel>
          <Select
            value={spaceId}
            disabled={disabled || discover.isPending}
            onValueChange={(value) => {
              if (!value) {
                return;
              }
              setSpaceId(value);
              setFolderSlugs([]);
              discover.start({ spaceId: value });
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder={intl.formatMessage(messages.spacePlaceholder)}>
                {spaces.find((space) => space.id === spaceId)?.name}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {spaces.map((space) => (
                <SelectItem key={space.id} value={space.id}>
                  {space.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {discoveredSelectedSpace && !discovery?.translationExportAvailable ? (
        <Badge variant="destructive">
          <FormattedMessage {...messages.exportUnavailable} />
        </Badge>
      ) : null}

      {discoveredSelectedSpace ? (
        languages.length > 0 ? (
          <Text tone="subtle" size="small">
            <FormattedMessage
              {...messages.languagesLabel}
              values={{
                languages: intl.formatList(
                  languages.map((language) => language.name || language.code),
                  { type: "conjunction" },
                ),
              }}
            />
          </Text>
        ) : (
          <Text tone="subtle" size="small">
            <FormattedMessage {...messages.noLanguages} />
          </Text>
        )
      ) : null}

      {discoveredSelectedSpace && folders.length > 0 ? (
        <ContentChecklist
          legend={<FormattedMessage {...messages.foldersLabel} />}
          description={<FormattedMessage {...messages.foldersDescription} />}
          options={folders.map(({ name, fullSlug }) => ({
            id: fullSlug,
            name,
            slug: fullSlug,
          }))}
          checkedIds={folderSlugs}
          disabled={disabled}
          onCheckedIdsChange={setFolderSlugs}
        />
      ) : null}
    </ContentConnectionRow>
  );
}
