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
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

function hrefWith(param: string, id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(param, id);
  else url.searchParams.delete(param);
  return `${url.pathname}${url.search}`;
}

/**
 * The row whose side panel is open, kept in the address, so that its link opens it again. The
 * browser's Back closes the panel: opening it adds one step to the history, and going on to the
 * next row adds none.
 */
export function useOpenRowInAddress(param: string) {
  const idInAddress = useSearchParams()?.get(param) ?? null;
  const [openId, setOpenId] = useState(idInAddress);
  const hasStepRef = useRef(false);

  useEffect(() => {
    // An older address that the router is still catching up with: a later row is open already.
    if (idInAddress !== new URLSearchParams(window.location.search).get(param)) return;
    if (!idInAddress) hasStepRef.current = false;
    setOpenId(idInAddress);
  }, [idInAddress, param]);

  function openRow(id: string | null) {
    const inAddress = new URLSearchParams(window.location.search).get(param);
    setOpenId(id);
    if (id === inAddress) return;
    if (id && !inAddress) {
      hasStepRef.current = true;
      window.history.pushState(null, "", hrefWith(param, id));
    } else if (!id && hasStepRef.current) {
      hasStepRef.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", hrefWith(param, id));
    }
  }

  return [openId, openRow] as const;
}
