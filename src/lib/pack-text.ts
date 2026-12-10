/**
 * Understands the "Pkg." / "Pack" column of a supplier bill and decides, per line, whether the bill counts in
 * strips/boxes or in the pieces RxSync keeps stock in - so a strip's MRP never lands on tablet stock (billing
 * would then charge 10x per tablet) and stock is never 10x short.
 *
 * RxSync keeps stock, cost and MRP in the medicine's smallest sold piece (unit_label: tablet, bottle, pack ...);
 * secondary_pack_size is the outer pack on top (1 strip = 10 tablets). A bill line is either already in pieces
 * ("asBilled") or in outer packs ("convert": qty x size, cost / size, MRP / size - always all together).
 *
 * Never guesses: when the price history, the Pkg text and the medicine's own setup do not agree, the line is
 * "ask" and the owner must pick before the bill can be applied. Pure (no DB) - tested by scripts/test-pack-text.cjs.
 */

export type PackInfo =
  /** Strip / blister of tablets or capsules, sold loose too: "10S", "10'S", "10 TAB", "1X10", "15CAP". */
  | { kind: "strip"; size: number; piece: "tablet" | "capsule"; text: string; boxOf?: number }
  /** A packet sold whole: "10PC", "6 PCS", "1 PKT". */
  | { kind: "packet"; size: number; text: string }
  /** Liquid: "60ML", "200M", "1L" - the bottle is the piece. */
  | { kind: "liquid"; ml: number; text: string }
  /** Weight: "15GM", "100G", "1KG" - the tube / jar / pack is the piece. */
  | { kind: "weight"; grams: number; text: string }
  /** One piece: "1", "1N", "NOS", "1 VIAL". */
  | { kind: "single"; text: string }
  /** A scheme printed in the pack column: "3+1*", "10+1" - NOT a pack size. */
  | { kind: "offer"; text: string }
  | { kind: "unknown"; text: string };

const TABLET_NAME = /\b(tab|tabs|tablet|tablets|tb)\b/i;
const CAPSULE_NAME = /\b(cap|caps|capsule|capsules|softgel|softgels)\b/i;
const TUBE_NAME = /\b(cream|crm|gel|oint|ointment|lotion)\b/i;

function pieceFromName(name: string): "tablet" | "capsule" | null {
  if (CAPSULE_NAME.test(name)) return "capsule";
  if (TABLET_NAME.test(name)) return "tablet";
  return null;
}

/** Pack column text (+ product name for "10" with no word) -> what it means. */
export function parsePackText(raw: string | null | undefined, productName = ""): PackInfo | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  const s = text.toUpperCase().replace(/\s+/g, "").replace(/[’`]/g, "'");

  // "3+1*", "10+1", "2+1FREE" - a deal, not a pack
  if (/^\d+\+\d+/.test(s)) return { kind: "offer", text };

  // "1X10", "1*10", "10X10" (box of 10 strips x 10), "2X15"
  let m = s.match(/^(\d{1,3})[X*](\d{1,4})(TAB|TABS|T|CAP|CAPS|C|'S|S)?$/);
  if (m) {
    const outer = Number(m[1]);
    const inner = Number(m[2]);
    const piece = /^C/.test(m[3] ?? "") ? "capsule" : /^T/.test(m[3] ?? "") ? "tablet" : pieceFromName(productName) ?? "tablet";
    if (inner >= 2) return outer > 1 ? { kind: "strip", size: inner, piece, text, boxOf: outer } : { kind: "strip", size: inner, piece, text };
  }
  // "10S", "10'S", "10TAB", "10TABS", "15CAP", "10T"
  m = s.match(/^(\d{1,4})('S|S|TAB|TABS|TABLETS?|T|CAP|CAPS|CAPSULES?|C)$/);
  if (m) {
    const size = Number(m[1]);
    const piece = /^C/.test(m[2]) ? "capsule" : /^(TAB|T)/.test(m[2]) ? "tablet" : pieceFromName(productName) ?? "tablet";
    if (size >= 2) return { kind: "strip", size, piece, text };
    return { kind: "single", text };
  }
  // packets: "10PC", "10PCS", "6PKT", "10NOS" (sold whole)
  m = s.match(/^(\d{1,4})(PC|PCS|PKT|PACK|PCK|NOS|NO|N|SACHET|SACHETS|SAC)$/);
  if (m) {
    const size = Number(m[1]);
    return size >= 2 ? { kind: "packet", size, text } : { kind: "single", text };
  }
  // liquids: "60ML", "200M" (ML cut off on narrow columns), "1L", "1LTR", "100 ML"
  m = s.match(/^(\d+(?:\.\d+)?)(ML|M|MLS|L|LTR|LT|LITRE)$/);
  if (m) {
    const n = Number(m[1]);
    const ml = /^L/.test(m[2]) ? n * 1000 : n;
    if (m[2] === "M" && n < 5) return { kind: "unknown", text }; // "1M" could be anything
    return { kind: "liquid", ml, text };
  }
  // weights: "15GM", "100G", "1KG", "30GMS"
  m = s.match(/^(\d+(?:\.\d+)?)(G|GM|GMS|GRAM|GRAMS|KG)$/);
  if (m) return { kind: "weight", grams: m[2] === "KG" ? Number(m[1]) * 1000 : Number(m[1]), text };
  // one piece
  if (/^(1|1N|NOS|1NOS|1VIAL|VIAL|1AMP|AMP|1TUBE|TUBE|1BOT|BOTTLE|1PC|1PCS|EACH|EA|UNIT)$/.test(s)) return { kind: "single", text };
  // a bare number: only meaningful with a tablet / capsule product name ("Cap" + Pack 10 -> strip of 10)
  m = s.match(/^(\d{1,4})$/);
  if (m) {
    const size = Number(m[1]);
    const piece = pieceFromName(productName);
    if (size >= 2 && piece) return { kind: "strip", size, piece, text };
    if (size === 1) return { kind: "single", text };
  }
  return { kind: "unknown", text };
}

/** The unit a NEW medicine from this bill line is counted in, from its pack and name. */
export function newMedicineSetup(pack: PackInfo | null, productName: string):
  { unitLabel: string; secondaryPackSize: number | null; secondaryUnitLabel: string | null; convert: boolean; size: number } {
  if (pack?.kind === "strip") {
    return { unitLabel: pack.piece, secondaryPackSize: pack.size, secondaryUnitLabel: "strip", convert: true, size: pack.size };
  }
  const plain = (unitLabel: string) => ({ unitLabel, secondaryPackSize: null, secondaryUnitLabel: null, convert: false, size: 1 });
  if (pack?.kind === "packet") return plain("pack");
  if (pack?.kind === "liquid") return plain("bottle");
  if (pack?.kind === "weight") return plain(TUBE_NAME.test(productName) ? "tube" : "pack");
  // No usable pack: a tablet / capsule name without a strip size is still counted as the bill counts it (strip),
  // never split into pieces on a guess.
  if (/\b(syp|syrup|susp|suspension|drop|drops|liquid|lotion)\b/i.test(productName)) return plain("bottle");
  if (TUBE_NAME.test(productName)) return plain("tube");
  if (/\b(inj|injection|vial)\b/i.test(productName)) return plain("vial");
  if (pieceFromName(productName)) return plain("strip");
  return plain("unit");
}

export type KnownPackMedicine = {
  unit_label?: string | null;
  secondary_pack_size?: number | null;
  secondary_unit_label?: string | null;
  /** Average past cost per piece (from this store's own purchases). */
  avgPurchaseCost?: number | null;
  /** Selling price per piece. */
  selling_price?: number | null;
};

export type PackDecision = {
  /** "convert": bill is per outer pack; "asBilled": bill is already per piece; "ask": owner must choose. */
  mode: "convert" | "asBilled" | "ask";
  /** Pieces per outer pack used for "convert" (and offered when asking). 1 = nothing to convert. */
  size: number;
  /** Outer pack word for messages ("strip", "box"). */
  packLabel: string;
  /** Piece word ("tablet", "bottle"). */
  unitLabel: string;
  /** Why - shown to the owner in plain words (message key under Purchases.scan.packWhy). */
  why: "priceHistory" | "billPack" | "billPackMismatch" | "priceConflict" | "noEvidence" | "notSplit" | "newStrip" | "newPlain";
  pack: PackInfo | null;
  /** For a new medicine: how to create it (consistent with `mode`). */
  newMedicine?: { unitLabel: string; secondaryPackSize: number | null; secondaryUnitLabel: string | null };
};

const LOOSE_UNIT = /\b(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|pill|pills|softgel)\b/i;

/**
 * Compares the bill's price with what the store already knows per piece.
 * "pack" = bill price is about `size` pieces' worth, "unit" = about one piece's worth, "odd" = neither,
 * null = nothing to compare.
 */
function priceVote(billPrice: number | null | undefined, perPiece: number | null | undefined, size: number): "pack" | "unit" | "odd" | null {
  if (!billPrice || !perPiece || billPrice <= 0 || perPiece <= 0 || size < 2) return null;
  const r = billPrice / perPiece;
  const nearPack = Math.abs(r / size - 1) <= 0.35;
  const nearUnit = Math.abs(r - 1) <= 0.35;
  if (nearPack && !nearUnit) return "pack";
  if (nearUnit && !nearPack) return "unit";
  return "odd";
}

/**
 * Per bill line: is it per strip/box or per piece? Uses (strongest first) the store's own price history for the
 * matched medicine, then the Pkg column; when they disagree or there is nothing to go on -> "ask".
 */
export function decidePackLine(input: {
  packText: string | null | undefined;
  productName: string;
  rate: number;
  mrp: number | null | undefined;
  medicine: KnownPackMedicine | null;
}): PackDecision {
  const pack = parsePackText(input.packText, input.productName);
  const med = input.medicine;

  if (!med) {
    // New medicine: created to match the line, so stock / cost / MRP agree by construction.
    const setup = newMedicineSetup(pack, input.productName);
    return {
      mode: setup.convert ? "convert" : "asBilled",
      size: setup.size,
      packLabel: setup.secondaryUnitLabel ?? setup.unitLabel,
      unitLabel: setup.unitLabel,
      why: setup.convert ? "newStrip" : "newPlain",
      pack,
      newMedicine: { unitLabel: setup.unitLabel, secondaryPackSize: setup.secondaryPackSize, secondaryUnitLabel: setup.secondaryUnitLabel },
    };
  }

  const unitLabel = med.unit_label || "unit";
  const medSize = med.secondary_pack_size && med.secondary_pack_size > 1 ? med.secondary_pack_size : null;
  // Strip size the bill states, only usable when the medicine is sold loose (tablets / capsules).
  const billSize = pack?.kind === "strip" ? pack.size : null;
  const loose = LOOSE_UNIT.test(unitLabel);
  const size = medSize ?? (loose ? billSize : null);
  const packLabel = med.secondary_unit_label || (pack?.kind === "strip" && pack.boxOf ? "box" : "strip");

  if (!size) {
    // Nothing to split into: the medicine is counted per strip / bottle / pack - the bill line is used as is.
    return { mode: "asBilled", size: 1, packLabel, unitLabel, why: "notSplit", pack };
  }

  const votes = [priceVote(input.rate, med.avgPurchaseCost, size), priceVote(input.mrp, med.selling_price, size)].filter(
    (v): v is "pack" | "unit" | "odd" => v !== null,
  );
  const says = (v: "pack" | "unit" | "odd") => votes.includes(v);
  const base = { size, packLabel, unitLabel, pack };

  // The bill's own pack must not contradict the medicine's strip size (10S on the bill, 15 on file -> ask).
  if (medSize && billSize && billSize !== medSize) return { ...base, mode: "ask", why: "billPackMismatch" };

  if (votes.length > 0) {
    if (says("pack") && !says("unit") && !says("odd")) return { ...base, mode: "convert", why: "priceHistory" };
    // per-piece price but the bill prints a strip pack: one of them is wrong -> a person must look
    if (says("unit") && !says("pack") && !says("odd")) {
      return billSize === size ? { ...base, mode: "ask", why: "priceConflict" } : { ...base, mode: "asBilled", why: "priceHistory" };
    }
    // prices point both ways, or are far from both -> a person must look
    if (says("pack") && says("unit")) return { ...base, mode: "ask", why: "priceConflict" };
    if (!says("pack") && !says("unit")) return { ...base, mode: "ask", why: "priceConflict" };
    // one clear vote + one odd: trust it only if the bill's pack agrees
    if (says("pack") && billSize === size) return { ...base, mode: "convert", why: "priceHistory" };
    if (says("unit") && !billSize) return { ...base, mode: "asBilled", why: "priceHistory" };
    return { ...base, mode: "ask", why: "priceConflict" };
  }

  // No price history yet: the bill saying "10S" for a strip-of-10 medicine means it is billed per strip.
  if (billSize === size) return { ...base, mode: "convert", why: "billPack" };
  return { ...base, mode: "ask", why: "noEvidence" };
}
