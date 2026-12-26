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
import { createRoot } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { LinkIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, RawIntlProvider, useIntl, type IntlShape } from "react-intl";

import { FileDropArea } from "@/components/ui/file-drop-area";
import { FormDialog } from "@/components/ui/form-dialog";
import { OptionInput, OptionRow } from "@/components/ui/option-row";

import {
  createMarkdownEditorMappedPosTracker,
  insertMarkdownEditorImage,
  isValidMarkdownEditorImageSrc,
  MARKDOWN_EDITOR_IMAGE_ACCEPT,
  MARKDOWN_EDITOR_IMAGE_MAX_BYTES,
  type MarkdownEditorUploadImageFiles,
} from "./image-upload";
import { addingImagesMessages as messages } from "./adding-images.messages";

export type MarkdownEditorImageSourceResult =
  | { kind: "upload"; file: File }
  | { kind: "url"; src: string };

function ImageSourceDialog({
  open,
  allowUpload,
  onResolve,
}: {
  open: boolean;
  allowUpload: boolean;
  onResolve: (result: MarkdownEditorImageSourceResult | null) => void;
}) {
  const intl = useIntl();
  const [url, setUrl] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const invalid = showErrors && !isValidMarkdownEditorImageSrc(url);
  const label = intl.formatMessage(messages.imagePrompt);

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onResolve(null);
      }}
      size="lg"
      title={<FormattedMessage {...messages.imageSourceDialogTitle} />}
      description={<FormattedMessage {...messages.imageSourceDescription} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.imageSourceInsert} />}
      onSubmit={() => {
        if (!isValidMarkdownEditorImageSrc(url)) {
          setShowErrors(true);
          return;
        }
        onResolve({ kind: "url", src: url.trim() });
      }}
    >
      {allowUpload ? (
        <FileDropArea
          accept={MARKDOWN_EDITOR_IMAGE_ACCEPT}
          maxSize={MARKDOWN_EDITOR_IMAGE_MAX_BYTES}
          title={<FormattedMessage {...messages.imageSourceUpload} />}
          hint={<FormattedMessage {...messages.imageSourceHint} />}
          onFiles={([file]) => {
            if (file) onResolve({ kind: "upload", file });
          }}
        />
      ) : null}
      <OptionRow
        label={
          <FormattedMessage {...(allowUpload ? messages.imageSourceOrLink : messages.imageLink)} />
        }
        error={invalid ? <FormattedMessage {...messages.imageLinkInvalid} /> : undefined}
      >
        <OptionInput
          label={label}
          width="full"
          icon={<LinkIcon />}
          inputMode="url"
          autoFocus={!allowUpload}
          spellCheck={false}
          autoCapitalize="off"
          placeholder={intl.formatMessage(messages.imageSourceUrlPlaceholder)}
          invalid={invalid}
          value={url}
          onValueChange={setUrl}
        />
      </OptionRow>
    </FormDialog>
  );
}

/** Asks for an image: a file, or a link to one. Resolves to `null` when the person cancels. */
export function promptMarkdownEditorImageSource(
  intl: IntlShape,
  options: { allowUpload: boolean },
): Promise<MarkdownEditorImageSourceResult | null> {
  return new Promise((resolve) => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let settled = false;

    const render = (open: boolean) =>
      root.render(
        // The dialog has a page root of its own, outside the providers of the editor.
        <RawIntlProvider value={intl}>
          <ImageSourceDialog open={open} allowUpload={options.allowUpload} onResolve={finish} />
        </RawIntlProvider>,
      );
    const finish = (result: MarkdownEditorImageSourceResult | null) => {
      if (settled) return;
      settled = true;
      render(false);
      queueMicrotask(() => {
        root.unmount();
        container.remove();
        resolve(result);
      });
    };

    render(true);
  });
}

/**
 * Opens the image source dialog, then inserts via URL or upload while remapping
 * the original caret through any edits made while the dialog is open.
 */
export async function insertMarkdownEditorImageViaSourceDialog(
  editor: Editor,
  intl: IntlShape,
  options: {
    allowUpload: boolean;
    uploadImageFiles?: MarkdownEditorUploadImageFiles | null;
    pos?: number;
  },
): Promise<boolean> {
  const insertPosTracker = createMarkdownEditorMappedPosTracker(
    editor,
    options.pos ?? editor.state.selection.from,
  );
  try {
    const choice = await promptMarkdownEditorImageSource(intl, {
      allowUpload: options.allowUpload,
    });
    if (!choice) {
      return false;
    }
    if (choice.kind === "url") {
      return (
        insertMarkdownEditorImage(editor, {
          src: choice.src,
          pos: insertPosTracker.getPos(),
        }) !== false
      );
    }
    if (!options.uploadImageFiles) {
      return false;
    }
    return options.uploadImageFiles(editor, [choice.file], { pos: insertPosTracker.getPos() });
  } finally {
    insertPosTracker.stop();
  }
}
