import { loginKept } from "./guard.ts";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const salon = "salon-1";
const other = "salon-2";
assert(!loginKept([{ role: "tenant_admin", tenantId: salon }], new Set()), "gone salon drops the login");
assert(loginKept([{ role: "tenant_admin", tenantId: other }], new Set([other])), "other salon keeps the login");
assert(loginKept([{ role: "platform_admin", tenantId: null }], new Set()), "flh admin stays");
assert(!loginKept([], new Set()), "orphan login goes");

console.log("auth.check ok");
