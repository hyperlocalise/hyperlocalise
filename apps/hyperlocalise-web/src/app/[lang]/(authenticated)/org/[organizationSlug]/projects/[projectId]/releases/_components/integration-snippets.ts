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
import type { OtaIntegration } from "@/lib/ota/integration";
import { DEFAULT_OTA_PUBLIC_BASE_URL } from "@/lib/ota/default-base-url";

/**
 * Set to true once `@hyperlocalise/ota` is on npm and `npm install @hyperlocalise/ota` works.
 * Until then the JavaScript panel shows code that needs no package.
 */
export const OTA_SDK_PUBLISHED: boolean = false;

export const OTA_SDK_INSTALL = "npm install @hyperlocalise/ota";

/**
 * Set to true once `hyperlocalise/hyperlocalise-ota-ios` is public and has a version tag.
 * Until then iOS distributions show only the code that needs no package.
 */
export const OTA_IOS_SDK_PUBLISHED: boolean = false;

export const OTA_IOS_SDK_PACKAGE = "https://github.com/hyperlocalise/hyperlocalise-ota-ios";

/** Set to true once `com.hyperlocalise:ota-android` is on Maven Central. */
export const OTA_ANDROID_SDK_PUBLISHED: boolean = false;

export const OTA_ANDROID_SDK_DEPENDENCY = 'implementation("com.hyperlocalise:ota-android:0.1.0")';

const OFREP_EVALUATE_URL = `${new URL(DEFAULT_OTA_PUBLIC_BASE_URL).origin}/ofrep/v1/evaluate/flags`;

export type Snippet = { fileName: string; code: string };

/** An ECMAScript identifier for a locale's import: `fr-FR` is `frFR`. */
function importName(locale: string) {
  const name = locale.replaceAll(/[^a-zA-Z0-9]/g, "");
  return /^[a-zA-Z]/.test(name) ? name : `locale${name}`;
}

function distributionUrl({ baseUrl, publicHash }: OtaIntegration) {
  return `${baseUrl}/${publicHash}`;
}

/** The first file of a locale as an app requests it, or null when the release has none. */
function firstFileUrl(integration: OtaIntegration, locale: string): string | null {
  const file = integration.locales.find((item) => item.locale === locale)?.files[0];
  return file ? encodedUrl(`${file.url}?t=${integration.timestamp}`) : null;
}

/** A file name can hold a space or a quote, which would end the string in a command or in code. */
function encodedUrl(url: string) {
  return new URL(url).href.replaceAll("'", "%27");
}

export function sdkSnippet(integration: OtaIntegration, locale: string): Snippet {
  const { baseUrl, publicHash, format } = integration;
  const isJson = format === "json";
  const name = importName(locale);
  const quoted = JSON.stringify(locale);
  return {
    fileName: "ota.ts",
    code: [
      'import { createOtaClient } from "@hyperlocalise/ota";',
      ...(isJson ? [`import ${name} from "./locales/${locale}.json";`] : []),
      "",
      "export const ota = createOtaClient({",
      `  hash: ${JSON.stringify(publicHash)},`,
      ...(baseUrl === DEFAULT_OTA_PUBLIC_BASE_URL
        ? []
        : [`  baseUrl: ${JSON.stringify(baseUrl)},`]),
      ...(isJson ? [`  fallbackMessages: { ${quoted}: ${name} },`] : []),
      "});",
      "",
      isJson
        ? `export const messages = await ota.getMessages(${quoted});`
        : `export const files = await ota.getContent(${quoted});`,
      "ota.startPolling();",
    ].join("\n"),
  };
}

export function iosSdkSnippet({ baseUrl, publicHash }: OtaIntegration): Snippet {
  const hash = JSON.stringify(publicHash);
  const options =
    baseUrl === DEFAULT_OTA_PUBLIC_BASE_URL
      ? `hash: ${hash}`
      : `\n    hash: ${hash},\n    baseURL: URL(string: ${JSON.stringify(baseUrl)})`;
  return {
    fileName: "App.swift",
    code: `import HyperlocaliseOTA

// First thing at launch
Hyperlocalise.start(OTAConfiguration(${options}))

// NSLocalizedString and storyboards need no change. In SwiftUI:
Text("your.key", bundle: Hyperlocalise.bundle)`,
  };
}

export function androidSdkSnippet({ baseUrl, publicHash }: OtaIntegration): Snippet {
  const hash = JSON.stringify(publicHash);
  const options =
    baseUrl === DEFAULT_OTA_PUBLIC_BASE_URL
      ? `hash = ${hash}`
      : `hash = ${hash}, baseUrl = ${JSON.stringify(baseUrl)}`;
  return {
    fileName: "App.kt",
    code: `import com.hyperlocalise.ota.Hyperlocalise
import com.hyperlocalise.ota.OtaConfig

class App : Application() {
    // Add this function to every activity too.
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(Hyperlocalise.wrap(base))
    }

    override fun onCreate() {
        super.onCreate()
        Hyperlocalise.init(this, OtaConfig(${options}))
    }
}`,
  };
}

/** The SDK asks Hyperlab for the visitor's version, and this distribution is the default one. */
export function experimentSnippet(
  { baseUrl, publicHash, format }: OtaIntegration,
  locale: string,
  sdk: "javascript" | "ios" | "android",
): Snippet {
  const hash = JSON.stringify(publicHash);
  const isHosted = baseUrl === DEFAULT_OTA_PUBLIC_BASE_URL;
  if (sdk === "ios") {
    return {
      fileName: "App.swift",
      code: [
        "Hyperlocalise.start(",
        "    OTAConfiguration(",
        `        hash: ${hash},`,
        ...(isHosted ? [] : [`        baseURL: URL(string: ${JSON.stringify(baseUrl)}),`]),
        "        experiment: OTAExperimentConfiguration(",
        '            apiKey: "hlk_...",',
        '            flagKey: "your-flag-key",',
        '            targetingKey: "visitor-123")))',
      ].join("\n"),
    };
  }
  if (sdk === "android") {
    return {
      fileName: "App.kt",
      code: [
        "Hyperlocalise.init(",
        "    this,",
        "    OtaConfig(",
        `        hash = ${hash},`,
        ...(isHosted ? [] : [`        baseUrl = ${JSON.stringify(baseUrl)},`]),
        "        experiment = OtaExperimentConfig(",
        '            apiKey = "hlk_...",',
        '            flagKey = "your-flag-key",',
        '            targetingKey = "visitor-123",',
        "        ),",
        "    ),",
        ")",
      ].join("\n"),
    };
  }
  return {
    fileName: "ota.ts",
    code: [
      "const ota = createOtaClient({",
      `  hash: ${hash},`,
      ...(isHosted ? [] : [`  baseUrl: ${JSON.stringify(baseUrl)},`]),
      "  experiment: {",
      '    apiKey: "hlk_...",',
      '    flagKey: "your-flag-key",',
      '    targetingKey: "visitor-123",',
      "  },",
      "});",
      "",
      format === "json"
        ? `const messages = await ota.getMessages(${JSON.stringify(locale)});`
        : `const files = await ota.getContent(${JSON.stringify(locale)});`,
    ].join("\n"),
  };
}

/** The same work as the SDK's first load, with `fetch` only. */
export function fetchSnippet(integration: OtaIntegration): Snippet {
  const isJson = integration.format === "json";
  return {
    fileName: "ota.ts",
    code: `const OTA_URL = ${JSON.stringify(distributionUrl(integration))};

/** ${isJson ? "One locale's messages" : "One locale's files"}, or null to use the strings bundled in your app. */
export async function loadOta(locale: string): Promise<${isJson ? "Record<string, string>" : "string[]"} | null> {
  try {
    const manifestResponse = await fetch(\`\${OTA_URL}/manifest.json\`);
    if (!manifestResponse.ok) return null;
    const manifest = await manifestResponse.json();
    if (!manifest.languages.includes(locale)) return null;

    const files = await Promise.all(
      manifest.content[locale].map(async (path: string) => {
        const response = await fetch(\`\${OTA_URL}\${path}?t=\${manifest.timestamp}\`);
        if (!response.ok) throw new Error(\`\${path}: \${response.status}\`);
        return response.${isJson ? "json" : "text"}();
      }),
    );
    return ${isJson ? "Object.assign({}, ...files)" : "files"};
  } catch {
    return null;
  }
}`,
  };
}

/** Shell commands that read the manifest, then one file of `locale`. */
export function curlSnippet(integration: OtaIntegration, locale: string): Snippet {
  const file = firstFileUrl(integration, locale);
  return {
    fileName: "curl",
    code: [
      `curl --fail '${encodedUrl(integration.manifestUrl)}'`,
      ...(file ? [`curl --fail '${file}'`] : []),
    ].join("\n"),
  };
}

const KOTLIN_PARSER = String.raw`import java.net.URL
import javax.xml.parsers.DocumentBuilderFactory

/** Reads the strings of one file. Call it off the main thread. */
fun loadOtaStrings(url: String): Map<String, String> =
    URL(url).openStream().use { stream ->
        val document = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(stream)
        val nodes = document.getElementsByTagName("string")
        (0 until nodes.length).associate { index ->
            val node = nodes.item(index)
            node.attributes.getNamedItem("name").nodeValue to unescape(node.textContent)
        }
    }

/** Android resources write an apostrophe as \' and a line break as \n. */
private fun unescape(text: String): String =
    Regex("""\\(?:u([0-9a-fA-F]{4})|(.))""").replace(text) { match ->
        val (code, char) = match.destructured
        when {
            code.isNotEmpty() -> code.toInt(16).toChar().toString()
            char == "n" -> "\n"
            char == "t" -> "\t"
            else -> char
        }
    }`;

const SWIFT_PARSER = `import Foundation

/// Reads the strings of one file.
func loadOtaStrings(from url: URL) async throws -> [String: String] {
    let (data, response) = try await URLSession.shared.data(from: url)
    guard (response as? HTTPURLResponse)?.statusCode == 200 else {
        throw URLError(.badServerResponse)
    }
    if data.isEmpty { return [:] }
    let strings = try PropertyListSerialization.propertyList(from: data, format: nil)
    return strings as? [String: String] ?? [:]
}`;

/** How an app of the distribution's format reads one of its files. */
export function formatSnippet(integration: OtaIntegration, locale: string): Snippet {
  const url = JSON.stringify(
    firstFileUrl(integration, locale) ?? encodedUrl(integration.manifestUrl),
  );
  switch (integration.format) {
    case "android-xml":
      return {
        fileName: "OtaStrings.kt",
        code: `${KOTLIN_PARSER}\n\nval strings = loadOtaStrings(${url})`,
      };
    case "ios-strings":
      return {
        fileName: "OtaStrings.swift",
        code: `${SWIFT_PARSER}\n\nlet strings = try await loadOtaStrings(from: URL(string: ${url})!)`,
      };
    default:
      return fetchSnippet(integration);
  }
}

export function hyperlabRequestSnippet(): Snippet {
  return {
    fileName: "curl",
    code: [
      `curl -X POST ${OFREP_EVALUATE_URL}/your-flag-key \\`,
      '  -H "X-API-Key: $HYPERLAB_KEY" \\',
      '  -H "Content-Type: application/json" \\',
      `  -d '{"context": {"targetingKey": "visitor-123"}}'`,
    ].join("\n"),
  };
}

/** What a variant that serves this distribution adds to the answer. */
export function hyperlabResponseSnippet(integration: OtaIntegration, branch: string): Snippet {
  const { publicHash, format, hosted, baseUrl } = integration;
  return {
    fileName: "JSON",
    code: JSON.stringify(
      {
        key: "your-flag-key",
        value: true,
        reason: "SPLIT",
        variant: "your-variant",
        metadata: {
          ota: { hash: publicHash, branch, format, ...(hosted ? {} : { baseUrl }) },
        },
      },
      null,
      2,
    ),
  };
}
