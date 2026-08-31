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

const salts = [
  { salt: "Paracetamol", category: "Analgesic / Antipyretic", hsn: "30049060", gst: 5, dosages: ["125mg/5ml Syrup", "250mg/5ml Syrup", "500mg Tab", "650mg Tab"], brands: ["Crocin", "Dolo 650", "Calpol", "Generic PMBJP"] },
  { salt: "Ibuprofen", category: "NSAID", hsn: "30049060", gst: 5, dosages: ["200mg Tab", "400mg Tab", "600mg Tab"], brands: ["Brufen", "Ibugesic", "Generic PMBJP"] },
  { salt: "Aceclofenac", category: "NSAID", hsn: "30049060", gst: 5, dosages: ["100mg Tab", "200mg SR Tab"], brands: ["Hifenac", "Zerodol", "Generic PMBJP"] },
  { salt: "Diclofenac", category: "NSAID", hsn: "30049060", gst: 5, dosages: ["50mg Tab", "75mg SR Tab", "1% Gel"], brands: ["Voveran", "Dynapar", "Generic PMBJP"] },
  { salt: "Metformin", category: "Anti-Diabetic", hsn: "30049099", gst: 5, dosages: ["500mg SR Tab", "850mg SR Tab", "1000mg SR Tab"], brands: ["Glycomet", "Obimet", "Generic PMBJP"] },
  { salt: "Glimepiride", category: "Anti-Diabetic", hsn: "30049099", gst: 5, dosages: ["1mg Tab", "2mg Tab", "3mg Tab", "4mg Tab"], brands: ["Amaryl", "Glimisave", "Generic PMBJP"] },
  { salt: "Vildagliptin", category: "Anti-Diabetic", hsn: "30049099", gst: 5, dosages: ["50mg Tab"], brands: ["Galvus", "Zomelis", "Generic PMBJP"] },
  { salt: "Teneligliptin", category: "Anti-Diabetic", hsn: "30049099", gst: 5, dosages: ["20mg Tab"], brands: ["Tenepure", "Zita Plus", "Generic PMBJP"] },
  { salt: "Dapagliflozin", category: "Anti-Diabetic", hsn: "30049099", gst: 5, dosages: ["5mg Tab", "10mg Tab"], brands: ["Forxiga", "Dapanorm", "Generic PMBJP"] },
  { salt: "Telmisartan", category: "Anti-Hypertensive", hsn: "30049099", gst: 5, dosages: ["20mg Tab", "40mg Tab", "80mg Tab"], brands: ["Telma", "Telmikind", "Generic PMBJP"] },
  { salt: "Amlodipine", category: "Anti-Hypertensive", hsn: "30049099", gst: 5, dosages: ["2.5mg Tab", "5mg Tab", "10mg Tab"], brands: ["Stamlo", "Amlokind", "Generic PMBJP"] },
  { salt: "Losartan", category: "Anti-Hypertensive", hsn: "30049099", gst: 5, dosages: ["25mg Tab", "50mg Tab"], brands: ["Zaart", "Covance", "Generic PMBJP"] },
  { salt: "Atorvastatin", category: "Statin / Lipid Lowering", hsn: "30049099", gst: 5, dosages: ["10mg Tab", "20mg Tab", "40mg Tab"], brands: ["Atorva", "Lipivas", "Generic PMBJP"] },
  { salt: "Rosuvastatin", category: "Statin / Lipid Lowering", hsn: "30049099", gst: 5, dosages: ["5mg Tab", "10mg Tab", "20mg Tab"], brands: ["Rosuvas", "Crestor", "Generic PMBJP"] },
  { salt: "Azithromycin", category: "Macrolide Antibiotic", hsn: "30042099", gst: 5, dosages: ["250mg Tab", "500mg Tab", "200mg/5ml Suspension"], brands: ["Azithral", "Azee", "Generic PMBJP"] },
  { salt: "Amoxicillin", category: "Penicillin Antibiotic", hsn: "30041010", gst: 5, dosages: ["250mg Cap", "500mg Cap"], brands: ["Mox", "Novamox", "Generic PMBJP"] },
  { salt: "Amoxicillin + Clavulanic Acid", category: "Beta-Lactamase Antibiotic", hsn: "30041010", gst: 5, dosages: ["375mg Tab", "625mg Tab", "228.5mg/5ml Dry Syrup"], brands: ["Augmentin", "Moxikind-CV", "Generic PMBJP"] },
  { salt: "Ciprofloxacin", category: "Fluoroquinolone Antibiotic", hsn: "30042099", gst: 5, dosages: ["250mg Tab", "500mg Tab"], brands: ["Ciplox", "Cifran", "Generic PMBJP"] },
  { salt: "Ofloxacin", category: "Fluoroquinolone Antibiotic", hsn: "30042099", gst: 5, dosages: ["200mg Tab", "400mg Tab"], brands: ["Oflox", "Zanocin", "Generic PMBJP"] },
  { salt: "Cefixime", category: "Cephalosporin Antibiotic", hsn: "30042099", gst: 5, dosages: ["100mg Tab", "200mg Tab", "50mg/5ml Syrup"], brands: ["Taxim-O", "Zifi", "Generic PMBJP"] },
  { salt: "Cefuroxime", category: "Cephalosporin Antibiotic", hsn: "30042099", gst: 5, dosages: ["250mg Tab", "500mg Tab"], brands: ["Ceftum", "Forcef", "Generic PMBJP"] },
  { salt: "Pantoprazole", category: "Proton Pump Inhibitor", hsn: "30049099", gst: 5, dosages: ["20mg Tab", "40mg Tab"], brands: ["Pan-40", "Pantocid", "Generic PMBJP"] },
  { salt: "Rabeprazole", category: "Proton Pump Inhibitor", hsn: "30049099", gst: 5, dosages: ["20mg Tab"], brands: ["Rabeloc", "Razo", "Generic PMBJP"] },
  { salt: "Omeprazole", category: "Proton Pump Inhibitor", hsn: "30049099", gst: 5, dosages: ["20mg Cap"], brands: ["Omez", "Omecip", "Generic PMBJP"] },
  { salt: "Cetirizine", category: "Antihistamine", hsn: "30049099", gst: 5, dosages: ["5mg Tab", "10mg Tab", "5mg/5ml Syrup"], brands: ["Cetzine", "Okacet", "Generic PMBJP"] },
  { salt: "Levocetirizine", category: "Antihistamine", hsn: "30049099", gst: 5, dosages: ["5mg Tab"], brands: ["Lecope", "Levocet", "Generic PMBJP"] },
  { salt: "Montelukast + Levocetirizine", category: "Anti-Asthmatic", hsn: "30049099", gst: 5, dosages: ["10mg + 5mg Tab"], brands: ["Montek-LC", "Monticope", "Generic PMBJP"] },
  { salt: "Calcium + Vitamin D3", category: "Nutritional Supplement", hsn: "30045090", gst: 5, dosages: ["500mg + 250IU Tab"], brands: ["Shelcal 500", "Cipcal 500", "Generic PMBJP"] },
  { salt: "Vitamin D3 (Cholecalciferol)", category: "Vitamin Supplement", hsn: "30045090", gst: 5, dosages: ["60000 IU Cap", "60000 IU Sachet"], brands: ["Calcirol", "Uprise-D3", "Generic PMBJP"] },
  { salt: "Vitamin E", category: "Vitamin Supplement", hsn: "30045090", gst: 5, dosages: ["200mg Cap", "400mg Cap", "600mg Cap"], brands: ["Evion 400", "Generic PMBJP"] },
];

async function seedBulk() {
  console.log("Generating Indian Generic Master SKUs dataset...");

  const { data: stores } = await supabase.from("stores").select("id").limit(1);
  const targetStoreId = stores?.[0]?.id ?? null;

  const rowsToInsert = [];

  for (const item of salts) {
    for (const dosage of item.dosages) {
      for (const brand of item.brands) {
        const fullName = `${brand} ${dosage}`;
        rowsToInsert.push({
          store_id: targetStoreId,
          name: fullName,
          generic_name: `${item.salt} ${dosage}`,
          company: brand.startsWith("Generic") ? "PMBJP Jan Aushadhi India" : `${brand} Pharma`,
          category: item.category,
          hsn_code: item.hsn,
          gst_percent: item.gst,
          pack_size: dosage.includes("Syrup") || dosage.includes("Gel") || dosage.includes("Suspension") ? 1 : 10,
          unit_label: dosage.includes("Syrup") || dosage.includes("Gel") || dosage.includes("Suspension") ? "bottle" : "strip",
          selling_price: Math.floor(Math.random() * 150) + 15,
          reorder_level: 10,
          prescription_required: item.category.toLowerCase().includes("antibiotic") || item.category.toLowerCase().includes("diabetic") || item.category.toLowerCase().includes("hypertensive"),
          is_active: true,
        });
      }
    }
  }

  console.log(`Generated ${rowsToInsert.length} Indian Master SKU records. Seeding...`);

  let inserted = 0;
  let skipped = 0;

  for (const row of rowsToInsert) {
    let query = supabase.from("medicines").select("id").eq("name", row.name);
    if (targetStoreId) query = query.eq("store_id", targetStoreId);
    const { data: existing } = await query;

    if (existing && existing.length > 0) {
      skipped++;
      continue;
    }

    const { error } = await supabase.from("medicines").insert(row);
    if (error) {
      console.error(`Failed ${row.name}:`, error.message);
    } else {
      inserted++;
    }
  }

  console.log(`🎉 Master Catalog Seeded! Successfully Inserted: ${inserted}, Skipped (Duplicates): ${skipped}`);
}

seedBulk().catch(console.error);
