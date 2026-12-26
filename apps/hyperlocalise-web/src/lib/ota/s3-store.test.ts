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
import { createServer, type AddressInfo } from "node:net";

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const sendMock = vi.hoisted(() => vi.fn());
const envOverrides = vi.hoisted(() => ({ OTA_CLOUDFRONT_DISTRIBUTION_ID: "E2EXAMPLE" as string }));

vi.mock("@aws-sdk/client-cloudfront", () => ({
  CloudFrontClient: class {
    send = sendMock;
  },
  CreateInvalidationCommand: class {
    constructor(readonly input: unknown) {}
  },
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: new Proxy(actual.env, {
      get: (target, property) =>
        property in envOverrides
          ? envOverrides[property as keyof typeof envOverrides]
          : Reflect.get(target, property),
    }),
  };
});

const dnsMock = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: dnsMock.lookup }));

import { classifyS3ProbeError, invalidateOtaCloudFront, probeS3Location } from "./s3-store";

afterEach(() => {
  sendMock.mockReset();
  envOverrides.OTA_CLOUDFRONT_DISTRIBUTION_ID = "E2EXAMPLE";
});

describe("invalidateOtaCloudFront", () => {
  it("reports a purge that went through", async () => {
    sendMock.mockResolvedValue({});
    expect(await invalidateOtaCloudFront(["abc"])).toBe("purged");
    expect(sendMock).toHaveBeenCalledTimes(1);
    const command = sendMock.mock.calls[0]?.[0] as {
      input: { InvalidationBatch: { Paths: { Items: string[] } } };
    };
    expect(command.input.InvalidationBatch.Paths.Items).toEqual(["/abc", "/abc/*"]);
  });

  it("reports a failed purge instead of only logging it", async () => {
    sendMock.mockRejectedValue(new Error("AccessDenied"));
    expect(await invalidateOtaCloudFront(["abc"])).toBe("failed");
  });

  it("reports when no CloudFront distribution is configured", async () => {
    envOverrides.OTA_CLOUDFRONT_DISTRIBUTION_ID = "";
    expect(await invalidateOtaCloudFront(["abc"])).toBe("not_configured");
    expect(sendMock).not.toHaveBeenCalled();
  });
});

describe("classifyS3ProbeError", () => {
  it.each([
    [{ name: "InvalidAccessKeyId" }, "invalid_credentials"],
    [{ name: "SignatureDoesNotMatch" }, "invalid_credentials"],
    [{ name: "AccessDenied" }, "access_denied"],
    [{ name: "NoSuchBucket" }, "bucket_not_found"],
    [{ name: "PermanentRedirect" }, "wrong_region"],
    [{ name: "Error", code: "ENOTFOUND" }, "unreachable"],
    [{ name: "UnknownError", $metadata: { httpStatusCode: 403 } }, "access_denied"],
    [{ name: "Error" }, "unknown"],
    [null, "unknown"],
  ])("reads %j as %s", (error, reason) => {
    expect(classifyS3ProbeError(error)).toBe(reason);
  });
});

describe("probeS3Location", () => {
  it("does not connect to a customer endpoint whose name leads to a private address", async () => {
    let connections = 0;
    const server = createServer((socket) => {
      connections += 1;
      socket.destroy();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    dnsMock.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);

    try {
      const error = await probeS3Location({
        bucket: "acme-ota-prod",
        region: "us-east-1",
        endpoint: `https://storage.example.test:${port}`,
        usePathStyle: true,
        credentials: { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "a".repeat(40) },
      }).catch((caught: unknown) => caught);

      expect(error).toMatchObject({ code: "EHOSTUNREACH" });
      expect(classifyS3ProbeError(error)).toBe("unreachable");
      expect(dnsMock.lookup).toHaveBeenCalledWith("storage.example.test", expect.anything());
      expect(connections).toBe(0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
