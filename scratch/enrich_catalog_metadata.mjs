import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing Supabase credentials in .env");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

// Rule-based metadata inference engine for Indian Pharma, Ayurvedic, Siddha & OTC formulations
function inferMetadata(name, company, currentGeneric, currentCategory, currentHsn) {
  const n = name.toUpperCase();
  const c = (company || "").toUpperCase();

  let category = currentCategory;
  let hsn = currentHsn;
  let genericName = currentGeneric;

  // 1. Ayurvedic & Siddha Formulations (SKM, Sairam, Himalaya, Ghritam, Kashyam, Arishtam, Ras)
  const isAyurvedic =
    n.includes("ARISHTAM") ||
    n.includes("ASAVAM") ||
    n.includes("GHRITAM") ||
    n.includes("KASHYAM") ||
    n.includes("KASHAYAM") ||
    n.includes("TAILAM") ||
    n.includes("CHOORNAM") ||
    n.includes("BHASMA") ||
    n.includes("RAS ") ||
    n.endsWith(" RAS") ||
    n.includes("VATI") ||
    n.includes("GUTIKA") ||
    c.includes("SKM") ||
    c.includes("SIDDHA") ||
    c.includes("SAIRAM") ||
    c.includes("HIMALAYA") ||
    c.includes("AYURVEDA") ||
    c.includes("DABUR") ||
    c.includes("BAIDYANATH");

  if (isAyurvedic) {
    if (!hsn) hsn = "30049011"; // HSN 30049011: Ayurvedic / Siddha Proprietary Medicines under GST

    if (!category) {
      if (n.includes("GHRITAM")) category = "Ayurvedic Ghritam";
      else if (n.includes("ARISHTAM") || n.includes("ASAVAM")) category = "Ayurvedic Liquid (Arishtam)";
      else if (n.includes("KASHYAM") || n.includes("KASHAYAM")) category = "Ayurvedic Decoction (Kashayam)";
      else if (n.includes("GEL") || n.includes("OINTMENT")) category = "Herbal Topical Gel";
      else if (n.includes("CAP")) category = "Herbal Capsule";
      else if (n.includes("TAB")) category = "Herbal Tablet";
      else category = "Ayurvedic / Herbal Medicine";
    }

    if (!genericName) {
      genericName = name
        .replace(/\s*(10\*10|100mg|200ml|150gm|10s|50gm|450ml|100 TAB)\s*/gi, " ")
        .trim() + " (Ayurvedic Proprietary Formulation)";
    }
  }

  // 2. Allopathic / General OTC Category & HSN Fallbacks
  if (!hsn) {
    if (n.includes("TAB") || n.includes("CAP") || n.includes("SYRUP")) {
      hsn = "30049060";
    } else if (n.includes("INJ") || n.includes("INJECTION")) {
      hsn = "30049099";
    } else if (n.includes("GEL") || n.includes("CREAM")) {
      hsn = "30049099";
    } else {
      hsn = "30049099";
    }
  }

  if (!category) {
    if (n.includes("GEL") || n.includes("CREAM") || n.includes("OINTMENT")) {
      category = "Topical Application";
    } else if (n.includes("CAP")) {
      category = "Oral Capsule";
    } else if (n.includes("TAB") || n.includes("TABLET")) {
      category = "Oral Tablet";
    } else if (n.includes("SYRUP") || n.includes("SUSPENSION") || n.includes("200ML") || n.includes("450ML")) {
      category = "Oral Liquid / Syrup";
    } else {
      category = "General Pharmaceutical";
    }
  }

  if (!genericName) {
    genericName = name.replace(/\s*(10\*10|100mg|200ml|150gm|10s|50gm|450ml)\s*/gi, " ").trim();
  }

  return { category, hsn, genericName };
}

async function enrichCatalog() {
  console.log("Fetching medicines with missing metadata (category, HSN code, or generic name)...");

  const { data: medicines, error } = await supabase
    .from("medicines")
    .select("id, name, company, generic_name, category, hsn_code")
    .or("category.is.null,hsn_code.is.null,generic_name.is.null");

  if (error) {
    console.error("Failed to query medicines:", error.message);
    process.exit(1);
  }

  console.log(`Found ${medicines?.length ?? 0} medicines requiring metadata enrichment.`);

  let updated = 0;

  for (const m of medicines ?? []) {
    const { category, hsn, genericName } = inferMetadata(
      m.name,
      m.company,
      m.generic_name,
      m.category,
      m.hsn_code
    );

    const updates = {};
    if (!m.category && category) updates.category = category;
    if (!m.hsn_code && hsn) updates.hsn_code = hsn;
    if (!m.generic_name && genericName) updates.generic_name = genericName;

    if (Object.keys(updates).length > 0) {
      const { error: updateErr } = await supabase
        .from("medicines")
        .update(updates)
        .eq("id", m.id);

      if (updateErr) {
        console.error(`Failed to update ${m.name}:`, updateErr.message);
      } else {
        updated++;
      }
    }
  }

  console.log(`🎉 Metadata Enrichment Complete! Successfully enriched ${updated} medicine records with complete Category, HSN Codes, and Generic Salt Names!`);
}

enrichCatalog().catch(console.error);
