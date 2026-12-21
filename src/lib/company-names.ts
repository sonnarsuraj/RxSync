// Company / brand name matching, so one company isn't saved under several spellings ("AYULAB" / "AYULAB.PVT.LTD",
// "Himalaya Nutravedics" / "HIMALAYA NUTARAVEDICS"), which splits the company-wise report. Pure: used by the
// medicine form (suggestions, "did you mean"), the save actions (reuse the existing spelling) and the tidy-up tool.

/** name = tidied for display/matching; stored = the exact text in the database (may carry stray spaces), when known. */
export type CompanyCount = { name: string; count: number; stored?: string };

/** The text to SAVE for a chosen name: the exact stored spelling when the store already has it (so the new medicine
 *  groups with the old ones in reports, which compare the stored text), else the name itself. */
export function storedSpelling(name: string | null, existing: CompanyCount[]): string | null {
  if (!name) return null;
  return existing.find((c) => c.name === name)?.stored ?? name;
}

// Legal-form words that don't make a different company. Only stripped from the END ("Sun Pharma Ltd" = "Sun Pharma"),
// so a word like "company" inside a real name is kept.
const SUFFIXES = new Set(["pvt", "private", "ltd", "limited", "llp", "inc", "corp", "corporation", "co", "company", "p", "l", "plc"]);

/** Spacing, case, punctuation and "Pvt Ltd"-style endings removed: two names with the same key ARE the same company. */
export function companyKey(name: string): string {
  const tokens = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens[0] === "m" && tokens[1] === "s") tokens.splice(0, 2); // "M/s Cipla"
  while (tokens.length > 1 && SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join("");
}

/** Tidy what was typed: trimmed, single spaces. Case is kept as the user typed it. */
export function cleanCompanyName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

/** Edit distance with adjacent swaps (Damerau / optimal string alignment), stopping early past `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev2[j] = prev[j];
    prev = cur;
  }
  return prev[b.length];
}

/** Probably the same company typed differently (a typo, or one name being the start of the other). Never auto-applied. */
export function isLikelySameCompany(a: string, b: string): boolean {
  const ka = companyKey(a);
  const kb = companyKey(b);
  if (!ka || !kb || ka === kb) return false;
  const shorter = Math.min(ka.length, kb.length);
  if (shorter < 4) return false;
  // "himalaya" / "himalayanutravedics": a short brand and its full name.
  if (shorter >= 5 && (ka.startsWith(kb) || kb.startsWith(ka))) return true;
  const allowed = Math.max(1, Math.floor(Math.max(ka.length, kb.length) * 0.2));
  return editDistance(ka, kb, allowed) <= allowed;
}

/** The spelling a save should use: the existing name with the same key (the most used one), else the cleaned input.
 *  Also when the input is itself an existing duplicate spelling, so a duplicate never gains another medicine. */
export function canonicalCompany(input: string | null | undefined, existing: CompanyCount[]): string | null {
  const cleaned = cleanCompanyName(input ?? "");
  if (!cleaned) return null;
  const key = companyKey(cleaned);
  if (!key) return cleaned;
  const same = existing.filter((c) => companyKey(c.name) === key).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return same[0]?.name ?? cleaned;
}

export type CompanySuggestions = {
  /** Existing names to offer in the dropdown, best first. */
  matches: CompanyCount[];
  /** An existing name the input will be saved as (same company, different spelling), if any. */
  savedAs: string | null;
  /** Existing names that look like a typo of the input ("did you mean"), best first. */
  didYouMean: CompanyCount[];
};

export function suggestCompanies(input: string, existing: CompanyCount[], limit = 8): CompanySuggestions {
  const q = cleanCompanyName(input).toLowerCase();
  const byUse = [...existing].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  if (!q) return { matches: byUse.slice(0, limit), savedAs: null, didYouMean: [] };

  const key = companyKey(q);
  const exact = existing.find((c) => c.name.toLowerCase() === q);
  const scored = byUse
    .map((c) => {
      const name = c.name.toLowerCase();
      const ck = companyKey(c.name);
      const rank = name.startsWith(q) ? 0 : key && ck.startsWith(key) ? 1 : name.includes(q) ? 2 : key && ck.includes(key) ? 3 : -1;
      return { c, rank };
    })
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || b.c.count - a.c.count);
  const matches = scored.map((x) => x.c).slice(0, limit);

  const canonical = canonicalCompany(input, existing);
  const savedAs = canonical && canonical !== cleanCompanyName(input) ? canonical : null;
  const didYouMean =
    exact || savedAs
      ? []
      : byUse.filter((c) => !matches.some((m) => m.name === c.name) && isLikelySameCompany(input, c.name)).slice(0, 3);
  return { matches, savedAs, didYouMean };
}

export type CompanyGroup = { target: string; names: CompanyCount[]; certain: boolean };

/**
 * Existing names that are probably one company, for the tidy-up tool. `certain` = same key (only case/punctuation/
 * "Pvt Ltd" differ); otherwise a likely typo the owner confirms. Target = the most used spelling.
 */
export function findDuplicateGroups(existing: CompanyCount[]): CompanyGroup[] {
  const names = existing.filter((c) => cleanCompanyName(c.name));
  const parent = names.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const certainPair = new Set<string>();
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      // An empty key (a name in Devanagari or other non-Latin script) says nothing: never "same" on that basis.
      const ki = companyKey(names[i].name);
      const sameKey = ki !== "" && ki === companyKey(names[j].name);
      if (sameKey || isLikelySameCompany(names[i].name, names[j].name)) {
        parent[find(i)] = find(j);
        if (sameKey) certainPair.add(`${i}:${j}`);
      }
    }
  }
  const groups = new Map<number, number[]>();
  names.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  return [...groups.values()]
    .filter((idx) => idx.length > 1)
    .map((idx) => {
      const members = idx.map((i) => names[i]).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      // Certain only when every member shares one key (no typo link in the chain).
      const certain = idx.every((i) => companyKey(names[i].name) === companyKey(names[idx[0]].name));
      return { target: members[0].name, names: members, certain };
    })
    .sort((a, b) => Number(b.certain) - Number(a.certain) || b.names.reduce((s, n) => s + n.count, 0) - a.names.reduce((s, n) => s + n.count, 0));
}

/** A short maker code as printed in a bill's Mfg column ("SKM", "HIM."), not a company's full name. */
export function isCompanyCode(text: string): boolean {
  const cleaned = cleanCompanyName(text);
  return !cleaned.includes(" ") && cleaned.replace(/[^a-z0-9]/gi, "").length <= 5;
}

/**
 * The company a maker code / name from a supplier bill stands for. A full name goes through canonicalCompany. A code
 * resolves only when exactly one of the store's companies fits (the name starts with it, or its initials spell it);
 * null = unknown or ambiguous, so the owner is asked instead of the code being saved as a company.
 */
export function resolveBillCompany(text: string | null | undefined, existing: CompanyCount[]): string | null {
  const cleaned = cleanCompanyName(text ?? "");
  if (!cleaned) return null;
  const key = companyKey(cleaned);
  const same = existing.some((c) => key !== "" && companyKey(c.name) === key);
  if (same || !isCompanyCode(cleaned)) return canonicalCompany(cleaned, existing);
  if (key.length < 2) return null;
  const fits = new Map<string, string>();
  for (const c of existing) {
    const initials = c.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => w[0]).join("");
    const ck = companyKey(c.name);
    if ((key.length >= 3 && ck.startsWith(key)) || initials === key) fits.set(ck, c.name);
  }
  return fits.size === 1 ? canonicalCompany([...fits.values()][0], existing) : null;
}
