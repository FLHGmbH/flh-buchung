import { AREAS, CATALOG, type Area, type Tpl } from "./catalog";
import type { Bootstrap, SetupInfo, setupApi } from "./api";
import { extrasFor, greetName, hoursFrom, planCross, planStaff, staffColor, suggest } from "./setupFlow";

export type Ask =
  | { kind: "choice"; options: { label: string; value: string }[] }
  | { kind: "multi"; options: { label: string; value: string }[]; min?: number }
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

export const START = "hello";
export const CHAPTER_START: Record<1 | 2 | 3 | 4, string> = { 1: "hello", 2: "who", 3: "areas", 4: "look" };
export const CHAPTER_NODES: Record<1 | 2 | 3 | 4, string[]> = {
  1: ["contact", "hours", "mail", "privacy"],
  2: ["who", "solo", "names", "shifts"],
  3: ["areas", "picks", "prices", "whoDoes", "cross"],
  4: ["logo", "color"],
};
const NAME: Record<number, string> = { 1: "Salon", 2: "Team", 3: "Leistungen", 4: "Aussehen", 5: "Abschluss" };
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
function people(c: Ctx): Person[] {
  return (c.answers.people as Person[] | undefined) ?? [];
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

function picksOf(c: Ctx) {
  return (c.answers.picks as Pick[] | undefined) ?? [];
}

export const NODES: Record<string, Node> = {
  hello: {
    id: "hello",
    chapter: 1,
    say: (c) => {
      const name = greetName(c.info.adminName, c.info.tenant.name);
      return [`Hallo${name ? ` ${name}` : ""}! Ich bin Kalli und richte mit dir den Online-Kalender für ${c.info.tenant.name} ein. Dauert etwa 10 Minuten, alles wird sofort gespeichert. Du kannst jederzeit Pause machen.`];
    },
    ask: { kind: "choice", options: [{ label: "Los geht's", value: "go" }] },
    echo: () => "Los geht's",
    next: () => "contact",
  },
  contact: {
    id: "contact",
    chapter: 1,
    say: () => ["Stimmen deine Kontaktdaten? Die sehen deine Kunden beim Buchen."],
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
    say: () => ["Wann hast du geöffnet?"],
    ask: { kind: "choice", options: [] },
    echo: (v, c) => (v === "keep" ? hoursLabel(c.boot.hours) : "Anders"),
    next: (c, v) => (v === "keep" ? (typeof c.answers._back === "string" ? String(c.answers._back) : "mail") : "days"),
  },
  days: {
    id: "days",
    chapter: 1,
    say: () => ["An welchen Tagen?"],
    ask: { kind: "multi", min: 1, options: DAYS.map((d) => ({ label: d.short, value: String(d.v) })) },
    echo: (v) => (v as string[]).map((d) => DAYS.find((x) => String(x.v) === d)?.short).join(", "),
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
    say: (c) => [`Unter jede Bestätigung an deine Kunden setze ich einen Gruß. Passt der?\nViele Grüße, dein Team von ${c.info.tenant.name}`],
    ask: { kind: "choice", options: [{ label: "Passt", value: "ok" }, { label: "Selbst schreiben", value: "own" }] },
    echo: (v, c) => (v === "ok" ? `Viele Grüße, dein Team von ${c.info.tenant.name}` : "Selbst schreiben"),
    save: async (c, v) => { if (v === "ok") await c.app("PUT", "/mail-sign", { sign: `Viele Grüße, dein Team von ${c.info.tenant.name}` }); },
    next: (c, v) => (v === "own" ? "mailText" : typeof c.answers._back === "string" ? String(c.answers._back) : "privacy"),
  },
  mailText: {
    id: "mailText",
    chapter: 1,
    say: () => ["Welchen Gruß soll ich setzen?"],
    ask: { kind: "text", placeholder: "Viele Grüße …", required: true },
    echo: (v) => String(v),
    save: async (c, v) => { await c.app("PUT", "/mail-sign", { sign: String(v) }); },
    next: go("privacy"),
  },
  privacy: {
    id: "privacy",
    chapter: 1,
    say: (c) => [c.boot.tenant.privacyMode ? `Du nutzt: ${c.boot.tenant.privacyMode === "custom" ? "eigenen Text" : "Vorlage"}.` : "Für dein Buchungsfenster brauchst du eine Datenschutzerklärung. Wir haben eine fertige Vorlage, die zu diesem Tool passt."],
    ask: { kind: "card", card: "privacyPreview" },
    echo: (v) => (v === "template" ? "Vorlage übernehmen" : "Eigenen Text"),
    save: async (c, v) => { if (v === "template") await c.app("PUT", "/privacy", { mode: "template" }); },
    next: (c, v) => (v === "template" ? (typeof c.answers._back === "string" ? String(c.answers._back) : "sum1") : "privacyText"),
  },
  privacyText: {
    id: "privacyText",
    chapter: 1,
    say: () => ["Schreib deinen Text."],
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
    say: () => ["Wer kann bei dir gebucht werden? (Wie viele Mitarbeiter?)"],
    ask: { kind: "choice", options: [{ label: "Nur ich", value: "solo" }, { label: "Wir sind mehrere", value: "many" }] },
    echo: (v) => (v === "solo" ? "Nur ich" : "Wir sind mehrere"),
    next: (_c, v) => (v === "solo" ? "solo" : "names"),
  },
  existingTeam: {
    id: "existingTeam",
    chapter: 2,
    skip: (c) => foreignStaff(c).length === 0,
    say: (c) => [`Dein Team: ${foreignStaff(c).map((s) => s.name).join(", ")}.`],
    ask: { kind: "card", card: "existingTeam" },
    echo: (v) => (v === "add" ? "Jemand kommt dazu" : "Passt"),
    next: (_c, v) => (v === "add" ? "names" : v == null ? "who" : "sum2"),
  },
  solo: {
    id: "solo",
    chapter: 2,
    say: () => ["Wie sollen Kunden dich sehen?"],
    ask: { kind: "text", placeholder: "Dein Name", required: true, prefill: (c) => greetName(c.info.adminName, c.info.tenant.name) },
    echo: (v) => String(v),
    save: async (c, v) => { await addPerson(c, String(v)); },
    next: () => "photo",
  },
  names: {
    id: "names",
    chapter: 2,
    say: (c) => [people(c).length ? "Wie heißt die nächste Person?" : "Wie heißt die erste Person?"],
    ask: { kind: "text", placeholder: "Name", required: true },
    echo: (v) => String(v),
    save: async (c, v) => { await addPerson(c, String(v)); },
    next: () => "photo",
  },
  photo: {
    id: "photo",
    chapter: 2,
    say: (c) => {
      const name = people(c).at(-1)?.name ?? "diese Person";
      return [`Soll ein Bild von ${name} ins Buchungsfenster? Deine Kunden sehen es bei der Auswahl. Das geht auch später.`];
    },
    ask: { kind: "card", card: "photo" },
    echo: (v) => (v === "skip" ? "Später" : "Bild gespeichert"),
    save: async (c, v) => {
      if (v === "skip" || !(v instanceof File)) return;
      const person = people(c).at(-1);
      if (!person) return;
      const body = new FormData();
      body.append("file", v);
      await c.app("POST", `/staff/${person.id}/photo`, body);
    },
    next: (c) => (typeof c.answers._back === "string" ? String(c.answers._back) : c.answers.who === "solo" ? "sum2" : "more"),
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
    say: () => ["Was bietest du an? Tipp alles an, was passt."],
    ask: { kind: "multi", min: 1, options: AREAS.map((a) => ({ label: a, value: a })) },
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
      return [`Du hast schon ${rows.length} Leistungen in ${cats.size} Bereichen.`];
    },
    ask: { kind: "card", card: "existingServices" },
    echo: (v) => (v === "add" ? "Weitere hinzufügen" : "Passt"),
    next: (_c, v) => (v === "add" || v == null ? "areas" : "sum3"),
  },
  picks: {
    id: "picks",
    chapter: 3,
    say: (c) => [`Was davon machst du bei ${((c.answers.areas as string[]) ?? [])[(c.answers._ai as number) ?? 0] ?? ""}?`],
    ask: { kind: "card", card: "services" },
    echo: (v) => `${(v as Pick[]).length} ausgewählt`,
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
    say: () => ["Jetzt noch die Preise. Kannst du auch weglassen."],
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
            priceMaxCents: price?.kind === "span" ? price.max : null,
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
    say: () => ["Machen alle alles?"],
    ask: { kind: "card", card: "who" },
    echo: (v) => (v === "all" ? "Ja" : "Nach Bereich"),
    save: async (c, v) => {
      if (v === "all") return;
      const map = v as Record<string, string[]>;
      const boot = await c.reload();
      for (const svc of boot.services) {
        const areas = picksOf(c).filter((p) => p.name === svc.name).map((p) => p.area);
        if (!areas.length) continue;
        const ids = [...new Set(areas.flatMap((a) => map[a] ?? []))];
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
      return [
        `Beim Buchen schlagen wir ein Extra vor, zum Beispiel ${sample}.`,
        "Der Gast sieht das als Angebot und kann es dazunehmen. Soll das so sein?",
      ];
    },
    ask: { kind: "card", card: "cross" },
    echo: (v) => (v === "no" ? "Nein, danke" : "Wird vorgeschlagen"),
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
      return [`${n} Leistungen in ${k} Bereichen.`];
    },
    ask: { kind: "card", card: "summary" },
    echo: (v) => (v === "edit" ? "Etwas ändern" : "Weiter"),
    next: (_c, v) => (v === "edit" ? "sum3" : "look"),
  },
  look: {
    id: "look",
    chapter: 4,
    say: () => ["Fast fertig! Magst du dein Buchungsfenster noch an deinen Salon anpassen?"],
    ask: { kind: "choice", options: [{ label: "Ja", value: "ja" }, { label: "Später", value: "later" }] },
    echo: (v) => (v === "ja" ? "Ja" : "Später"),
    next: (_c, v) => (v === "ja" ? "logo" : "fertig"),
  },
  logo: {
    id: "logo",
    chapter: 4,
    say: () => ["Hast du ein Logo?"],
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
    say: () => ["Welche Farbe passt zu dir?"],
    ask: { kind: "card", card: "color" },
    echo: (v) => (v === "keep" ? "So lassen" : String(v)),
    save: async (c, v) => { if (typeof v === "string" && v.startsWith("#")) await c.app("PUT", "/brand", { brand: v }); },
    next: go("fertig"),
  },
  fertig: {
    id: "fertig",
    chapter: 5,
    say: (c) => [`Wenn du magst, schließe ich die Einrichtung für ${c.info.tenant.name} ab.`],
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
