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
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { FileProgress } from "@/components/ui/file-progress";
import {
  FollowedUploadsStore,
  type FollowedFile,
  type FollowedUpload,
  type FollowedUploadInfo,
} from "@/packages/files/following-uploads/followed-uploads-store";
import { UploadsSign } from "@/packages/files/following-uploads/uploads-sign";

import { OrgNavLink } from "../org-nav-link";

const FollowedUploadsContext = createContext<FollowedUploadsStore | null>(null);

/** Keeps uploads for the header while people go from page to page. */
export function FollowedUploadsProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new FollowedUploadsStore());
  return (
    <FollowedUploadsContext.Provider value={store}>{children}</FollowedUploadsContext.Provider>
  );
}

/** Tells the header what happens to one upload. */
export type UploadFollower = {
  update: (key: string, progress: FileProgress, problem?: string | null) => void;
  end: () => void;
};

/**
 * For a page whose uploads go on after it is left. Start one for each upload and tell it what
 * happens to every file. The header shows it from when this page is gone.
 */
export function useFollowUpload() {
  const store = useContext(FollowedUploadsContext);
  const started = useRef(new Set<FollowedUpload>());
  useEffect(() => {
    const own = started.current;
    const setAway = (isAway: boolean) => {
      for (const upload of own) store?.setAway(upload, isAway);
    };
    setAway(false);
    return () => setAway(true);
  }, [store]);

  return useCallback(
    (
      info: FollowedUploadInfo,
      files: readonly Pick<FollowedFile, "key" | "name" | "size">[],
    ): UploadFollower => {
      if (!store) return { update: () => {}, end: () => {} };
      const upload = store.start(info, files);
      started.current.add(upload);
      return {
        update: (key, progress, problem) => upload.update(key, progress, problem),
        end: () => {
          store.end(upload);
          started.current.delete(upload);
        },
      };
    },
    [store],
  );
}

/** The uploads in the app's header. */
export function AppUploadsSign() {
  const store = useContext(FollowedUploadsContext);
  return store ? (
    <UploadsSign store={store} renderLink={(href) => <OrgNavLink href={href} />} />
  ) : null;
}
