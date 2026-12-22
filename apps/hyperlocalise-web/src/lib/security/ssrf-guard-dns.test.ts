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

import { publicHostLookup, resolveResolvablePublicHost } from "./ssrf-guard-dns";

const dnsMock = vi.hoisted(() => ({
  lookup: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  lookup: dnsMock.lookup,
}));

describe("ssrf-guard-dns", () => {
  beforeEach(() => {
    dnsMock.lookup.mockReset();
  });

  it("allows hostnames that resolve only to public addresses", async () => {
    dnsMock.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);

    await expect(resolveResolvablePublicHost("api.example.test")).resolves.toEqual({
      ok: true,
      value: undefined,
    });
  });

  it("rejects hostnames when any DNS answer is restricted", async () => {
    dnsMock.lookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "169.254.169.254", family: 4 },
    ]);

    await expect(resolveResolvablePublicHost("api.example.test")).resolves.toEqual({
      ok: false,
      error: { code: "host_resolves_to_restricted_address" },
    });
  });

  it("rejects blocked literal hosts without DNS lookup", async () => {
    await expect(resolveResolvablePublicHost("127.0.0.1")).resolves.toEqual({
      ok: false,
      error: { code: "host_not_allowed" },
    });
    expect(dnsMock.lookup).not.toHaveBeenCalled();
  });

  it("returns the preferred public address for connect pinning", async () => {
    dnsMock.lookup.mockResolvedValue([
      { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
      { address: "93.184.216.34", family: 4 },
    ]);

    const { resolvePublicHostAddress } = await import("./ssrf-guard-dns");
    await expect(resolvePublicHostAddress("api.example.test")).resolves.toEqual({
      ok: true,
      value: { address: "93.184.216.34", family: 4 },
    });
  });
});

describe("publicHostLookup", () => {
  const lookup = (hostname: string, options: { all?: boolean } = {}) =>
    new Promise((resolve, reject) => {
      publicHostLookup(hostname, options, (error, address, family) =>
        error ? reject(error) : resolve(options.all ? address : { address, family }),
      );
    });

  beforeEach(() => {
    dnsMock.lookup.mockReset();
  });

  it("answers in the shape the caller asks for", async () => {
    dnsMock.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);

    await expect(lookup("storage.example.test")).resolves.toEqual({
      address: "93.184.216.34",
      family: 4,
    });
    await expect(lookup("storage.example.test", { all: true })).resolves.toEqual([
      { address: "93.184.216.34", family: 4 },
    ]);
  });

  it("fails for a name that leads to a private address, or nowhere", async () => {
    dnsMock.lookup.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
    await expect(lookup("storage.example.test")).rejects.toMatchObject({ code: "EHOSTUNREACH" });

    dnsMock.lookup.mockRejectedValue(new Error("getaddrinfo ENOTFOUND"));
    await expect(lookup("storage.example.test")).rejects.toMatchObject({ code: "ENOTFOUND" });
  });
});
