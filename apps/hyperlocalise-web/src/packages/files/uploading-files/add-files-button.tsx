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
import { useRef } from "react";
import { FormattedMessage } from "react-intl";
import { UploadSimpleIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";

import { addFilesButtonMessages as messages } from "./add-files-button.messages";

/** Opens the file picker of the system. */
export function AddFilesButton({
  accept,
  disabled = false,
  onAddFiles,
}: {
  /** The file types to offer, as in the `accept` of a file input. */
  accept: string;
  disabled?: boolean;
  onAddFiles: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        width="full-on-mobile"
      >
        <UploadSimpleIcon />
        <FormattedMessage {...messages.addFiles} />
      </Button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          onAddFiles(Array.from(event.target.files ?? []));
          event.currentTarget.value = "";
        }}
      />
    </>
  );
}
