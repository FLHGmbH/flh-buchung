import { CATALOG } from "./catalog";
import { joinAddress, splitAddress } from "./contactFields";
import { extrasFor, greetName, hoursFrom, isSplit, nudge, planCross, planStaff, splitNames, suggest } from "./setupFlow";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const EXTRA_NAMES = [
  "Haarkur als Zusatzleistung",
  "Intensivpflege als Zusatzleistung",
  "Kopfhautbehandlung – klein",
  "Kopfhautbehandlung – mittel",
  "Kopfhautbehandlung – groß",
  "Bart schneiden / trimmen",
  "Bart trimmen plus Konturen rasieren",
  "Augenbrauen zupfen / Fadentechnik",
  "Augenbrauen färben",
  "Wimpern färben",
];

for (const n of EXTRA_NAMES) assert(CATALOG.some((t) => t.name === n && t.extra), `extra ${n}`);
assert(CATALOG.every((t) => t.area.length > 0), "jede Vorlage hat einen Bereich");
assert(suggest(["Herren"], []).every((t) => !t.extra && t.area.includes("Herren")), "suggest Herren");
assert(!suggest(["Damen"], ["pony schneiden"]).some((t) => t.name === "Pony schneiden"), "bestehende ausgeblendet");
assert(greetName("Silvia", "silvia ") === "" && greetName("Silvia", "Haarwerk") === "Silvia", "greet");
assert(planStaff(["Ana", " ana", "", "Ben"], [{ name: "Ben" }]).join() === "Ana", "planStaff");
assert(splitNames("Lisa Engel, Martin Gans, Ella Endlich").join("|") === "Lisa Engel|Martin Gans|Ella Endlich", "Namen einzeln");
assert(joinAddress(splitAddress("Muster Straße 21, 12345 Berlin")) === "Muster Straße 21, 12345 Berlin", "Anschrift getrennt");
assert(splitNames("Ana").join() === "Ana", "ein Name");
const full = { m1: ["a", "b", "c"], m2: [], x: [] };
const out = planCross(["x"], ["m1", "m2"], full);
assert(!out.m1 && out.m2?.join() === "x", "Limit 3 respektiert");
const busyExtra = { m1: [], x: ["p", "q", "r"] };
assert(Object.keys(planCross(["x"], ["m1"], busyExtra)).length === 0, "Extra voll");
assert(hoursFrom([1, 2], "09:00", "18:00", { start: "12:00", end: "13:00" }).length === 4, "Mittagspause");
assert(isSplit([{ weekday: 1, startHm: "09:00", endHm: "12:00" }, { weekday: 1, startHm: "13:00", endHm: "18:00" }]), "split");
assert(nudge(5, -5) === 5 && nudge(480, 5) === 480, "nudge Grenzen");
assert(extrasFor(["Pflege & Bart"], []).every((t) => t.extra), "extras");

console.log("setupFlow.check ok");
