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
import { useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Rows } from "@/components/ui/layout/rows";

import { markdownEditorMessages } from "./markdown-editor.messages";

export type MarkdownEditorLinkLabels = {
  title: string;
  urlLabel: string;
  save: string;
  cancel: string;
};

export function getMarkdownEditorLinkLabels(intl: IntlShape): MarkdownEditorLinkLabels {
  return {
    title: intl.formatMessage(markdownEditorMessages.linkDialogTitle),
    urlLabel: intl.formatMessage(markdownEditorMessages.linkDialogUrlLabel),
    save: intl.formatMessage(markdownEditorMessages.linkDialogSave),
    cancel: intl.formatMessage(markdownEditorMessages.linkDialogCancel),
  };
}

function MarkdownEditorLinkDialog({
  open,
  initialUrl,
  labels,
  onResolve,
}: {
  open: boolean;
  initialUrl: string;
  labels: MarkdownEditorLinkLabels;
  onResolve: (url: string | null) => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onResolve(null);
      }}
    >
      <DialogContent
        showCloseButton={false}
        size="sm"
        spacing="2u"
        initialFocus={() => inputRef.current}
      >
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            onResolve(url.trim());
          }}
        >
          <Rows spacing="1u">
            <Label htmlFor={inputId}>{labels.urlLabel}</Label>
            <Input
              ref={inputRef}
              id={inputId}
              type="text"
              inputMode="url"
              value={url}
              autoComplete="off"
              spellCheck={false}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setUrl(event.target.value)}
            />
          </Rows>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onResolve(null)}>
              {labels.cancel}
            </Button>
            <Button type="submit">{labels.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Asks for a link's address. Resolves to the trimmed text, which may be empty, or `null` when the
 * person cancels.
 */
export function promptMarkdownEditorLink(
  labels: MarkdownEditorLinkLabels,
  initialUrl = "https://",
): Promise<string | null> {
  return new Promise((resolve) => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let settled = false;

    const render = (open: boolean) =>
      root.render(
        <MarkdownEditorLinkDialog
          open={open}
          initialUrl={initialUrl}
          labels={labels}
          onResolve={finish}
        />,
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
