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
import { useEffect, useRef, useState } from "react";
import { expect, waitFor, within } from "storybook/test";

/** An email in an iframe, so that the app's own CSS can't restyle it. */
export function EmailStory({ html }: { html: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(600);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const resize = () => setHeight((iframe.contentDocument?.body?.scrollHeight ?? 576) + 24);
    iframe.addEventListener("load", resize);
    resize();
    return () => iframe.removeEventListener("load", resize);
  }, [html]);

  return (
    <iframe
      ref={iframeRef}
      title="Email preview"
      srcDoc={html}
      style={{ display: "block", width: "100%", height, border: 0 }}
    />
  );
}

export async function emailCanvas(canvasElement: HTMLElement) {
  const iframe = canvasElement.querySelector("iframe")!;
  await waitFor(async () =>
    expect(iframe.contentDocument?.body?.innerHTML.length ?? 0).toBeGreaterThan(0),
  );
  return within(iframe.contentDocument!.body);
}
