import { deZip, guestMail, guestPhone, houseNoOk, siteOk } from "../../server/guest.ts";

export type ContactParts = {
  firstName: string;
  lastName: string;
  street: string;
  houseNo: string;
  zip: string;
  city: string;
};

export function joinAddress(p: Pick<ContactParts, "street" | "houseNo" | "zip" | "city">) {
  const line1 = [p.street.trim(), p.houseNo.trim()].filter(Boolean).join(" ");
  const line2 = [p.zip.trim(), p.city.trim()].filter(Boolean).join(" ");
  return [line1, line2].filter(Boolean).join(", ");
}

export function splitAddress(raw: string): Pick<ContactParts, "street" | "houseNo" | "zip" | "city"> {
  const text = raw.replace(/\s*\n\s*/g, ", ").replace(/\s+/g, " ").trim();
  const m = text.match(/^(.*?)(?:\s+(\d+\s*[a-zA-Z]?))?\s*,\s*(\d{4,5})\s+(.+)$/)
    ?? text.match(/^(.*?)\s+(\d+\s*[a-zA-Z]?)\s+(\d{4,5})\s+(.+)$/);
  if (!m) return { street: raw.trim(), houseNo: "", zip: "", city: "" };
  return { street: m[1].trim(), houseNo: (m[2] ?? "").replace(/\s/g, ""), zip: m[3], city: m[4].trim() };
}

export function splitPerson(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { firstName: parts[0] ?? "", lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function partsFrom(
  src: { address?: string; contactFirst?: string; contactLast?: string; street?: string; houseNo?: string; zip?: string; city?: string } | null | undefined,
  personName = "",
): ContactParts {
  const stored = Boolean(src?.street || src?.houseNo || src?.zip || src?.city || src?.contactFirst || src?.contactLast);
  const parsed = splitAddress(stored ? "" : src?.address ?? "");
  const person = splitPerson(stored ? "" : personName);
  return {
    firstName: src?.contactFirst || person.firstName,
    lastName: src?.contactLast || person.lastName,
    street: src?.street || parsed.street,
    houseNo: src?.houseNo || parsed.houseNo,
    zip: src?.zip || parsed.zip,
    city: src?.city || parsed.city,
  };
}

export function contactError(p: { zip: string; houseNo: string; phone: string; email: string; website: string }) {
  const zip = p.zip.trim();
  const house = p.houseNo.trim();
  const phone = p.phone.trim();
  const email = p.email.trim();
  const site = p.website.trim();
  if (zip && !deZip(zip)) return "Die PLZ hat fünf Ziffern.";
  if (house && !houseNoOk(house)) return "Die Hausnummer ist zum Beispiel 14 oder 14a.";
  if (phone && !guestPhone(phone)) return "Die Telefonnummer braucht mindestens 8 Ziffern.";
  if (email && !guestMail(email)) return "Bitte eine gültige E-Mail angeben.";
  if (site && !siteOk(site)) return "Bitte eine gültige Website angeben, zum Beispiel https://salon.de.";
  return "";
}
