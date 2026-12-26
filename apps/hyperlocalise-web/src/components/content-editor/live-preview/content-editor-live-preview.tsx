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
import { AppWindowIcon, WarningIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";

import { contentEditorLivePreviewMessages as messages } from "./content-editor-live-preview.messages";
import type { LivePreview } from "./live-preview-context";
import type { LivePreviewStore } from "./store/live-preview-store";

/** An address the way people name it: without the scheme. */
function siteName(site: string) {
  return site.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/**
 * Opens a staging page that shows the draft as it is typed, and says what the page answered. Saved
 * previews don't depend on it and stay where they are.
 */
export const ContentEditorLivePreview = observer(function ContentEditorLivePreview({
  livePreview,
  targetLocale,
  hasSavedPreview,
}: {
  livePreview: LivePreview;
  targetLocale: string;
  /** Previews captured earlier show under this one. */
  hasSavedPreview: boolean;
}) {
  const intl = useIntl();
  const { sites, store, controller } = livePreview;
  const [choice, setChoice] = useState("");
  const site = sites.includes(choice) ? choice : sites[0]!;
  const connected = store.status === "connected";

  return (
    <Rows spacing="1u" data-testid="content-editor-live-preview">
      {sites.length > 1 ? (
        <Select
          value={site}
          onValueChange={(value) => {
            if (typeof value === "string") setChoice(value);
          }}
        >
          <SelectTrigger size="sm" aria-label={intl.formatMessage(messages.siteLabel)} width="full">
            <SelectValue>{siteName(site)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {sites.map((candidate) => (
              <SelectItem key={candidate} value={candidate}>
                {siteName(candidate)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={connected ? controller.focus : () => controller.open(site, targetLocale)}
        >
          <AppWindowIcon className="size-4" data-icon="inline-start" />
          <FormattedMessage
            {...(connected
              ? messages.showWindow
              : store.isOpen
                ? messages.openAgain
                : messages.open)}
          />
        </Button>
        {store.isOpen ? (
          <Button type="button" size="sm" variant="ghost" onClick={controller.close}>
            <FormattedMessage {...messages.disconnect} />
          </Button>
        ) : null}
      </Row>
      <Box role="status">
        <LivePreviewStatusText store={store} hasSavedPreview={hasSavedPreview} />
        <LivePreviewLayout store={store} />
      </Box>
    </Rows>
  );
});

function selectStatus(store: LivePreviewStore) {
  if (store.problem) return messages[store.problem];
  if (store.status === "idle") return messages.intro;
  if (store.isSlow) return messages.slow;
  if (store.status !== "connected" || !store.strings) return messages.waiting;
  if (store.strings.length === 0) return messages.noStrings;
  if (store.activeCount === 0) return messages.notOnPage;
  return store.draftCount > 0 ? messages.showing : messages.connected;
}

const LivePreviewStatusText = observer(function LivePreviewStatusText({
  store,
  hasSavedPreview,
}: {
  store: LivePreviewStore;
  hasSavedPreview: boolean;
}) {
  return (
    <Text size="xsmall" lineHeight="relaxed" tone="subtle">
      <FormattedMessage {...selectStatus(store)} values={{ count: store.draftCount }} />
      {hasSavedPreview && (store.problem || store.isSlow) ? (
        <>
          {" "}
          <FormattedMessage {...messages.savedPreviews} />
        </>
      ) : null}
    </Text>
  );
});

/** What the page measured for the draft it shows now. It only advises, as with saved previews. */
const LivePreviewLayout = observer(function LivePreviewLayout({
  store,
}: {
  store: LivePreviewStore;
}) {
  const { layout } = store;
  if (!layout) return null;
  const { counts, viewportWidth: width } = layout;
  const warnings = [
    { message: messages.layoutClipped, count: counts.clipped },
    { message: messages.layoutEllipsis, count: counts.ellipsis },
    { message: messages.layoutOverflow, count: counts.overflow },
  ].filter(({ count }) => count > 0);
  const notes = [
    { message: messages.layoutExisting, count: counts.existing },
    { message: messages.layoutUnknown, count: counts.unknown },
    { message: messages.layoutUnsupported, count: counts.unsupported },
  ].filter(({ count }) => count > 0);
  if (warnings.length === 0 && notes.length === 0 && counts.fits > 0) {
    notes.push({ message: messages.layoutFits, count: counts.fits });
  }

  return (
    <>
      {warnings.length > 0 ? (
        <Box paddingTop="1u">
          <Alert intent="warning" size="compact" announce="static">
            <WarningIcon aria-hidden />
            <AlertDescription>
              {warnings.map(({ message, count }) => (
                <Text size="xsmall" key={message.id}>
                  <FormattedMessage {...message} values={{ count, width }} />
                </Text>
              ))}
            </AlertDescription>
          </Alert>
        </Box>
      ) : null}
      {notes.map(({ message, count }) => (
        <Text size="xsmall" lineHeight="relaxed" tone="subtle" key={message.id}>
          <FormattedMessage {...message} values={{ count, width }} />
        </Text>
      ))}
    </>
  );
});
