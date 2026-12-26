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
import * as React from "react";
import { UploadSimpleIcon, XIcon } from "@phosphor-icons/react";
import * as SDK from "@ui-sdk/react/file-input";
import { fileKindOf } from "@/components/ui/file-kind";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import type { FileProgress } from "@/components/ui/file-progress";
import { FileProgressIcon } from "@/components/ui/file-progress-icon";
import { FileProgressText, isOnItsWay } from "@/components/ui/file-progress-text";
import { fileKindMessages } from "@/components/ui/file-kind.messages";
import { useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { MiddleCutText } from "./middle-cut-text";
import { cn } from "@/lib/primitives/cn";

import { fileDropAreaMessages as messages } from "./file-drop-area.messages";
import { formatFileSize } from "./format-file-size";

const NO_FILES: File[] = [];

type FileRules = {
  /** File types, such as `.csv,image/*`. Checked for dropped and pasted files too. */
  accept?: string;
  multiple?: boolean;
  /** The picker takes a folder and gives every file in it. Dropped folders are always read. */
  directory?: boolean;
  /** The most files taken at a time. */
  maxFiles?: number;
  /** The largest file, in bytes. */
  maxSize?: number;
  disabled?: boolean;
  /**
   * Hands refused files over too, after the good ones, and says nothing about them. For a page that
   * checks each file itself and shows what is wrong beside its name.
   */
  includeRefused?: boolean;
  /** Gets the files that passed the checks. The component doesn't keep them. */
  onFiles: (files: File[]) => void;
};

function rejectionMessage(intl: IntlShape, rejected: SDK.FileRejection[], rules: FileRules) {
  const [first] = rejected;
  if (!first) return null;
  const name = first.file.name;
  switch (first.reasons[0]) {
    case "file-type":
      return intl.formatMessage(messages.unsupportedType, { name });
    case "file-too-large":
      return intl.formatMessage(messages.tooLarge, {
        name,
        limit: formatFileSize(intl, rules.maxSize ?? 0),
      });
    case "file-too-small":
      return intl.formatMessage(messages.empty, { name });
    case "too-many-files":
      return intl.formatMessage(messages.tooManyFiles, {
        count: rules.multiple || rules.directory ? (rules.maxFiles ?? 1) : 1,
      });
    default:
      return intl.formatMessage(messages.notAdded, { name });
  }
}

/** The rules as ui-sdk takes them. It never holds a file, so the same one can be picked twice. */
function useFileInput(rules: FileRules, onReject: (message: string | null) => void) {
  const intl = useIntl();
  const { accept, multiple, directory, maxFiles, maxSize, disabled, includeRefused, onFiles } =
    rules;
  const handedOver = React.useRef(false);
  return {
    accept,
    multiple,
    directory,
    maxFiles,
    maxSize,
    minSize: 1,
    disabled,
    value: NO_FILES,
    onValueChange: (_: File[], { added, rejected }: SDK.FileInputValueChangeDetails) => {
      onReject(null);
      const refused = includeRefused ? rejected.map(({ file }) => file) : NO_FILES;
      handedOver.current = refused.length > 0;
      if (added.length > 0) onFiles([...added, ...refused]);
    },
    // Runs after `onValueChange`, or without it when no file was taken.
    onReject: (rejected: SDK.FileRejection[]) => {
      if (!includeRefused) onReject(rejectionMessage(intl, rejected, rules));
      else if (!handedOver.current) onFiles(rejected.map(({ file }) => file));
      handedOver.current = false;
    },
    // A refused file shows its reason in an alert, so only say what was added.
    announcement: ({ added }: SDK.FileInputChange) =>
      added.length > 0
        ? intl.formatMessage(messages.added, { count: added.length, name: added[0]!.name })
        : null,
  };
}

type FileDropAreaProps = FileRules & {
  /** Goes on the button, so that a `FieldLabel` can point to it. */
  id?: string;
  /** What to drop. Defaults to "Drop a file here". */
  title?: React.ReactNode;
  /** The types and size allowed. */
  hint?: React.ReactNode;
  /** Adds a second button, which picks a folder and gives every file in it. */
  allowFolder?: boolean;
  /** `compact` is one row, for use above a list of files. */
  size?: "default" | "compact";
  /** Shows a spinner and takes no files. Say what is happening in `title`. */
  busy?: boolean;
  /** An error from the upload. Refused files are explained without it. */
  error?: React.ReactNode;
};

/**
 * An area to drop, paste or choose files. It checks type, size and count, and says why a file was
 * refused. Show the chosen files with `FileRow`. For a button alone, use `FilePickerButton`.
 */
function FileDropArea({
  id,
  title,
  hint,
  allowFolder = false,
  size = "default",
  busy = false,
  error,
  ...rules
}: FileDropAreaProps) {
  const intl = useIntl();
  const [controller] = React.useState(SDK.createFileInputController);
  const [folderController] = React.useState(SDK.createFileInputController);
  const [rejection, setRejection] = React.useState<string | null>(null);
  const disabled = rules.disabled || busy;
  const fileInput = useFileInput({ ...rules, disabled }, setRejection);
  const folderInput = useFileInput({ ...rules, disabled, directory: true }, setRejection);
  const compact = size === "compact";
  const descriptionId = React.useId();
  const shownError = rejection ?? error;

  const area = (
    <SDK.FileInput {...fileInput} controller={controller} className="grid min-w-0 gap-2">
      <SDK.FileInputDropzone
        aria-busy={busy || undefined}
        // The button inside is what keyboards and screen readers use. This only makes the target
        // bigger for a pointer.
        onClick={(event) => {
          if (!disabled && !(event.target as Element).closest("button")) controller.open();
        }}
        className={cn(
          "flex min-w-0 cursor-pointer items-center rounded-lg border border-dashed border-input bg-muted transition-colors duration-feedback hover:border-foreground/40 data-disabled:cursor-default data-disabled:hover:border-input data-dragging:border-primary data-dragging:bg-primary-muted data-drag-reject:border-destructive data-drag-reject:bg-destructive-muted",
          compact
            ? "flex-wrap gap-3 px-3 py-2.5"
            : "min-h-36 flex-col justify-center gap-3 px-6 py-6",
        )}
      >
        {busy ? (
          <Spinner size="lg" />
        ) : (
          <UploadSimpleIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        )}
        <div
          id={descriptionId}
          className={cn(
            "grid min-w-0 gap-0.5",
            compact ? "flex-1 basis-40 text-start" : "text-center",
          )}
          aria-live="polite"
        >
          <span className="text-sm font-medium wrap-anywhere text-foreground">
            {title ?? intl.formatMessage(rules.multiple ? messages.dropFiles : messages.dropFile)}
          </span>
          {hint ? (
            <span className="text-xs text-pretty wrap-anywhere text-muted-foreground">{hint}</span>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <SDK.FileInputTrigger
            id={id}
            aria-describedby={descriptionId}
            render={
              <Button type="button" variant="outline" size="sm">
                {intl.formatMessage(rules.multiple ? messages.chooseFiles : messages.chooseFile)}
              </Button>
            }
          />
          {allowFolder ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => folderController.open()}
            >
              {intl.formatMessage(messages.chooseFolder)}
            </Button>
          ) : null}
        </div>
      </SDK.FileInputDropzone>
      {shownError ? (
        <p role="alert" className="text-sm wrap-anywhere text-destructive">
          {shownError}
        </p>
      ) : null}
    </SDK.FileInput>
  );
  if (!allowFolder) return area;
  return (
    <div className="min-w-0">
      {area}
      <SDK.FileInput {...folderInput} controller={folderController} className="hidden" />
    </div>
  );
}

type FilePickerButtonProps = FileRules &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size"> & { children: React.ReactNode };

/** A button that opens the file picker, with the same checks. Says in a toast why a file was refused. */
function FilePickerButton({
  children,
  variant = "outline",
  size = "sm",
  ...rules
}: FilePickerButtonProps) {
  const fileInput = useFileInput(rules, (message) => {
    if (message) toast.error(message);
  });
  return (
    <SDK.FileInput {...fileInput} className="inline-flex">
      <SDK.FileInputTrigger
        render={
          <Button type="button" variant={variant} size={size}>
            {children}
          </Button>
        }
      />
    </SDK.FileInput>
  );
}

type FileRowProps = {
  file: Pick<File, "name" | "size">;
  /** Shown instead of the name, for a file that came in a folder. */
  path?: string;
  /** Where the file goes, as a `PropertyMenu showCaret` under its name. */
  into?: React.ReactNode;
  /**
   * How far its upload is, around the icon and in words in place of the kind and size. With a
   * `detail` of its own, put a `FileProgressText` in there.
   */
  progress?: FileProgress;
  /** Replaces the kind and size. */
  detail?: React.ReactNode;
  /** Why the file can't be used yet, in red below it. */
  problem?: React.ReactNode;
  /** Shows a remove button. */
  onRemove?: () => void;
  disabled?: boolean;
  /** `none` is for a list of files with choices. On phones the choices go below the name. */
  frame?: "outline" | "none";
  /** More controls, placed before the remove button. */
  children?: React.ReactNode;
};

/** "Document · 1.2 MB". The first line of a `FileRow` with a `detail` of its own. */
function fileKindAndSize(intl: IntlShape, file: Pick<File, "name" | "size">) {
  return [
    intl.formatMessage(fileKindMessages[fileKindOf(file.name)]),
    formatFileSize(intl, file.size),
  ].join(" \u00b7 ");
}

/** A chosen file, with its kind and size, and a way to remove it. */
function FileRow({
  file,
  path = file.name,
  into,
  progress,
  detail,
  problem,
  onRemove,
  disabled,
  frame = "outline",
  children,
}: FileRowProps) {
  const intl = useIntl();
  const bare = frame === "none";
  return (
    <div
      data-slot="file-row"
      className={cn(
        "flex min-w-0 gap-3",
        bare
          ? "items-start py-2 max-sm:flex-wrap"
          : "items-center rounded-lg border border-border px-3 py-2",
      )}
    >
      {progress ? (
        <FileProgressIcon path={file.name} progress={progress} />
      ) : (
        <span className={cn("flex shrink-0", bare && "h-5 items-center")}>
          <FileKindIcon path={file.name} size={bare ? "medium" : "large"} />
        </span>
      )}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 text-sm font-medium text-foreground">
          <MiddleCutText>{path}</MiddleCutText>
        </span>
        {/* A value has 8px of its own, which this takes back. */}
        {into ? <div className="-ms-2 flex min-w-0">{into}</div> : null}
        <div className="min-w-0 text-xs text-muted-foreground empty:hidden">
          {detail !== undefined ? (
            detail
          ) : isOnItsWay(progress) ? (
            <FileProgressText size={file.size} progress={progress} />
          ) : (
            fileKindAndSize(intl, file)
          )}
        </div>
        {problem ? <p className="text-xs text-pretty text-destructive">{problem}</p> : null}
      </div>
      {bare && children ? (
        // On phones it starts where the name does: 20px of icon, or 40px with progress, and a gap of
        // 12px, less the 8px that a value has of its own.
        <div
          className={cn(
            "-my-1 flex min-w-0 max-sm:order-last max-sm:basis-full sm:max-w-52",
            progress ? "max-sm:ps-11" : "max-sm:ps-6",
          )}
        >
          {children}
        </div>
      ) : (
        children
      )}
      {onRemove ? (
        // As high as the name, so that it stays beside it when there is more below.
        <span className={cn("flex shrink-0", bare && "h-5 items-center")}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={intl.formatMessage(messages.removeFile, { name: path })}
            onClick={onRemove}
          >
            <XIcon />
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** Where a file sits in the folder it was dropped or picked with; its name when it came alone. */
const filePathInFolder: (file: File) => string = SDK.relativePath;

export { fileKindAndSize, FileDropArea, FilePickerButton, FileRow, filePathInFolder };
