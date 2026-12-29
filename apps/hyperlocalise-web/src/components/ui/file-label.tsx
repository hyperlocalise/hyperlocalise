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

import { cn } from "@/lib/primitives/cn";

import { FileKindIcon, type FileKindIconProps } from "./file-kind-icon";
import { cutFileName, shortFolderPath, splitFilePath } from "./file-path";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

export type FileLabelProps = FileKindIconProps & {
  /** Makes the name a link: `<Link href="…" />`. */
  render?: React.ReactElement<React.ComponentProps<"a">>;
  /** The link covers the whole item of a `List` with `itemHover`, so a click anywhere opens the file. */
  linkFillsItem?: boolean;
  /** Shown instead of the folder, such as a size. */
  detail?: React.ReactNode;
  /** More about the file, below its name and folder. */
  children?: React.ReactNode;
};

/**
 * One file: the tile of its kind, its name, and its folder below. A name that doesn't fit is cut in
 * the middle. Pointing at it shows the whole path. For a file that people just chose, use `FileRow`.
 */
export function FileLabel({
  path,
  format,
  size = "medium",
  render,
  linkFillsItem = false,
  detail,
  children,
}: FileLabelProps) {
  const { folders, name } = splitFilePath(path);
  const [start, end] = cutFileName(name);
  const secondLine = detail ?? shortFolderPath(folders);
  const isPathWhole = folders.length <= 2 && detail === undefined;
  const nameParts = (
    <>
      <span className="truncate whitespace-pre">{start}</span>
      {end ? <span className="shrink-0 whitespace-pre">{end}</span> : null}
    </>
  );
  // Where not even the end of the name fits, it stops at the edge of its column.
  const nameClassName = "flex min-w-0 overflow-hidden";

  return (
    <span data-slot="file-label" className="flex min-w-0 flex-1 items-start gap-2 text-sm">
      <span className="flex h-5 shrink-0 items-center">
        <FileKindIcon path={path} format={format} size={size} />
      </span>
      <span className="grid min-w-0 flex-1 grid-cols-1">
        <Tooltip whenTruncated={isPathWhole}>
          <TooltipTrigger
            // Read left to right in every language, or the two parts would trade places.
            render={
              <span
                dir="ltr"
                className={cn(
                  "max-w-full justify-self-start font-medium text-foreground",
                  render ? "flex min-w-0" : nameClassName,
                )}
              />
            }
          >
            {render
              ? React.cloneElement(render, {
                  // The two parts would be read as two words.
                  "aria-label": name,
                  className: cn(
                    nameClassName,
                    linkFillsItem
                      ? "outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                      : "underline-offset-4 hover:underline",
                  ),
                  children: nameParts,
                })
              : nameParts}
          </TooltipTrigger>
          <TooltipContent>{path}</TooltipContent>
        </Tooltip>
        {secondLine ? (
          <span className="truncate text-xs text-muted-foreground">{secondLine}</span>
        ) : null}
        {children}
      </span>
    </span>
  );
}
