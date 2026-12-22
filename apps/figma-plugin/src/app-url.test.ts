import { describe, expect, it } from "vite-plus/test";

import manifest from "../manifest.json";
import {
  PRODUCTION_HYPERLOCALISE_APP_URL,
  hyperlocaliseApiUrlForMode,
  hyperlocaliseAppUrlForMode,
} from "../vite/app-url";

describe("hyperlocaliseAppUrlForMode", () => {
  it("embeds the hosted app in production builds", () => {
    expect(hyperlocaliseAppUrlForMode("production")).toBe(PRODUCTION_HYPERLOCALISE_APP_URL);
  });

  it("uses localhost for development and tests", () => {
    expect(hyperlocaliseAppUrlForMode("development")).toBe("http://localhost:3000");
    expect(hyperlocaliseAppUrlForMode("test")).toBe("http://localhost:3000");
  });
});

describe("hyperlocaliseApiUrlForMode", () => {
  it("embeds the hosted API in production builds, on a domain the manifest allows", () => {
    expect(hyperlocaliseApiUrlForMode("production")).toBe("https://api.hyperlocalise.com");
    expect(manifest.networkAccess.allowedDomains).toContain("https://*.hyperlocalise.com");
  });

  it("uses local go-svc for development and tests, which the manifest allows", () => {
    expect(hyperlocaliseApiUrlForMode("development")).toBe("http://localhost:8080");
    expect(manifest.networkAccess.devAllowedDomains).toContain(
      hyperlocaliseApiUrlForMode("development"),
    );
  });
});
