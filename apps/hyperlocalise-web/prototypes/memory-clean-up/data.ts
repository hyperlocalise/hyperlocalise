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
import type { Writer } from "@/components/ui/written-by";

/** One translation of a source text, with what people need to tell it from the others. */
export type Candidate = {
  id: string;
  text: string;
  status: "approved" | "pending";
  writer: Writer;
  /** The string it came from. Two strings can need two translations. */
  stringKey: string;
  used: number;
  updatedAt: string;
};
export type Group = { id: string; source: string; locale: string; candidates: Candidate[] };

const NOW = Date.now();
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

type Row = [string, Candidate["status"], Writer, string, number, number];
const group = (id: string, locale: string, source: string, rows: Row[]): Group => ({
  id,
  locale,
  source,
  candidates: rows.map(([text, status, writer, stringKey, used, days], index) => ({
    id: `${id}-${index}`,
    text,
    status,
    writer,
    stringKey,
    used,
    updatedAt: daysAgo(days),
  })),
});

export const GROUPS: Group[] = [
  group("save", "de-DE", "Save changes", [
    ["Änderungen speichern", "approved", "person", "settings.save", 41, 6],
    ["Speichern der Änderungen", "pending", "ai", "profile.form.save", 2, 94],
  ]),
  group("open", "de-DE", "Open", [
    ["Öffnen", "approved", "person", "files.menu.open", 28, 31],
    ["Offen", "approved", "person", "tasks.status.open", 19, 12],
  ]),
  group("invite", "fr-FR", "Invite your team", [
    ["Invitez votre équipe", "approved", "person", "onboarding.invite.title", 12, 9],
    ["Inviter votre équipe", "pending", "ai", "members.invite.button", 5, 40],
    ["Invite ton équipe", "pending", "import", "legacy.invite", 0, 410],
  ]),
  group("trial", "fr-FR", "Your free trial ends in {days} days. Add a payment method to keep your projects.", [
    [
      "Votre essai gratuit se termine dans {days} jours. Ajoutez un moyen de paiement pour conserver vos projets.",
      "approved",
      "person",
      "billing.trial.ending",
      8,
      3,
    ],
    [
      "Votre période d’essai gratuite se termine dans {days} jours. Ajoutez un mode de paiement pour conserver vos projets.",
      "approved",
      "ai",
      "emails.trial.body",
      6,
      57,
    ],
  ]),
  group("delete", "ja-JP", "Delete file", [
    ["ファイルを削除", "approved", "person", "files.menu.delete", 33, 15],
    ["ファイルを削除する", "pending", "ai", "files.dialog.confirm", 4, 71],
  ]),
  group("signin", "ja-JP", "Sign in", [
    ["ログイン", "approved", "person", "auth.sign_in", 52, 22],
    ["サインイン", "approved", "import", "legacy.auth.login", 3, 390],
  ]),
  group("results", "de-DE", "No results for “{query}”", [
    ["Keine Ergebnisse für „{query}“", "approved", "person", "search.empty", 17, 18],
    ["Keine Treffer für „{query}“", "pending", "ai", "files.search.empty", 1, 63],
  ]),
  group("export", "es-ES", "Export as CSV", [
    ["Exportar como CSV", "approved", "person", "reports.export.csv", 14, 27],
    ["Exportar en CSV", "pending", "memory", "tables.export.csv", 2, 120],
  ]),
  group("changes", "es-ES", "You have unsaved changes", [
    ["Tienes cambios sin guardar", "approved", "person", "editor.leave.title", 21, 5],
    ["Hay cambios sin guardar", "approved", "person", "settings.leave.title", 11, 44],
    ["Usted tiene cambios no guardados", "pending", "import", "legacy.unsaved", 0, 402],
  ]),
  group("members", "fr-FR", "{count} members", [
    ["{count} membres", "approved", "person", "team.count", 25, 33],
    ["{count} utilisateurs", "pending", "ai", "billing.seats.count", 1, 88],
  ]),
  group("welcome", "ja-JP", "Welcome back, {name}", [
    ["おかえりなさい、{name}さん", "approved", "person", "home.greeting", 18, 8],
    ["{name}さん、お帰りなさい", "pending", "ai", "emails.greeting", 2, 52],
  ]),
  group("copy", "de-DE", "Copy link", [
    ["Link kopieren", "approved", "person", "share.copy", 37, 11],
    ["Verknüpfung kopieren", "pending", "import", "legacy.share.copy", 0, 415],
  ]),
];

/**
 * Which translation to keep before anyone chose: the only approved one. With two approved the
 * strings may really need both, so the person decides.
 */
export function suggestedKeep(item: Group): string | null {
  const approved = item.candidates.filter(({ status }) => status === "approved");
  return approved.length === 1 ? approved[0]!.id : null;
}
export const BOTH = "both";
export const LOCALES = [...new Set(GROUPS.map(({ locale }) => locale))];
export const archivedCount = (item: Group, keep: string | null | undefined) =>
  keep && keep !== BOTH ? item.candidates.length - 1 : 0;
export const keepAllLabel = (item: Group) =>
  item.candidates.length === 2 ? "Keep both" : `Keep all ${item.candidates.length}`;
