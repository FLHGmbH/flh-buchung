import { AREAS, CATALOG, type Area, type Tpl } from "./catalog";
import type { Bootstrap, SetupInfo, setupApi } from "./api";
import { extrasFor, greetName, hoursFrom, planCross, planStaff, splitNames, staffColor, suggest } from "./setupFlow";

export type Ask =
  | { kind: "choice"; options: { label: string; value: string }[] }
  | { kind: "multi"; options: { label: string; value: string }[]; min?: number; custom?: string }
  | { kind: "text"; placeholder: string; prefill?: (c: Ctx) => string; required?: boolean }
  | { kind: "card"; card: CardId };
export type CardId = "contact" | "hours" | "privacyPreview" | "names" | "staffHours" | "services" | "prices" | "who" | "logo" | "color" | "summary" | "existingTeam" | "existingServices" | "cross" | "photo";
export type Ctx = {
  info: SetupInfo;
  boot: Bootstrap;
  answers: Record<string, unknown>;
  app: ReturnType<typeof setupApi>["app"];
  reload: () => Promise<Bootstrap>;
  finish: () => Promise<{ loginUrl: string; bookUrl: string }>;
};
export type Node = {
  id: string;
  chapter: 1 | 2 | 3 | 4 | 5;
  say: (c: Ctx) => string[];
  ask?: Ask;
  skip?: (c: Ctx) => boolean;
  save?: (c: Ctx, value: unknown) => Promise<void>;
  next: (c: Ctx, value: unknown) => string;
  echo?: (value: unknown, c: Ctx) => string;
  ends?: boolean;
};

export const START = "tone";
/** Antworten, die man einzeln ändern kann, ohne dass sich der Ablauf danach ändert: Die Frage kommt unten noch einmal, danach geht es dort weiter, wo man war.
 *  Alle anderen (Du/Sie, Team, Bereiche, Leistungen …) sind Weichen: Dort wird ab der Antwort neu gefragt. */
export const EDIT_IN_PLACE = new Set(["contact", "hours", "days", "same", "times", "mail", "mailText", "notify", "privacy", "privacyText", "shifts", "staffHours", "prices", "whoMap", "cross", "logo", "color"]);
export const CHAPTER_START: Record<1 | 2 | 3 | 4, string> = { 1: "hello", 2: "who", 3: "areas", 4: "look" };
export const CHAPTER_NODES: Record<1 | 2 | 3 | 4, string[]> = {
  1: ["contact", "hours", "mail", "notify", "privacy"],
  2: ["who", "solo", "names", "shifts"],
  3: ["areas", "picks", "prices", "whoDoes", "cross"],
  4: ["logo", "color"],
};
const NAME: Record<number, string> = { 1: "Salon", 2: "Team", 3: "Leistungen", 4: "Design", 5: "Abschluss" };
export function chapterName(n: number) {
  return NAME[n] ?? "Einrichtung";
}
export const DAYS = [
  { v: 1, short: "Mo", long: "Montag" },
  { v: 2, short: "Di", long: "Dienstag" },
  { v: 3, short: "Mi", long: "Mittwoch" },
  { v: 4, short: "Do", long: "Donnerstag" },
  { v: 5, short: "Fr", long: "Freitag" },
  { v: 6, short: "Sa", long: "Samstag" },
  { v: 7, short: "So", long: "Sonntag" },
];

type Hours = { weekday: number; startHm: string; endHm: string };
type Person = { id: string; name: string };
type Pick = Tpl & { area: Area };

function go(id: string): Node["next"] {
  return (c) => (typeof c.answers._back === "string" ? String(c.answers._back) : id);
}
function foreignStaff(c: Ctx) {
  const made = new Set(c.info.created.staff);
  return c.boot.staff.filter((s) => !made.has(s.id));
}
function realServices(c: Ctx) {
  return c.boot.services.filter((s) => !(s.name === "Termin" && !s.categoryId && s.durationMin === 45 && s.priceCents == null));
}
function formal(c: Ctx) {
  return c.answers.tone === "sie";
}
function ownerName(c: Ctx) {
  const raw = greetName(c.info.adminName, c.info.tenant.name);
  const parts = raw.split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]! : first;
  if (!raw) return "";
  if (!formal(c)) return first;
  return `${c.answers.anrede === "frau" ? "Frau" : "Herr"} ${last}`;
}
function people(c: Ctx): Person[] {
  return (c.answers.people as Person[] | undefined) ?? [];
}
function photoPerson(c: Ctx) {
  const queue = (c.answers._photoQ as string[] | undefined) ?? [];
  return people(c).find((p) => p.id === queue[0]) ?? people(c).at(-1) ?? null;
}
export function photoNames(answers: Record<string, unknown>) {
  const list = (answers.people as Person[] | undefined) ?? [];
  const queue = (answers._photoQ as string[] | undefined) ?? [];
  const person = list.find((p) => p.id === queue[0]) ?? list.at(-1);
  const names = splitNames(person?.name ?? "");
  return names.length ? names : ["diese Person"];
}
async function expandPerson(c: Ctx, person: Person) {
  const names = splitNames(person.name);
  if (names.length <= 1) return [person];
  await c.app("PATCH", `/staff/${person.id}`, { name: names[0] });
  const first = { id: person.id, name: names[0]! };
  c.answers.people = people(c).map((p) => (p.id === person.id ? first : p));
  const out = [first];
  for (const name of names.slice(1)) {
    const created = await addPerson(c, name);
    if (created) out.push(created);
  }
  return out;
}
export function hoursLabel(hours: Hours[]) {
  const by = new Map<string, number[]>();
  for (const h of hours) {
    const key = `${h.startHm.slice(0, 5)}–${h.endHm.slice(0, 5)}`;
    by.set(key, [...(by.get(key) ?? []), h.weekday]);
  }
  return [...by.entries()].map(([time, days]) => `${days.map((d) => DAYS.find((x) => x.v === d)?.short).join(", ")} ${time}`).join(" · ") || "noch keine Zeiten";
}
function euros(raw: string) {
  const n = Number(String(raw).trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}
async function categoryId(c: Ctx, name: string) {
  const boot = c.boot;
  const hit = boot.categories.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (hit) return hit.id;
  try {
    const row = await c.app<{ category: { id: string } }>("POST", "/categories", { name });
    return row.category.id;
  } catch {
    const fresh = await c.reload();
    return fresh.categories.find((x) => x.name.toLowerCase() === name.toLowerCase())?.id ?? "";
  }
}
async function putContact(c: Ctx, v: { address: string; phone: string; email: string; website: string }) {
  await c.app("PUT", "/contact", v);
}
async function putHours(c: Ctx, hours: Hours[]) {
  await c.app("PUT", "/hours", { hours });
}
async function addPerson(c: Ctx, name: string) {
  const boot = await c.reload();
  const next = planStaff([name], [...boot.staff, ...people(c)]);
  if (!next.length) return people(c).find((p) => p.name.toLowerCase() === name.toLowerCase()) ?? null;
  const row = await c.app<{ staff: { id: string } }>("POST", "/staff", { name: next[0], color: staffColor(boot.staff.length) });
  const person = { id: row.staff.id, name: next[0]! };
  c.answers.people = [...people(c), person];
  await c.reload();
  return person;
}

// Kurzes Danke nach der Auswahl einer Kategorie, vor der nächsten Frage.
function thanksFor(c: Ctx) {
  const areas = (c.answers.areas as string[] | undefined) ?? [];
  const i = (c.answers._ai as number | undefined) ?? 0;
  const area = i > 0 ? areas[i - 1] : "";
  if (!area) return [];
  const n = picksOf(c).filter((p) => p.area === area).length;
  if (!n) return [];
  return [`Danke, ${n} ${n === 1 ? "Leistung" : "Leistungen"} für „${area}“ ${n === 1 ? "ist" : "sind"} notiert.`];
}

function picksOf(c: Ctx) {
  return (c.answers.picks as Pick[] | undefined) ?? [];
}

export const NODES: Record<string, Node> = {
  tone: {
    id: "tone",
    chapter: 1,
    say: (c) => [
      `Hallo! Ich bin Kalli und richte den Online-Kalender für ${c.info.tenant.name} ein. Das dauert nicht lange, alles wird sofort gespeichert. Pause geht jederzeit.`,
      "Wir gehen einmal durch. Eine Antwort kann jederzeit angeklickt und geändert werden.",
      "Soll ich Du oder Sie sagen?",
    ],
    ask: { kind: "choice", options: [{ label: "Du", value: "du" }, { label: "Sie", value: "sie" }] },
    echo: (v) => (v === "sie" ? "Sie" : "Du"),
    next: (c, v) => (v === "sie" && greetName(c.info.adminName, c.info.tenant.name) ? "anrede" : "hello"),
  },
  anrede: {
    id: "anrede",
    chapter: 1,
    say: () => ["Wie darf ich Sie ansprechen?"],
    ask: { kind: "choice", options: [] },
    echo: (v, c) => {
      const raw = greetName(c.info.adminName, c.info.tenant.name);
      const parts = raw.split(/\s+/).filter(Boolean);
      const last = parts.length > 1 ? parts[parts.length - 1] : parts[0] ?? "";
      return `${v === "frau" ? "Frau" : "Herr"} ${last}`;
    },
    next: () => "hello",
  },
  hello: {
    id: "hello",
    chapter: 1,
    say: (c) => {
      const name = ownerName(c);
      if (formal(c)) return [`Guten Tag${name ? `, ${name}` : ""}!`];
      return [`Hallo${name ? ` ${name}` : ""}!`];
    },
    ask: { kind: "choice", options: [{ label: "Los geht's", value: "go" }] },
    echo: () => "Los geht's",
    next: () => "contact",
  },
  contact: {
    id: "contact",
    chapter: 1,
    say: (c) => {
      const t = c.info.tenant;
      const known = [t.address, t.phone, t.contactEmail, t.website].map((x) => (x ?? "").trim()).filter(Boolean);
      const ask = formal(c) ? "Stimmen Ihre Kontaktdaten? Die sehen Ihre Kunden beim Buchen." : "Stimmen deine Kontaktdaten? Die sehen deine Kunden beim Buchen.";
      if (!known.length) return [ask];
      return [`${formal(c) ? "Das habe ich bisher von Ihnen" : "Das habe ich bisher von dir"}:\n${known.join("\n")}`, ask];
    },
    ask: { kind: "card", card: "contact" },
    echo: (v) => {
      const x = v as { address: string; email: string };
      return `${x.address} · ${x.email}`;
    },
    save: async (c, v) => putContact(c, v as { address: string; phone: string; email: string; website: string }),
    next: go("hours"),
  },
  hours: {
    id: "hours",
    chapter: 1,
    say: (c) => [formal(c) ? "Wann haben Sie geöffnet?" : "Wann hast du geöffnet?"],
    ask: { kind: "choice", options: [] },
    echo: (v, c) => (v === "keep" ? hoursLabel(c.boot.hours) : "Anders"),
    next: (c, v) => (v === "keep" ? (typeof c.answers._back === "string" ? String(c.answers._back) : "mail") : "days"),
  },
  days: {
    id: "days",
    chapter: 1,
    say: () => ["An welchen Tagen?"],
    ask: { kind: "multi", min: 1, options: DAYS.map((d) => ({ label: d.short, value: String(d.v) })) },
    echo: (v) => (v as string[]).map(Number).sort((a, b) => a - b).map((d) => DAYS.find((x) => x.v === d)?.short).join(", "),
    next: () => "same",
  },
  same: {
    id: "same",
    chapter: 1,
    say: () => ["Überall die gleiche Zeit?"],
    ask: { kind: "choice", options: [{ label: "Ja", value: "ja" }, { label: "Nein", value: "nein" }] },
    echo: (v) => (v === "ja" ? "Ja" : "Nein"),
    next: () => "times",
  },
  times: {
    id: "times",
    chapter: 1,
    say: () => ["Welche Uhrzeit?"],
    ask: { kind: "card", card: "hours" },
    echo: (v) => hoursLabel(v as Hours[]),
    save: async (c, v) => putHours(c, v as Hours[]),
    next: go("mail"),
  },
  mail: {
    id: "mail",
    chapter: 1,
    say: (c) => {
      const sign = `Viele Grüße, ${formal(c) ? "Ihr" : "dein"} Team von ${c.info.tenant.name}`;
      const lead = formal(c)
        ? "Unter jeder Terminbestätigung an Ihre Kunden steht dieser Gruß. Möchten Sie ihn so übernehmen?"
        : "Unter jeder Terminbestätigung an deine Kunden steht dieser Gruß. Soll ich ihn so übernehmen?";
      return [`${lead}\n${sign}`];
    },
    ask: { kind: "choice", options: [{ label: "So übernehmen", value: "ok" }, { label: "Selbst schreiben", value: "own" }] },
    echo: (v, c) => (v === "ok" ? `Viele Grüße, ${formal(c) ? "Ihr" : "dein"} Team von ${c.info.tenant.name}` : "Selbst schreiben"),
    save: async (c, v) => { if (v === "ok") await c.app("PUT", "/mail-sign", { sign: `Viele Grüße, ${formal(c) ? "Ihr" : "dein"} Team von ${c.info.tenant.name}` }); },
    next: (c, v) => (v === "own" ? "mailText" : typeof c.answers._back === "string" ? String(c.answers._back) : "notify"),
  },
  mailText: {
    id: "mailText",
    chapter: 1,
    say: () => ["Welchen Gruß soll ich setzen?"],
    ask: { kind: "text", placeholder: "Viele Grüße …", required: true },
    echo: (v) => String(v),
    save: async (c, v) => { await c.app("PUT", "/mail-sign", { sign: String(v) }); },
    next: go("notify"),
  },
  notify: {
    id: "notify",
    chapter: 1,
    say: (c) => {
      const to = (c.boot.tenant.contactEmail || c.info.tenant.contactEmail || "").trim();
      const where = to ? ` an ${to}` : "";
      return [formal(c)
        ? `Möchten Sie selbst eine E-Mail${where} bekommen, wenn ein Gast online bucht, storniert oder verschiebt?`
        : `Möchtest du selbst eine E-Mail${where} bekommen, wenn ein Gast online bucht, storniert oder verschiebt?`,
        "Das lässt sich jederzeit unter Unternehmen › E-Mail ändern."];
    },
    ask: { kind: "choice", options: [{ label: "Ja, bitte", value: "ja" }, { label: "Nein, danke", value: "nein" }] },
    echo: (v) => (v === "ja" ? "Ja, bitte" : "Nein, danke"),
    save: async (c, v) => { await c.app("PUT", "/notify", { on: v === "ja" }); },
    next: (c) => (typeof c.answers._back === "string" ? String(c.answers._back) : "privacy"),
  },
  privacy: {
    id: "privacy",
    chapter: 1,
    say: (c) => {
      const sie = formal(c);
      if (!c.boot.tenant.privacyMode) {
        return [sie
          ? "Für Ihr Buchungsfenster brauchen Sie eine Datenschutzerklärung. Wir haben eine fertige Vorlage, die zu diesem Tool passt."
          : "Für dein Buchungsfenster brauchst du eine Datenschutzerklärung. Wir haben eine fertige Vorlage, die zu diesem Tool passt."];
      }
      if (c.boot.tenant.privacyMode === "custom") {
        return [sie
          ? "Im Buchungsfenster steht Ihr eigener Datenschutztext. Sie können ihn ändern oder unsere Vorlage übernehmen."
          : "Im Buchungsfenster steht dein eigener Datenschutztext. Du kannst ihn ändern oder unsere Vorlage übernehmen."];
      }
      return [sie
        ? "Im Buchungsfenster steht die Datenschutzerklärung aus unserer Vorlage. Sehen Sie sie an, übernehmen Sie sie oder schreiben Sie einen eigenen Text."
        : "Im Buchungsfenster steht die Datenschutzerklärung aus unserer Vorlage. Schau sie dir an, übernimm sie oder schreib einen eigenen Text."];
    },
    ask: { kind: "card", card: "privacyPreview" },
    echo: (v) => (v === "template" ? "Vorlage übernehmen" : "Eigenen Text"),
    save: async (c, v) => { if (v === "template") await c.app("PUT", "/privacy", { mode: "template" }); },
    next: (c, v) => (v === "template" ? (typeof c.answers._back === "string" ? String(c.answers._back) : "sum1") : "privacyText"),
  },
  privacyText: {
    id: "privacyText",
    chapter: 1,
    say: (c) => [formal(c) ? "Schreiben Sie Ihren Text." : "Schreib deinen Text."],
    ask: { kind: "text", placeholder: "Deine Datenschutzerklärung", required: true },
    echo: () => "Eigenen Text gespeichert",
    save: async (c, v) => { await c.app("PUT", "/privacy", { mode: "custom", text: String(v) }); },
    next: go("sum1"),
  },
  sum1: {
    id: "sum1",
    chapter: 1,
    say: () => ["Kapitel Salon ist gespeichert."],
    ask: { kind: "card", card: "summary" },
    echo: (v) => (v === "edit" ? "Etwas ändern" : "Weiter"),
    next: (_c, v) => (v === "edit" ? "sum1" : "existingTeam"),
  },
  who: {
    id: "who",
    chapter: 2,
    say: () => ["Für welche Mitarbeitenden können die Kunden Termine buchen?"],
    ask: { kind: "choice", options: [{ label: "Nur ich", value: "solo" }, { label: "Wir sind mehrere im Team", value: "many" }] },
    echo: (v) => (v === "solo" ? "Nur ich" : "Wir sind mehrere im Team"),
    next: (_c, v) => (v === "solo" ? "solo" : "names"),
  },
  existingTeam: {
    id: "existingTeam",
    chapter: 2,
    skip: (c) => foreignStaff(c).length === 0,
    say: (c) => [`${formal(c) ? "Ihr" : "Dein"} Team: ${foreignStaff(c).map((s) => s.name).join(", ")}.`],
    ask: { kind: "card", card: "existingTeam" },
    echo: (v) => (v === "add" ? "Jemand kommt dazu" : "Passt"),
    next: (_c, v) => (v === "add" ? "names" : v == null ? "who" : "sum2"),
  },
  solo: {
    id: "solo",
    chapter: 2,
    say: (c) => [formal(c) ? "Unter welchem Namen sollen Kunden Sie im Buchungsfenster sehen?" : "Unter welchem Namen sollen Kunden dich im Buchungsfenster sehen?"],
    ask: { kind: "text", placeholder: "Name für Kunden", required: true, prefill: (c) => greetName(c.info.adminName, c.info.tenant.name) },
    echo: (v) => String(v),
    save: async (c, v) => {
      const person = await addPerson(c, String(v));
      c.answers._photoQ = person ? [person.id] : [];
    },
    next: () => "photo",
  },
  names: {
    id: "names",
    chapter: 2,
    say: (c) => [Number(c.answers._named ?? 0) > 0 ? "Wie heißt die nächste Person?" : "Wie heißt die erste Person?"],
    ask: { kind: "text", placeholder: "Name", required: true },
    echo: (v) => String(v),
    save: async (c, v) => {
      const queued: string[] = [];
      for (const name of splitNames(String(v))) {
        const person = await addPerson(c, name);
        if (person && !queued.includes(person.id)) queued.push(person.id);
      }
      c.answers._photoQ = queued;
      c.answers._named = (Number(c.answers._named) || 0) + 1;
    },
    next: (c) => ((c.answers._photoQ as string[] | undefined)?.length ? "photo" : "more"),
  },
  photo: {
    id: "photo",
    chapter: 2,
    say: (c) => {
      const names = photoNames(c.answers);
      const see = formal(c) ? "Ihre Kunden sehen es bei der Auswahl. Das geht auch später." : "Deine Kunden sehen es bei der Auswahl. Das geht auch später.";
      if (names.length > 1) return [`Für jede Person ein eigenes Bild. ${see}`];
      return [`Soll ein Bild von ${names[0]} ins Buchungsfenster? ${see}`];
    },
    ask: { kind: "card", card: "photo" },
    echo: (v) => {
      if (v === "skip") return "Später";
      const n = ((v as { rows?: { file: unknown }[] }).rows ?? []).filter((r) => r.file instanceof File).length;
      return n > 1 ? "Bilder gespeichert" : "Bild gespeichert";
    },
    save: async (c, v) => {
      const person = photoPerson(c);
      if (!person) return;
      const list = await expandPerson(c, person);
      if (v === "skip" || !(v && typeof v === "object" && "rows" in v)) return;
      const rows = (v as { rows: { name: string; file: File | null }[] }).rows;
      for (const row of rows) {
        if (!(row.file instanceof File)) continue;
        const who = list.find((p) => p.name === row.name);
        if (!who) continue;
        const body = new FormData();
        body.append("file", row.file);
        await c.app("POST", `/staff/${who.id}/photo`, body);
      }
    },
    next: (c) => {
      const q = ((c.answers._photoQ as string[]) ?? []).slice(1);
      c.answers._photoQ = q;
      if (q.length) return "photo";
      if (typeof c.answers._back === "string") return String(c.answers._back);
      return c.answers.who === "solo" ? "sum2" : "more";
    },
  },
  more: {
    id: "more",
    chapter: 2,
    say: () => ["Kommt noch jemand dazu?"],
    ask: { kind: "choice", options: [{ label: "Noch jemand", value: "more" }, { label: "Das war's", value: "done" }] },
    echo: (v) => (v === "more" ? "Noch jemand" : "Das war's"),
    next: (c, v) => (v === "more" ? "names" : people(c).length < 2 && typeof c.answers._back === "string" ? String(c.answers._back) : "shifts"),
  },
  shifts: {
    id: "shifts",
    chapter: 2,
    skip: (c) => people(c).length < 2,
    say: () => ["Arbeiten alle zu den Öffnungszeiten?"],
    ask: { kind: "choice", options: [{ label: "Ja, alle", value: "all" }, { label: "Nein", value: "no" }] },
    echo: (v) => (v === "all" ? "Ja, alle" : "Nein"),
    next: (c, v) => (v === "no" ? "staffHours" : typeof c.answers._back === "string" ? String(c.answers._back) : "sum2"),
  },
  staffHours: {
    id: "staffHours",
    chapter: 2,
    say: () => ["An welchen Tagen arbeitet jede Person?"],
    ask: { kind: "card", card: "staffHours" },
    echo: () => "Eigene Zeiten gespeichert",
    save: async (c, v) => {
      const rows = v as { id: string; days: number[]; start: string; end: string; custom: boolean }[];
      for (const row of rows) {
        if (!row.custom) continue;
        const hours = row.days.map((weekday) => ({ weekday, startHm: row.start, endHm: row.end }));
        await c.app("PUT", `/staff/${row.id}/hours`, { hours });
      }
    },
    next: go("sum2"),
  },
  sum2: {
    id: "sum2",
    chapter: 2,
    say: (c) => [`Team: ${(people(c).length ? people(c) : c.boot.staff).map((p) => p.name).join(", ") || "übernommen"}.`],
    ask: { kind: "card", card: "summary" },
    echo: (v) => (v === "edit" ? "Etwas ändern" : "Weiter"),
    next: (_c, v) => (v === "edit" ? "sum2" : "existingServices"),
  },
  areas: {
    id: "areas",
    chapter: 3,
    say: (c) => formal(c)
      ? [
          "Jetzt geht es um Ihre Leistungen. Zuerst die Kategorien: Das sind die Überschriften, unter denen Ihre Kunden beim Buchen die Leistungen finden, zum Beispiel „Damen“ oder „Herren“.",
          "Tippen Sie alle Kategorien an, die Sie anbieten. Fehlt eine, fügen Sie sie unten selbst hinzu. Die einzelnen Leistungen wählen Sie danach.",
        ]
      : [
          "Jetzt geht es um deine Leistungen. Zuerst die Kategorien: Das sind die Überschriften, unter denen deine Kunden beim Buchen die Leistungen finden, zum Beispiel „Damen“ oder „Herren“.",
          "Tipp alle Kategorien an, die du anbietest. Fehlt eine, füg sie unten selbst hinzu. Die einzelnen Leistungen wählst du danach.",
        ],
    ask: { kind: "multi", min: 1, options: AREAS.map((a) => ({ label: a, value: a })), custom: "Eigene Kategorie, z. B. Extensions" },
    echo: (v) => (v as string[]).join(", "),
    next: (c) => {
      c.answers._ai = 0;
      return "picks";
    },
  },
  existingServices: {
    id: "existingServices",
    chapter: 3,
    skip: (c) => realServices(c).length === 0,
    say: (c) => {
      const rows = realServices(c);
      const cats = new Set(rows.map((s) => s.categoryId).filter(Boolean));
      return [`Du hast schon ${rows.length} Leistungen in ${cats.size} Kategorien.`];
    },
    ask: { kind: "card", card: "existingServices" },
    echo: (v) => (v === "add" ? "Weitere hinzufügen" : "Passt"),
    next: (_c, v) => (v === "add" || v == null ? "areas" : "sum3"),
  },
  picks: {
    id: "picks",
    chapter: 3,
    say: (c) => [...thanksFor(c), `Welche Leistungen ${formal(c) ? "bieten Sie" : "bietest du"} in der Kategorie „${((c.answers.areas as string[]) ?? [])[(c.answers._ai as number) ?? 0] ?? ""}“ an?`],
    ask: { kind: "card", card: "services" },
    echo: (v) => {
      const list = v as Pick[];
      return `${list.length} ausgewählt:\n${list.map((p) => `• ${p.name}`).join("\n")}`;
    },
    save: async (c, v) => {
      const area = ((c.answers.areas as Area[]) ?? [])[(c.answers._ai as number) ?? 0];
      const chosen = (v as Pick[]).map((p) => ({ ...p, area }));
      c.answers.picks = [...picksOf(c).filter((p) => p.area !== area), ...chosen];
    },
    next: (c) => {
      const areas = (c.answers.areas as string[]) ?? [];
      const i = ((c.answers._ai as number) ?? 0) + 1;
      c.answers._ai = i;
      return i < areas.length ? "picks" : "prices";
    },
  },
  prices: {
    id: "prices",
    chapter: 3,
    say: (c) => [...thanksFor(c), formal(c) ? "Jetzt noch die Preise. Sie können sie auch später eintragen." : "Jetzt noch die Preise. Du kannst sie auch später eintragen."],
    ask: { kind: "card", card: "prices" },
    echo: () => "Preise gespeichert",
    save: async (c, v) => {
      const priced = v as { name: string; min: number; kind: string; cents: number | null; max: number | null; apply?: number; process?: number }[];
      c.answers.priced = priced;
      const boot = c.boot = await c.reload();
      const have = new Set(boot.services.map((s) => s.name.toLowerCase()));
      const staffIds = boot.staff.map((s) => s.id);
      let first = true;
      for (const area of (c.answers.areas as Area[]) ?? []) {
        const id = await categoryId(c, area);
        const rows = picksOf({ ...c, boot }).filter((p) => p.area === area);
        for (const pick of rows) {
          if (have.has(pick.name.toLowerCase())) continue;
          if (picksOf(c).some((p) => p.name.toLowerCase() === pick.name.toLowerCase() && p.area !== area && (c.answers.areas as string[]).indexOf(p.area) < (c.answers.areas as string[]).indexOf(area))) continue;
          const price = priced.find((p) => p.name === pick.name);
          const made = await c.app<{ service: { id: string } }>("POST", "/services", {
            name: pick.name,
            durationMin: price?.min ?? pick.min,
            bufferMin: pick.buffer,
            applyMin: price?.apply ?? pick.apply,
            processMin: price?.process ?? pick.process,
            staffIds,
            categoryId: id,
            priceCents: price?.kind === "ohne" ? null : price?.cents ?? null,
            priceMaxCents: null,
            priceFrom: false,
          });
          have.add(pick.name.toLowerCase());
          if (first) {
            first = false;
            for (const old of boot.services) {
              if (old.name === "Termin" && !old.categoryId && old.durationMin === 45 && old.priceCents == null) {
                await c.app("DELETE", `/services/${old.id}`).catch(() => undefined);
              }
            }
          }
          void made;
        }
      }
      await c.reload();
    },
    next: (c) => (typeof c.answers._back === "string" ? String(c.answers._back) : c.boot.staff.length > 1 ? "whoDoes" : "cross"),
  },
  whoDoes: {
    id: "whoDoes",
    chapter: 3,
    skip: (c) => c.boot.staff.length < 2,
    say: (c) => [formal(c) ? "Machen alle Mitarbeitenden die gleichen Leistungen, oder macht jede Person etwas anderes?" : "Machen alle im Team die gleichen Leistungen, oder macht jede Person etwas anderes?"],
    ask: { kind: "choice", options: [{ label: "Alle machen alles", value: "all" }, { label: "Jede Person anders", value: "diff" }] },
    echo: (v) => (v === "all" ? "Alle machen alles" : "Jede Person anders"),
    next: (c, v) => (v === "diff" ? "whoMap" : typeof c.answers._back === "string" ? String(c.answers._back) : "cross"),
  },
  whoMap: {
    id: "whoMap",
    chapter: 3,
    say: (c) => [formal(c) ? "Wählen Sie für jede Person aus, welche Leistungen sie macht." : "Wähle für jede Person aus, welche Leistungen sie macht."],
    ask: { kind: "card", card: "who" },
    echo: () => "Zuordnung gespeichert",
    save: async (c, v) => {
      const byStaff = v as Record<string, string[]>;
      const boot = await c.reload();
      for (const svc of boot.services) {
        const ids = boot.staff.filter((m) => (byStaff[m.id] ?? []).includes(svc.id)).map((m) => m.id);
        if (ids.length) await c.app("PATCH", `/services/${svc.id}`, { staffIds: ids });
      }
    },
    next: go("cross"),
  },
  cross: {
    id: "cross",
    chapter: 3,
    skip: (c) => {
      const names = picksOf(c).map((p) => p.name);
      const extra = extrasFor((c.answers.areas as Area[]) ?? [], []).filter((t) => names.includes(t.name));
      const mains = picksOf(c).filter((p) => !p.extra);
      return extra.length === 0 || mains.length === 0;
    },
    say: (c) => {
      const sample = picksOf(c).find((p) => p.extra)?.name ?? "eine Pflege";
      const main = picksOf(c).find((p) => !p.extra)?.name ?? "eine Leistung";
      return [
        `Zusatz-Angebot: Wählt ein Gast zum Beispiel „${main}“, bietet das Buchungsfenster danach noch einen Zusatz an, etwa „${sample}“.`,
        formal(c)
          ? "Der Gast kann den Zusatz mit einem Tipp dazunehmen oder überspringen. Soll ich das für Sie einrichten?"
          : "Der Gast kann den Zusatz mit einem Tipp dazunehmen oder überspringen. Soll ich das für dich einrichten?",
      ];
    },
    ask: { kind: "card", card: "cross" },
    echo: (v) => (v === "no" ? "Nein, danke" : `Zusätze werden angeboten: ${((v as { extras?: string[] }).extras ?? []).join(", ")}`),
    save: async (c, v) => {
      if (v === "no") return;
      const choice = v as { extras: string[]; mains: string[] };
      const boot = await c.reload();
      const byName = new Map(boot.services.map((s) => [s.name, s]));
      const cross: Record<string, string[]> = {};
      for (const s of boot.services) cross[s.id] = s.crossIds ?? [];
      const extraIds = choice.extras.map((n) => byName.get(n)?.id).filter((id): id is string => !!id);
      const mainIds = choice.mains.map((n) => byName.get(n)?.id).filter((id): id is string => !!id);
      const plan = planCross(extraIds, mainIds, cross);
      for (const [main, added] of Object.entries(plan)) {
        await c.app("PATCH", `/services/${main}`, { crossIds: [...(cross[main] ?? []), ...added].slice(0, 3) });
      }
    },
    next: go("sum3"),
  },
  sum3: {
    id: "sum3",
    chapter: 3,
    say: (c) => {
      const n = picksOf(c).length || realServices(c).length;
      const k = new Set(picksOf(c).map((p) => p.area)).size || new Set(realServices(c).map((s) => s.categoryId)).size;
      return [`${n} Leistungen in ${k} Kategorien.`];
    },
    ask: { kind: "card", card: "summary" },
    echo: (v) => (v === "edit" ? "Etwas ändern" : "Weiter"),
    next: (_c, v) => (v === "edit" ? "sum3" : "look"),
  },
  look: {
    id: "look",
    chapter: 4,
    say: (c) => [formal(c) ? "Fast fertig! Möchten Sie Ihr Buchungsfenster noch an Ihren Salon anpassen? (Logos, Farben und mehr)" : "Fast fertig! Magst du dein Buchungsfenster noch an deinen Salon anpassen? (Logos, Farben und mehr)"],
    ask: { kind: "choice", options: [{ label: "Ja", value: "ja" }, { label: "Später", value: "later" }] },
    echo: (v) => (v === "ja" ? "Ja" : "Später"),
    next: (_c, v) => (v === "ja" ? "logo" : "fertig"),
  },
  logo: {
    id: "logo",
    chapter: 4,
    say: (c) => [formal(c) ? "Haben Sie ein Logo?" : "Hast du ein Logo?"],
    ask: { kind: "card", card: "logo" },
    echo: (v) => (v === "skip" ? "Habe keins" : "Logo gespeichert"),
    save: async (c, v) => {
      if (v === "skip" || !(v instanceof File)) return;
      const body = new FormData();
      body.append("file", v);
      await c.app("POST", "/logo", body);
    },
    next: go("color"),
  },
  color: {
    id: "color",
    chapter: 4,
    say: (c) => [formal(c) ? "Welche Farbe passt zu Ihnen? Sie sehen vorher, wie sie bei Ihren Kunden wirkt." : "Welche Farbe passt zu dir? Du siehst vorher, wie sie bei deinen Kunden wirkt."],
    ask: { kind: "card", card: "color" },
    echo: (v) => (v === "keep" ? "So lassen" : String(v)),
    save: async (c, v) => { if (typeof v === "string" && v.startsWith("#")) await c.app("PUT", "/brand", { brand: v }); },
    next: go("fertig"),
  },
  fertig: {
    id: "fertig",
    chapter: 5,
    say: (c) => [formal(c) ? `Wenn Sie mögen, schließe ich die Einrichtung für ${c.info.tenant.name} ab.` : `Wenn du magst, schließe ich die Einrichtung für ${c.info.tenant.name} ab.`],
    ask: { kind: "choice", options: [{ label: "Fertig", value: "ok" }] },
    echo: () => "Fertig",
    ends: true,
    next: () => "fertig",
  },
};

export function choiceOptions(node: Node, c: Ctx) {
  if (node.id === "hours") {
    return [{ label: hoursLabel(c.boot.hours), value: "keep" }, { label: "Anders", value: "custom" }];
  }
  if (node.id === "anrede") {
    const raw = greetName(c.info.adminName, c.info.tenant.name);
    const parts = raw.split(/\s+/).filter(Boolean);
    const last = parts.length > 1 ? parts[parts.length - 1] : parts[0] ?? "";
    return [{ label: `Herr ${last}`, value: "herr" }, { label: `Frau ${last}`, value: "frau" }];
  }
  if (node.ask?.kind === "choice") return node.ask.options;
  return [];
}
export function suggestFor(c: Ctx, area: Area) {
  const names = [...c.boot.services.map((s) => s.name), ...picksOf(c).map((p) => p.name)];
  return suggest([area], names);
}
export function catalogPick(name: string) {
  return CATALOG.find((t) => t.name === name);
}
