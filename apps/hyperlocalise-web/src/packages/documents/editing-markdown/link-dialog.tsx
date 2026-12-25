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
import { createRoot } from "react-dom/client";
import { LinkIcon } from "@phosphor-icons/react";
import { FormattedMessage, RawIntlProvider, useIntl, type IntlShape } from "react-intl";

import { FormDialog } from "@/components/ui/form-dialog";
import { OptionInput, OptionRow } from "@/components/ui/option-row";

import { linkDialogMessages as messages } from "./link-dialog.messages";

function LinkDialog({
  open,
  initialUrl,
  onResolve,
}: {
  open: boolean;
  initialUrl: string;
  onResolve: (url: string | null) => void;
}) {
  const intl = useIntl();
  const [url, setUrl] = useState(initialUrl);
  const label = intl.formatMessage(messages.linkDialogUrlLabel);

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onResolve(null);
      }}
      title={<FormattedMessage {...messages.linkDialogTitle} />}
      description={<FormattedMessage {...messages.linkDialogDescription} />}
      size="lg"
      submitIcon={<LinkIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.linkDialogSave} />}
      onSubmit={() => onResolve(url.trim())}
    >
      <OptionRow label={label}>
        <OptionInput
          label={label}
          width="full"
          icon={<LinkIcon />}
          inputMode="url"
          spellCheck={false}
          autoCapitalize="off"
          value={url}
          onValueChange={setUrl}
        />
      </OptionRow>
    </FormDialog>
  );
}

/**
 * Asks for a link's address. Resolves to the trimmed text, which may be empty, or `null` when the
 * person cancels.
 */
export function promptMarkdownEditorLink(
  intl: IntlShape,
  initialUrl = "https://",
): Promise<string | null> {
  return new Promise((resolve) => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let settled = false;

    const render = (open: boolean) =>
      root.render(
        // The dialog has a page root of its own, outside the providers of the editor.
        <RawIntlProvider value={intl}>
          <LinkDialog open={open} initialUrl={initialUrl} onResolve={finish} />
        </RawIntlProvider>,
      );
    const finish = (url: string | null) => {
      if (settled) return;
      settled = true;
      render(false);
      queueMicrotask(() => {
        root.unmount();
        container.remove();
        resolve(url);
      });
    };

    render(true);
  });
}
