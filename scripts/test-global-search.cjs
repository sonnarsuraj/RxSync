/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/global-search.ts.  Run: node scripts/test-global-search.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const g = load("src/lib/global-search.ts");
const { eq, done } = makeEq();

eq("normalize trims and collapses", g.normalizeQuery("  para   cetamol \n"), "para cetamol");
eq("normalize strips control chars", g.normalizeQuery("a\u0000b"), "a b");
eq("normalize caps length", g.normalizeQuery("x".repeat(200)).length, 60);
eq("normalize handles null", g.normalizeQuery(null), "");
eq("searchable needs 2 chars", [g.isSearchable("a"), g.isSearchable(" ab "), g.isSearchable("  ")], [false, true, false]);

eq("escape percent", g.escapeIlike("50%"), "50\\%");
eq("escape underscore", g.escapeIlike("a_b"), "a\\_b");
eq("escape backslash", g.escapeIlike("a\\b"), "a\\\\b");
eq("pattern wraps and escapes", g.ilikePattern("10% off_"), "%10\\% off\\_%");
eq("pattern strips or() breakers", g.ilikePattern("a,b(c)\"d"), "%a b c d%");
eq("pattern of only wildcards stays literal", g.ilikePattern("%%"), "%\\%\\%%");

eq("phone digits", g.phoneDigits("98 765-43"), "9876543");
eq("phone digits too short", g.phoneDigits("12"), "");

eq("rank exact", g.matchRank("crocin", "Crocin"), 0);
eq("rank prefix", g.matchRank("cro", "Crocin 500"), 1);
eq("rank word start", g.matchRank("500", "Crocin 500"), 2);
eq("rank contains", g.matchRank("oci", "Crocin"), 3);
eq("rank none", g.matchRank("zzz", "Crocin"), Infinity);

const items = [
  { title: "Paracetamol 650", subtitle: "Cipla" },
  { title: "Dolo", subtitle: "paracetamol maker" },
  { title: "Para Syrup" },
  { title: "Zeta", subtitle: "x" },
  { title: "Paracetamol", subtitle: "" },
];
eq("ranking order", g.rankResults("paracetamol", items).map((i) => i.title), ["Paracetamol", "Paracetamol 650", "Dolo", "Para Syrup", "Zeta"]);
eq("ranking limit", g.rankResults("para", items, 2).length, 2);
eq("ranking is stable", g.rankResults("e", [{ title: "a e" }, { title: "b e" }]).map((i) => i.title), ["a e", "b e"]);

eq("medicine link encodes", g.medicineHref("Vit C & D"), "/dashboard/inventory?q=Vit%20C%20%26%20D");
eq("customer link", g.customerHref(7), "/dashboard/customers/7");
eq("supplier link", g.supplierHref(3), "/dashboard/suppliers/3");
eq("bill link", g.billHref(42), "/dashboard/sales/42/invoice");

const flat = g.flattenGroups({ bills: [{ group: "bills", id: 1, title: "b", href: "" }], medicines: [{ group: "medicines", id: 2, title: "m", href: "" }] });
eq("flatten follows group order", flat.map((r) => r.group), ["medicines", "bills"]);

eq("move down from none", g.moveIndex(-1, 1, 3), 0);
eq("move up from none", g.moveIndex(-1, -1, 3), 2);
eq("move down wraps", g.moveIndex(2, 1, 3), 0);
eq("move up wraps", g.moveIndex(0, -1, 3), 2);
eq("move on empty", g.moveIndex(0, 1, 0), -1);
done();
