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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { isErr } from "@/lib/primitives/result/results";

import {
  assertResolvablePublicHttpUrl,
  createPublicHttpFetch,
  MAX_PUBLIC_HTTP_RESPONSE_BYTES,
  readBoundedResponseBody,
  readResponseBodyPrefix,
  withPublicHttpFetch,
} from "./public-http-fetch";

const dnsMock = vi.hoisted(() => ({
  lookup: vi.fn(),
}));

const undiciMock = vi.hoisted(() => ({
  fetch: vi.fn(),
  close: vi.fn(),
  destroy: vi.fn(),
  agents: [] as Array<{ connect?: { lookup?: Function } }>,
}));

vi.mock("node:dns/promises", () => ({
  lookup: dnsMock.lookup,
}));

vi.mock("undici", () => ({
  Agent: vi.fn(function Agent(options: { connect?: { lookup?: Function } }) {
    undiciMock.agents.push(options);
    return { close: undiciMock.close, destroy: undiciMock.destroy };
  }),
  fetch: undiciMock.fetch,
}));

describe("public-http-fetch", () => {
  beforeEach(() => {
    dnsMock.lookup.mockReset();
    undiciMock.fetch.mockReset();
    undiciMock.close.mockReset();
    undiciMock.agents.length = 0;
  });

  it("rejects hostnames that resolve to restricted addresses before fetching", async () => {
    dnsMock.lookup.mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);

    const result = await assertResolvablePublicHttpUrl("https://rebind.example.com/internal");
    expect(result).toEqual({
      ok: false,
      error: { code: "host_resolves_to_restricted_address" },
    });

    await expect(
      withPublicHttpFetch("https://rebind.example.com/internal", undefined, async () => "ok"),
    ).rejects.toThrow("URL host resolves to a private or restricted address.");
    expect(undiciMock.fetch).not.toHaveBeenCalled();
  });

  it("rejects redirect: follow so callers cannot bypass DNS pinning via IP-literal Location", async () => {
    dnsMock.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);

    await expect(
      withPublicHttpFetch(
        "https://api.example.com/docs",
        { method: "GET", redirect: "follow" },
        async () => "ok",
      ),
    ).rejects.toThrow(/redirect: "follow"/);
    expect(undiciMock.fetch).not.toHaveBeenCalled();
  });

  it("pins the vetted address into the connect lookup while keeping the hostname URL", async () => {
    dnsMock.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    undiciMock.fetch.mockResolvedValue(new Response("ok", { status: 200 }));

    const response = await withPublicHttpFetch(
      "https://api.example.com/docs",
      { method: "GET" },
      async (res) => res,
    );

    expect(response.status).toBe(200);
    expect(undiciMock.fetch).toHaveBeenCalledWith(
      "https://api.example.com/docs",
      expect.objectContaining({
        method: "GET",
        redirect: "error",
        dispatcher: expect.anything(),
      }),
    );

    const lookup = undiciMock.agents[0]?.connect?.lookup;
    expect(lookup).toEqual(expect.any(Function));
    const pinned = await new Promise<{ address: string; family: number }>((resolve, reject) => {
      lookup?.("api.example.com", {}, (error: Error | null, address: string, family: number) => {
        if (error) {
          reject(error);
          return;
        }
        resolve({ address, family });
      });
    });
    expect(pinned).toEqual({ address: "93.184.216.34", family: 4 });

    const pinnedAll = await new Promise<Array<{ address: string; family: number }>>(
      (resolve, reject) => {
        lookup?.(
          "api.example.com",
          { all: true },
          (error: Error | null, addresses: Array<{ address: string; family: number }> | string) => {
            if (error) {
              reject(error);
              return;
            }
            if (typeof addresses === "string") {
              reject(new Error("expected address list for options.all"));
              return;
            }
            resolve(addresses);
          },
        );
      },
    );
    expect(pinnedAll).toEqual([{ address: "93.184.216.34", family: 4 }]);
    expect(undiciMock.close).toHaveBeenCalled();
  });

  it("allows literal public IPs without DNS lookup", async () => {
    const result = await assertResolvablePublicHttpUrl("https://93.184.216.34/docs");
    expect(isErr(result)).toBe(false);
    expect(dnsMock.lookup).not.toHaveBeenCalled();
  });

  it("stops reading once the byte cap is exceeded", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_PUBLIC_HTTP_RESPONSE_BYTES));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });

    await expect(readBoundedResponseBody(new Response(stream))).rejects.toThrow(
      `exceeds ${MAX_PUBLIC_HTTP_RESPONSE_BYTES} byte limit`,
    );
  });

  it("returns a truncated prefix when the body is over the byte cap", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.enqueue(new Uint8Array([4, 5, 6]));
        controller.close();
      },
    });

    const result = await readResponseBodyPrefix(new Response(stream), 4);

    expect(result.truncated).toBe(true);
    expect([...result.body]).toEqual([1, 2, 3, 4]);
  });

  it("returns the whole body when it fits the byte cap exactly", async () => {
    const result = await readResponseBodyPrefix(new Response(new Uint8Array([1, 2, 3, 4])), 4);

    expect(result.truncated).toBe(false);
    expect([...result.body]).toEqual([1, 2, 3, 4]);
  });

  it("keeps a client that makes its own requests on public addresses, without redirects", async () => {
    undiciMock.fetch.mockResolvedValue(new Response("ok"));
    const client = createPublicHttpFetch();

    await expect(client.fetch("http://169.254.169.254/mcp")).rejects.toThrow();
    expect(undiciMock.fetch).not.toHaveBeenCalled();

    await client.fetch("https://mcp.example.com", { method: "POST", redirect: "follow" });
    expect(undiciMock.fetch).toHaveBeenCalledWith(
      "https://mcp.example.com",
      expect.objectContaining({ method: "POST", redirect: "error" }),
    );

    // The socket itself refuses a public name that leads to a private address.
    dnsMock.lookup.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
    const error = await new Promise((resolve) =>
      undiciMock.agents[0]!.connect!.lookup!("rebind.example.com", {}, resolve),
    );
    expect(error).toMatchObject({ code: "EHOSTUNREACH" });

    await client.close();
    expect(undiciMock.destroy).toHaveBeenCalledOnce();
  });
});
