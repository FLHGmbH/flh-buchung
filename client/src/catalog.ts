export type Area = "Damen" | "Herren" | "Kinder" | "Farbe & Strähnen" | "Dauerwelle" | "Hochzeit & Anlass" | "Pflege & Bart";
export const AREAS: Area[] = ["Damen", "Herren", "Kinder", "Farbe & Strähnen", "Dauerwelle", "Hochzeit & Anlass", "Pflege & Bart"];
export type Tpl = { group: string; name: string; min: number; buffer: number; apply: number; process: number; area: Area[]; extra?: true };

const EXTRA = new Set([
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
]);

const AREA: Record<string, Area[]> = {
  "Waschen, Schneiden & Föhnen – kurz": ["Damen"],
  "Waschen, Schneiden & Föhnen – mittel": ["Damen"],
  "Waschen, Schneiden & Föhnen – lang": ["Damen"],
  "Waschen & Schneiden ohne Föhnen – kurz": ["Damen"],
  "Waschen & Schneiden ohne Föhnen – mittel": ["Damen"],
  "Waschen & Schneiden ohne Föhnen – lang": ["Damen"],
  "Trockenhaarschnitt": ["Damen", "Herren"],
  "Klassischer Herrenhaarschnitt mit Waschen und Styling": ["Herren"],
  "Aufwendiger Schnitt, z. B. Fade / Mullet, mit Waschen und Finish": ["Herren"],
  "Maschinenhaarschnitt – eine Länge": ["Herren"],
  "Pony schneiden": ["Damen"],
  "Kinderhaarschnitt – einfacher Schnitt": ["Kinder"],
  "Kinderhaarschnitt mit Waschen & Föhnen": ["Kinder"],
  "Waschen & Föhnen – kurz": ["Damen"],
  "Waschen & Föhnen – mittel": ["Damen"],
  "Waschen & Föhnen – lang": ["Damen"],
  "Waschen & Legen – kurz": ["Damen"],
  "Waschen & Legen – mittel / lang": ["Damen"],
  "Föhnen plus Glätten / Lockeneisen": ["Damen"],
  "Hochsteckfrisur – mittellang": ["Hochzeit & Anlass"],
  "Hochsteckfrisur – lang": ["Hochzeit & Anlass"],
  "Brautfrisur – mittellang, ohne Make-up": ["Hochzeit & Anlass"],
  "Brautfrisur – lang, ohne Make-up": ["Hochzeit & Anlass"],
  "Ansatzfarbe, separat": ["Farbe & Strähnen"],
  "Ansatzfarbe mit Waschen, Schnitt & Föhnen – kurz": ["Farbe & Strähnen"],
  "Ansatzfarbe mit Waschen, Schnitt & Föhnen – mittel": ["Farbe & Strähnen"],
  "Ansatzfarbe mit Waschen, Schnitt & Föhnen – lang": ["Farbe & Strähnen"],
  "Komplettfarbe, separat – kurz / mittel": ["Farbe & Strähnen"],
  "Komplettfarbe, separat – lang": ["Farbe & Strähnen"],
  "Farbe mit Glossing, Kur, Schnitt & Styling": ["Farbe & Strähnen"],
  "Tönung, separat": ["Farbe & Strähnen"],
  "Glossing / Abmattierung, separat": ["Farbe & Strähnen"],
  "Ansatzblondierung bis 2 cm, separat": ["Farbe & Strähnen"],
  "Foliensträhnen – Oberkopf, separat": ["Farbe & Strähnen"],
  "Foliensträhnen – halber Kopf, separat": ["Farbe & Strähnen"],
  "Foliensträhnen – ganzer Kopf, separat": ["Farbe & Strähnen"],
  "Strähnen / Babylights – halber Kopf mit Kur, Schnitt & Styling": ["Farbe & Strähnen"],
  "Balayage mit Glossing & Föhnen": ["Farbe & Strähnen"],
  "Balayage mit Glossing, Schnitt & Föhnen": ["Farbe & Strähnen"],
  "Dauerwelle – kurz, separat": ["Dauerwelle"],
  "Dauerwelle – mittel, separat": ["Dauerwelle"],
  "Dauerwelle – lang, separat": ["Dauerwelle"],
  "Dauerwelle mit Föhnen & Intensivkur – kurz": ["Dauerwelle"],
  "Dauerwelle mit Föhnen & Intensivkur – mittel": ["Dauerwelle"],
  "Dauerwelle mit Föhnen & Intensivkur – lang": ["Dauerwelle"],
  "Dauerwelle mit Schnitt & Föhnen / Legen – kurz": ["Dauerwelle"],
  "Dauerwelle mit Schnitt & Föhnen / Legen – mittel": ["Dauerwelle"],
  "Dauerwelle mit Schnitt & Föhnen / Legen – lang": ["Dauerwelle"],
  "Volumenwelle mit Föhnen & Intensivkur – kurz / mittel": ["Dauerwelle"],
  "Keratinbehandlung / Proteinbehandlung": ["Dauerwelle"],
  "Haarkur als Zusatzleistung": ["Pflege & Bart"],
  "Intensivpflege als Zusatzleistung": ["Pflege & Bart"],
  "Kopfhautbehandlung – klein": ["Pflege & Bart"],
  "Kopfhautbehandlung – mittel": ["Pflege & Bart"],
  "Kopfhautbehandlung – groß": ["Pflege & Bart"],
  "Bart schneiden / trimmen": ["Herren", "Pflege & Bart"],
  "Bart trimmen plus Konturen rasieren": ["Herren", "Pflege & Bart"],
  "Haarschnitt mit Waschen, Bart & Styling": ["Herren"],
  "Augenbrauen zupfen / Fadentechnik": ["Damen", "Pflege & Bart"],
  "Augenbrauen färben": ["Damen", "Pflege & Bart"],
  "Wimpern färben": ["Damen", "Pflege & Bart"],
  "Tages-Make-up": ["Hochzeit & Anlass"],
  "Abend-Make-up": ["Hochzeit & Anlass"],
  "Beratung für Extensions": ["Damen"],
};

function rows(group: string, items: [string, number, number, number?, number?][]): Tpl[] {
  return items.map(([name, min, buffer, apply, process]) => {
    const area = AREA[name];
    if (!area?.length) throw new Error(`Bereich fehlt: ${name}`);
    return { group, name, min, buffer, apply: apply ?? 0, process: process ?? 0, area, ...(EXTRA.has(name) ? { extra: true as const } : {}) };
  });
}

// Dauer aus veröffentlichten Buchungszeiten, Stand 02.10.2026. Puffer ist eine Schätzung, 5–15 Minuten.
export const CATALOG: Tpl[] = [
  ...rows("Schnitt und Styling", [
    ["Waschen, Schneiden & Föhnen – kurz", 45, 10],
    ["Waschen, Schneiden & Föhnen – mittel", 60, 10],
    ["Waschen, Schneiden & Föhnen – lang", 90, 15],
    ["Waschen & Schneiden ohne Föhnen – kurz", 30, 10],
    ["Waschen & Schneiden ohne Föhnen – mittel", 40, 10],
    ["Waschen & Schneiden ohne Föhnen – lang", 40, 10],
    ["Trockenhaarschnitt", 30, 5],
    ["Klassischer Herrenhaarschnitt mit Waschen und Styling", 35, 10],
    ["Aufwendiger Schnitt, z. B. Fade / Mullet, mit Waschen und Finish", 45, 15],
    ["Maschinenhaarschnitt – eine Länge", 20, 5],
    ["Pony schneiden", 15, 5],
    ["Kinderhaarschnitt – einfacher Schnitt", 30, 5],
    ["Kinderhaarschnitt mit Waschen & Föhnen", 45, 10],
    ["Waschen & Föhnen – kurz", 30, 10],
    ["Waschen & Föhnen – mittel", 45, 10],
    ["Waschen & Föhnen – lang", 45, 15],
    ["Waschen & Legen – kurz", 45, 10],
    ["Waschen & Legen – mittel / lang", 60, 15],
    ["Föhnen plus Glätten / Lockeneisen", 40, 10],
    ["Hochsteckfrisur – mittellang", 60, 10],
    ["Hochsteckfrisur – lang", 75, 15],
    ["Brautfrisur – mittellang, ohne Make-up", 60, 15],
    ["Brautfrisur – lang, ohne Make-up", 120, 15],
  ]),
  ...rows("Farbe und Strähnen", [
    ["Ansatzfarbe, separat", 90, 15, 20, 40],
    ["Ansatzfarbe mit Waschen, Schnitt & Föhnen – kurz", 120, 15, 20, 30],
    ["Ansatzfarbe mit Waschen, Schnitt & Föhnen – mittel", 120, 15, 20, 30],
    ["Ansatzfarbe mit Waschen, Schnitt & Föhnen – lang", 120, 15, 20, 30],
    ["Komplettfarbe, separat – kurz / mittel", 90, 15, 25, 35],
    ["Komplettfarbe, separat – lang", 90, 15, 30, 30],
    ["Farbe mit Glossing, Kur, Schnitt & Styling", 150, 15, 25, 40],
    ["Tönung, separat", 90, 15, 15, 25],
    ["Glossing / Abmattierung, separat", 35, 10, 10, 10],
    ["Ansatzblondierung bis 2 cm, separat", 90, 15, 20, 45],
    ["Foliensträhnen – Oberkopf, separat", 90, 15, 35, 30],
    ["Foliensträhnen – halber Kopf, separat", 120, 15, 45, 35],
    ["Foliensträhnen – ganzer Kopf, separat", 165, 15, 60, 40],
    ["Strähnen / Babylights – halber Kopf mit Kur, Schnitt & Styling", 180, 15, 50, 40],
    ["Balayage mit Glossing & Föhnen", 180, 15, 50, 45],
    ["Balayage mit Glossing, Schnitt & Föhnen", 180, 15, 50, 40],
  ]),
  ...rows("Dauerwelle und Umformung", [
    ["Dauerwelle – kurz, separat", 75, 15, 20, 20],
    ["Dauerwelle – mittel, separat", 90, 15, 20, 25],
    ["Dauerwelle – lang, separat", 105, 15, 25, 30],
    ["Dauerwelle mit Föhnen & Intensivkur – kurz", 90, 15, 20, 20],
    ["Dauerwelle mit Föhnen & Intensivkur – mittel", 105, 15, 20, 25],
    ["Dauerwelle mit Föhnen & Intensivkur – lang", 150, 15, 25, 30],
    ["Dauerwelle mit Schnitt & Föhnen / Legen – kurz", 120, 15, 20, 20],
    ["Dauerwelle mit Schnitt & Föhnen / Legen – mittel", 150, 15, 20, 25],
    ["Dauerwelle mit Schnitt & Föhnen / Legen – lang", 180, 15, 25, 30],
    ["Volumenwelle mit Föhnen & Intensivkur – kurz / mittel", 90, 15, 20, 20],
    ["Keratinbehandlung / Proteinbehandlung", 135, 15, 30, 45],
  ]),
  ...rows("Pflege, Bart und Zusatz", [
    ["Haarkur als Zusatzleistung", 10, 5],
    ["Intensivpflege als Zusatzleistung", 15, 5],
    ["Kopfhautbehandlung – klein", 10, 5],
    ["Kopfhautbehandlung – mittel", 15, 5],
    ["Kopfhautbehandlung – groß", 20, 10],
    ["Bart schneiden / trimmen", 15, 5],
    ["Bart trimmen plus Konturen rasieren", 20, 10],
    ["Haarschnitt mit Waschen, Bart & Styling", 45, 10],
    ["Augenbrauen zupfen / Fadentechnik", 10, 5],
    ["Augenbrauen färben", 15, 5, 5, 5],
    ["Wimpern färben", 20, 5, 5, 10],
    ["Tages-Make-up", 45, 10],
    ["Abend-Make-up", 60, 15],
    ["Beratung für Extensions", 20, 5],
  ]),
];

function fold(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function matchTpl(q: string) {
  const words = fold(q).split(/\s+/).filter((w) => w.length > 0);
  if (!words.length) return [];
  const hit = CATALOG.filter((t) => words.every((w) => fold(`${t.group} ${t.name}`).includes(w)));
  const score = (t: Tpl) => {
    const parts = fold(t.name).split(/[^a-z0-9]+/);
    if (words.every((w) => parts[0]?.startsWith(w))) return 0;
    if (words.every((w) => parts.some((part) => part.startsWith(w)))) return 1;
    return 2;
  };
  return hit.sort((a, b) => score(a) - score(b)).slice(0, 8);
}
