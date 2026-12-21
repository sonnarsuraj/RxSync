/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/company-names.ts (one company, one spelling).   Run: node scripts/test-company-names.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const c = load("src/lib/company-names.ts");

// ---- keys: same company, different formatting
eq("AYULAB = AYULAB.PVT.LTD", c.companyKey("AYULAB"), c.companyKey("AYULAB.PVT.LTD"));
eq("Pvt Ltd / Private Limited / Ltd all dropped", [c.companyKey("Cipla Private Limited"), c.companyKey("Cipla Ltd."), c.companyKey("CIPLA")], ["cipla", "cipla", "cipla"]);
eq("spacing ignored (DHOOTPAPESHWAR = Dhoot Papeshwar)", c.companyKey("Dhoot Papeshwar"), c.companyKey("DHOOTPAPESHWAR"));
eq("M/s prefix ignored", c.companyKey("M/s Sun Pharma"), c.companyKey("Sun Pharma"));
eq("& = and", c.companyKey("Johnson & Johnson"), c.companyKey("Johnson and Johnson"));
eq("suffix words only stripped from the end", c.companyKey("Company Remedies"), "companyremedies");
eq("a name that IS a suffix word is kept", c.companyKey("Co"), "co");

// ---- likely typos (suggested, never auto-applied)
eq("NUTARAVEDICS ~ Nutravedics", c.isLikelySameCompany("HIMALAYA NUTARAVEDICS", "Himalaya Nutravedics"), true);
eq("swapped letters", c.isLikelySameCompany("Mankind Pharma", "Mankidn Pharma"), true);
eq("brand vs its full name", c.isLikelySameCompany("Himalaya", "Himalaya Wellness"), true);
eq("different brands are NOT matched (Cipla / Lupin)", c.isLikelySameCompany("Cipla", "Lupin"), false);
eq("different brands are NOT matched (Sun Pharma / Zydus Pharma)", c.isLikelySameCompany("Sun Pharma", "Zydus Pharma"), false);
eq("short names need an exact key (Abc / Abd)", c.isLikelySameCompany("Abc", "Abd"), false);
eq("same key is 'certain', not 'likely'", c.isLikelySameCompany("AYULAB", "Ayulab Pvt Ltd"), false);

// ---- what a save stores
const store = [{ name: "AYULAB", count: 12 }, { name: "AYULAB.PVT.LTD", count: 3 }, { name: "Himalaya Nutravedics", count: 9 }];
eq("new spelling of an existing company -> the most used spelling", c.canonicalCompany("ayulab pvt ltd", store), "AYULAB");
eq("an existing duplicate spelling also goes to the most used one", c.canonicalCompany("AYULAB.PVT.LTD", store), "AYULAB");
eq("the most used spelling stays", c.canonicalCompany("AYULAB", store), "AYULAB");
eq("a typo is NOT auto-changed (the form asks instead)", c.canonicalCompany("Himalaya Nutaravedics", store), "Himalaya Nutaravedics");
eq("a new company keeps what was typed, tidied", c.canonicalCompany("  Kottakkal   Ayurveda ", store), "Kottakkal Ayurveda");
eq("blank -> null", c.canonicalCompany("   ", store), null);

// ---- suggestions
let s = c.suggestCompanies("ayu", store);
eq("typing shows matches, most used first", s.matches.map((m) => m.name), ["AYULAB", "AYULAB.PVT.LTD"]);
s = c.suggestCompanies("Ayulab Ltd", store);
eq("'will be saved as' for a same-key spelling", s.savedAs, "AYULAB");
s = c.suggestCompanies("Himalaya Nutaravedics", store);
eq("'did you mean' for a typo", s.didYouMean.map((m) => m.name), ["Himalaya Nutravedics"]);
eq("empty input lists the most used", c.suggestCompanies("", store).matches[0].name, "AYULAB");

// ---- tidy-up groups (the real names from the store owner's report)
const real = [
  { name: "AYULAB", count: 10 }, { name: "AYULAB.PVT.LTD", count: 2 }, { name: "DHOOTPAPESHWAR", count: 5 },
  { name: "HIMALAYA NUTARAVEDICS", count: 1 }, { name: "Himalaya Nutravedics", count: 6 }, { name: "Kottakkal Ayurveda", count: 4 },
  { name: "SHARMAYU", count: 3 }, { name: "SKM SIDDHA AND AYURVEDA", count: 7 },
];
const g = c.findDuplicateGroups(real);
eq("finds exactly the two real duplicate groups", g.map((x) => [x.target, x.names.map((n) => n.name), x.certain]), [
  ["AYULAB", ["AYULAB", "AYULAB.PVT.LTD"], true],
  ["Himalaya Nutravedics", ["Himalaya Nutravedics", "HIMALAYA NUTARAVEDICS"], false],
]);
eq("two different Devanagari names are not grouped", c.findDuplicateGroups([{ name: "हिमालय", count: 2 }, { name: "सिप्ला", count: 3 }]).length, 0);
eq("a Devanagari name is saved as typed", c.canonicalCompany("सिप्ला", [{ name: "हिमालय", count: 2 }]), "सिप्ला");
eq("a Devanagari name gets no false 'did you mean'", c.suggestCompanies("सिप्ला", [{ name: "हिमालय", count: 2 }]).didYouMean.length, 0);
const stored = [{ name: "Himalaya Nutravedics", count: 32, stored: "Himalaya Nutravedics " }];
eq("a save reuses the EXACT stored text (stray space kept), so reports group it with the old medicines", c.storedSpelling(c.canonicalCompany("himalaya nutravedics", stored), stored), "Himalaya Nutravedics ");
eq("a new company is saved as typed", c.storedSpelling(c.canonicalCompany("Zydus", stored), stored), "Zydus");
const co = [{ name: "SKM SIDDHA AND AYURVEDA", count: 7 }, { name: "Himalaya Nutravedics", count: 6 }, { name: "Sun Pharma", count: 5 }, { name: "Sunways", count: 1 }, { name: "Dhoot Papeshwar", count: 2 }];
eq("bill code: start of one company", c.resolveBillCompany("SKM", co), "SKM SIDDHA AND AYURVEDA");
eq("bill code: initials of one company", c.resolveBillCompany("DP", co), "Dhoot Papeshwar");
eq("bill code: two companies fit -> ask", c.resolveBillCompany("SUN", co), null);
eq("bill code: unknown -> ask, never saved as a company", c.resolveBillCompany("ZYD", co), null);
eq("bill name: a full name is kept", c.resolveBillCompany("Zydus Healthcare", co), "Zydus Healthcare");
eq("bill name: a short name the store already has", c.resolveBillCompany("cipla", [{ name: "CIPLA", count: 2 }]), "CIPLA");
const uq = load("src/lib/unusual-quantity.ts").unusualQuantity;
eq("quantity: 100 when 10 is usual", uq(100, [10, 5, 10, 8, 10]), { usualMax: 10 });
eq("quantity: 30 when 10 is usual is fine", uq(30, [10, 5, 10, 8, 10]), null);
eq("quantity: small numbers never warn", uq(15, [1, 1, 1, 1, 1]), null);
eq("quantity: new medicine says nothing", uq(500, [2, 2]), null);
eq("edit distance with a swap counts 1", c.editDistance("abcd", "abdc"), 1);

done();
