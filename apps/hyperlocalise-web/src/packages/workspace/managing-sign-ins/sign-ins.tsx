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
import { useId, useState, type ReactNode } from "react";
import { SignOutIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { platformName, readUserAgent } from "./device-names";
import { signInsMessages as messages } from "./sign-ins.messages";

export type SignIn = {
  id: string;
  /** The browser the person is looking at this in. */
  isCurrent: boolean;
  /** The computer a desktop app runs on. Null for a browser. */
  device: { name: string; platform: string } | null;
  userAgent: string | null;
  signedInAt: string;
};

export type SignOutChoice = {
  /** Also erase the changes that the desktop app has not sent yet. */
  eraseUnsent: boolean;
};

type Asking = SignIn | "others";

const signInKey = (signIn: SignIn) => signIn.id;

function signInName(intl: IntlShape, { device, userAgent }: SignIn) {
  if (device) return device.name;
  const { browser, system } = readUserAgent(userAgent);
  if (browser && system) return intl.formatMessage(messages.browserOnSystem, { browser, system });
  return browser ?? system ?? intl.formatMessage(messages.unknownBrowser);
}

/** The browsers and desktop apps a person is signed in with, each with a button that signs it out. */
export function SignIns({
  signIns,
  loadFailed = false,
  onRetry,
  onSignOut,
  onSignOutOthers,
}: {
  /** The current one first. Undefined while they load. */
  signIns: readonly SignIn[] | undefined;
  loadFailed?: boolean;
  onRetry: () => void;
  /** An error says the reason in its message. */
  onSignOut: (id: string, choice: SignOutChoice) => Promise<unknown>;
  onSignOutOthers: (choice: SignOutChoice) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [asking, setAsking] = useState<Asking | null>(null);
  const removed = useRemovedRow(signIns ?? [], signInKey);
  const done = useDoneMark();
  const others = (signIns ?? []).filter((signIn) => !signIn.isCurrent);

  let list: ReactNode;
  if (signIns) {
    list = (
      <List aria-label={intl.formatMessage(messages.title)}>
        {removed.rows.map((signIn) => {
          const mark = removed.markAt(signIn.id);
          return (
            <ListItem key={signIn.id}>
              <SettingsItem
                label={signInName(intl, signIn)}
                done={mark}
                description={<SignInFacts signIn={signIn} />}
              >
                <SignInControl
                  signIn={signIn}
                  isSignedOut={Boolean(mark)}
                  onAsk={() => setAsking(signIn)}
                />
              </SettingsItem>
            </ListItem>
          );
        })}
      </List>
    );
  } else if (loadFailed) {
    list = (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadFailed} />}
        onRetry={onRetry}
      />
    );
  } else {
    list = (
      <LoadingRows
        label={<FormattedMessage {...messages.loading} />}
        rows={2}
        density="two-lines"
        value
        flush
      />
    );
  }

  return (
    <SettingsSection
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      actions={
        <>
          {done.markAt("others")}
          {others.length > 0 ? (
            <Button type="button" variant="outline" onClick={() => setAsking("others")}>
              <FormattedMessage {...messages.signOutOthers} />
            </Button>
          ) : null}
        </>
      }
    >
      {list}
      {asking === "others" ? (
        <SignOutDialog
          title={<FormattedMessage {...messages.confirmOthersTitle} />}
          description={<FormattedMessage {...messages.confirmOthersDescription} />}
          confirmLabel={intl.formatMessage(messages.signOutOthers)}
          failedTitle={intl.formatMessage(messages.signOutOthersFailed)}
          canErase={others.some((signIn) => signIn.device)}
          onClose={() => setAsking(null)}
          onSignOut={async (choice) => {
            await onSignOutOthers(choice);
            done.show(intl.formatMessage(messages.signedOut), "others");
          }}
        />
      ) : asking ? (
        <SignOutDialog
          title={
            <FormattedMessage
              {...messages.confirmTitle}
              values={{ name: signInName(intl, asking) }}
            />
          }
          description={<FormattedMessage {...messages.confirmDescription} />}
          confirmLabel={intl.formatMessage(messages.signOutNamed, {
            name: signInName(intl, asking),
          })}
          failedTitle={intl.formatMessage(messages.signOutFailed, {
            name: signInName(intl, asking),
          })}
          canErase={asking.device !== null}
          onClose={() => setAsking(null)}
          onSignOut={async (choice) => {
            await onSignOut(asking.id, choice);
            removed.remove(asking, intl.formatMessage(messages.signedOut));
          }}
        />
      ) : null}
    </SettingsSection>
  );
}

function SignInControl({
  signIn,
  isSignedOut,
  onAsk,
}: {
  signIn: SignIn;
  isSignedOut: boolean;
  onAsk: () => void;
}) {
  const intl = useIntl();
  if (isSignedOut) return null;
  if (signIn.isCurrent) {
    return (
      <Badge variant="secondary">
        <FormattedMessage {...messages.current} />
      </Badge>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      aria-label={intl.formatMessage(messages.signOutNamed, { name: signInName(intl, signIn) })}
      onClick={onAsk}
    >
      <FormattedMessage {...messages.signOut} />
    </Button>
  );
}

/** What kind of app it is, and when the person signed in with it. */
function SignInFacts({ signIn: { device, signedInAt } }: { signIn: SignIn }) {
  const facts = [
    device ? <FormattedMessage key="app" {...messages.desktopApp} /> : null,
    device ? platformName(device.platform) : null,
    <FormattedMessage
      key="signed-in"
      {...messages.signedIn}
      values={{ when: <RelativeTime value={signedInAt} inSentence /> }}
    />,
  ].filter(Boolean);
  return facts.flatMap((fact, index) => (index > 0 ? [" · ", fact] : [fact]));
}

/** Asks before a sign-out, and whether to erase what a desktop app has not sent. */
function SignOutDialog({
  title,
  description,
  confirmLabel,
  failedTitle,
  canErase,
  onClose,
  onSignOut,
}: {
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  failedTitle: string;
  /** A desktop app is among what is signed out. */
  canErase: boolean;
  onClose: () => void;
  onSignOut: (choice: SignOutChoice) => Promise<unknown>;
}) {
  const eraseId = useId();
  const [eraseUnsent, setEraseUnsent] = useState(false);
  const failure = useFailureNotice();
  const signOut = useAction({
    onStart: failure.clear,
    run: (choice: SignOutChoice) => onSignOut(choice),
    onDone: onClose,
    onFail: (_choice, error) =>
      failure.show(failedTitle, error instanceof Error ? error.message : undefined),
  });

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={confirmLabel}
      icon={SignOutIcon}
      destructive
      pending={signOut.isPending}
      failure={failure.notice}
      onConfirm={() => signOut.start({ eraseUnsent })}
    >
      {canErase ? (
        <Box display="grid" spacing="0.5u">
          <Row spacing="1u" width="auto">
            <Checkbox
              id={eraseId}
              align="text"
              checked={eraseUnsent}
              disabled={signOut.isPending}
              onCheckedChange={(next) => setEraseUnsent(next === true)}
            />
            <Label htmlFor={eraseId} weight="regular">
              <FormattedMessage {...messages.eraseUnsent} />
            </Label>
          </Row>
          <Box paddingStart="3u">
            <Text size="xsmall" tone="subtle" aria-live="polite">
              <FormattedMessage {...(eraseUnsent ? messages.unsentErased : messages.unsentKept)} />
            </Text>
          </Box>
        </Box>
      ) : null}
    </ConfirmDialog>
  );
}
