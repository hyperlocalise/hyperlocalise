const LOCAL_PUBLIC_API_URL = "http://localhost:8081";
const PRODUCTION_PUBLIC_API_URL = "https://public-api.hyperlocalise.com";

/** Baked into the build. A development build talks to a public-api on this computer. */
export function publicApiUrlForMode(mode: string): string {
  return mode === "production" ? PRODUCTION_PUBLIC_API_URL : LOCAL_PUBLIC_API_URL;
}
