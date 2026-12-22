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
/**
 * How one call site charges for its work:
 * - `off`: the old way only. The default.
 * - `shadow`: records usage, and still charges the old way.
 * - `live`: records usage, and no longer charges the old way.
 */
const METER_MODES = ["off", "shadow", "live"] as const;

export type MeterMode = (typeof METER_MODES)[number];

function isMeterMode(value: string): value is MeterMode {
  return (METER_MODES as readonly string[]).includes(value);
}

/**
 * Reads `USAGE_METER_MODES`, for example `web-chat=shadow,translation-job=live`. go-svc reads the
 * same setting. Throws on a value it does not understand, because a guess could charge twice or not
 * at all.
 */
export function parseMeterModes(value: string): ReadonlyMap<string, MeterMode> {
  const modes = new Map<string, MeterMode>();
  for (const entry of value.split(",").map((part) => part.trim())) {
    if (!entry) continue;
    const separator = entry.indexOf("=");
    const callSite = entry.slice(0, Math.max(separator, 0)).trim();
    const mode = entry.slice(separator + 1).trim();
    if (!callSite || !isMeterMode(mode)) {
      throw new Error(`USAGE_METER_MODES: "${entry}" must be call-site=off, shadow or live`);
    }
    if (modes.has(callSite)) throw new Error(`USAGE_METER_MODES: "${callSite}" is set twice`);
    modes.set(callSite, mode);
  }
  return modes;
}

/** What a call site has to do in its mode. A call site that is not listed is `off`. */
export function meterPlan(modes: ReadonlyMap<string, MeterMode>, callSite: string) {
  const mode = modes.get(callSite) ?? "off";
  return { records: mode !== "off", chargesOldWay: mode !== "live" };
}
