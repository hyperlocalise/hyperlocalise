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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";

import type { FilesListPlace } from "@/packages/files/browsing-files/files-list-mark";

/** The move that is on its way, so that one it cuts short does not clean up after it. */
let latestMove: ViewTransition | null = null;

/** A list that is not there after this long does not travel. The new page still shows at once. */
const LONGEST_WAIT_MS = 400;

function untilListIsIn(place: FilesListPlace) {
  const isThere = () => document.querySelector(`[data-files-list="${place}"]`) !== null;
  return new Promise<void>((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      observer.disconnect();
      // One more turn, for the rows and panels that take their size from what was just drawn.
      window.setTimeout(resolve, 0);
    };
    const observer = new MutationObserver(() => {
      if (isThere()) finish();
    });
    const timer = window.setTimeout(finish, LONGEST_WAIT_MS);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ["data-files-list"],
    });
  });
}

/**
 * Moves between a project's Files page and the content editor, with the list of files on its way from
 * one to the other. The panels of the editor draw themselves in several passes, so a `ViewTransition`
 * of React, which looks at the first one, finds no list there. This waits for it.
 *
 * What the keyboard starts shows at once, and so does the browser's own Back button.
 */
export function moveWithFilesList(to: FilesListPlace, navigate: () => void) {
  if (
    typeof document.startViewTransition !== "function" ||
    document.documentElement.dataset.inputModality === "keyboard" ||
    document.querySelector("[data-files-list]") === null
  ) {
    navigate();
    return;
  }
  const root = document.documentElement;
  root.dataset.filesListMoves = "";
  const transition = document.startViewTransition(async () => {
    const arrived = untilListIsIn(to);
    navigate();
    await arrived;
  });
  latestMove = transition;
  // Another move can cut this one short. The page is right either way.
  transition.ready.catch(() => {});
  const cleanUp = () => {
    if (latestMove === transition) delete root.dataset.filesListMoves;
  };
  transition.finished.then(cleanUp, cleanUp);
}

/** A link from the editor to the Files page. */
export function FilesPageLink({
  href,
  ...props
}: Omit<ComponentProps<typeof OrgNavLink>, "href" | "onNavigate"> & { href: string }) {
  const router = useRouter();
  return (
    <OrgNavLink
      {...props}
      href={href}
      onNavigate={(event) => {
        event.preventDefault();
        moveWithFilesList("page", () => router.push(href));
      }}
    />
  );
}
