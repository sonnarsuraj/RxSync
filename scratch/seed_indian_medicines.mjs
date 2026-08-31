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

// Curated list of top Indian Generic Medicines (PMBJP Jan Aushadhi & NLEM Essential Medicines List)
// with standard GST slabs (5%), HSN codes (3004), generic salt compositions, and pack size metadata.
const indianMedicinesSeed = [
  // Pain, Fever & Inflammation
  { name: "Paracetamol 650mg Tab", generic_name: "Paracetamol 650mg", company: "Generic PMBJP / NLEM", category: "Analgesic / Antipyretic", hsn_code: "30049060", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 18.00 },
  { name: "Paracetamol 500mg Tab", generic_name: "Paracetamol 500mg", company: "Generic PMBJP / NLEM", category: "Analgesic / Antipyretic", hsn_code: "30049060", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 12.00 },
  { name: "Ibuprofen 400mg Tab", generic_name: "Ibuprofen 400mg", company: "Generic PMBJP / NLEM", category: "NSAID", hsn_code: "30049060", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 15.00 },
  { name: "Combiflam Tab (Ibuprofen + Paracetamol)", generic_name: "Ibuprofen 400mg + Paracetamol 325mg", company: "Sanofi India Ltd", category: "Analgesic / Antipyretic", hsn_code: "30049060", gst_percent: 5, pack_size: 20, unit_label: "strip", selling_price: 45.00 },
  { name: "Aceclofenac 100mg + Paracetamol 325mg Tab", generic_name: "Aceclofenac 100mg + Paracetamol 325mg", company: "Generic PMBJP", category: "Analgesic / Anti-inflammatory", hsn_code: "30049060", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 24.00 },
  { name: "ZeroDol-SP Tab (Aceclofenac + Paracetamol + Serratiopeptidase)", generic_name: "Aceclofenac 100mg + Paracetamol 325mg + Serratiopeptidase 15mg", company: "Ipca Laboratories Ltd", category: "Anti-inflammatory", hsn_code: "30049060", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 115.00 },
  { name: "Diclofenac Sodium 50mg Tab", generic_name: "Diclofenac Sodium 50mg", company: "Generic PMBJP", category: "NSAID", hsn_code: "30049060", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 10.00 },
  { name: "Mefenamic Acid 500mg + Dicyclomine 20mg Tab (Meftal-Spas)", generic_name: "Mefenamic Acid 500mg + Dicyclomine HCl 20mg", company: "Blue Cross Laboratories", category: "Antispasmodic", hsn_code: "30049060", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 48.00 },

  // Diabetes & Endocrine
  { name: "Metformin 500mg SR Tab", generic_name: "Metformin Sustained Release 500mg", company: "Generic PMBJP / NLEM", category: "Anti-Diabetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 16.00 },
  { name: "Metformin 850mg SR Tab", generic_name: "Metformin Sustained Release 850mg", company: "Generic PMBJP", category: "Anti-Diabetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 22.00 },
  { name: "Metformin 1000mg SR Tab", generic_name: "Metformin Sustained Release 1000mg", company: "Generic PMBJP", category: "Anti-Diabetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 28.00 },
  { name: "Glimepiride 1mg Tab", generic_name: "Glimepiride 1mg", company: "Generic PMBJP", category: "Anti-Diabetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 12.00 },
  { name: "Glimepiride 2mg Tab", generic_name: "Glimepiride 2mg", company: "Generic PMBJP", category: "Anti-Diabetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 18.00 },
  { name: "Glimepiride 2mg + Metformin 500mg SR Tab (Glycomet-GP 2)", generic_name: "Glimepiride 2mg + Metformin SR 500mg", company: "USV Ltd", category: "Anti-Diabetic", hsn_code: "30049099", gst_percent: 5, pack_size: 15, unit_label: "strip", selling_price: 110.00 },
  { name: "Vildagliptin 50mg Tab", generic_name: "Vildagliptin 50mg", company: "Generic PMBJP", category: "Anti-Diabetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 65.00 },
  { name: "Teneligliptin 20mg Tab", generic_name: "Teneligliptin 20mg", company: "Generic PMBJP", category: "Anti-Diabetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 55.00 },

  // Cardiovascular, Blood Pressure & Cholesterol
  { name: "Telmisartan 40mg Tab", generic_name: "Telmisartan 40mg", company: "Generic PMBJP / NLEM", category: "Anti-Hypertensive", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 24.00 },
  { name: "Telmisartan 80mg Tab", generic_name: "Telmisartan 80mg", company: "Generic PMBJP", category: "Anti-Hypertensive", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 42.00 },
  { name: "Telmisartan 40mg + Amlodipine 5mg Tab (Telmikind-AM)", generic_name: "Telmisartan 40mg + Amlodipine 5mg", company: "Mankind Pharma", category: "Anti-Hypertensive", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 68.00 },
  { name: "Amlodipine 5mg Tab", generic_name: "Amlodipine Besylate 5mg", company: "Generic PMBJP / NLEM", category: "Anti-Hypertensive", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 8.00 },
  { name: "Atenolol 50mg Tab", generic_name: "Atenolol 50mg", company: "Generic PMBJP / NLEM", category: "Beta Blocker", hsn_code: "30049099", gst_percent: 5, pack_size: 14, unit_label: "strip", selling_price: 14.00 },
  { name: "Atorvastatin 10mg Tab", generic_name: "Atorvastatin 10mg", company: "Generic PMBJP / NLEM", category: "Lipid Lowering / Statin", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 28.00 },
  { name: "Atorvastatin 20mg Tab", generic_name: "Atorvastatin 20mg", company: "Generic PMBJP", category: "Lipid Lowering / Statin", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 48.00 },
  { name: "Rosuvastatin 10mg Tab", generic_name: "Rosuvastatin 10mg", company: "Generic PMBJP", category: "Lipid Lowering / Statin", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 52.00 },
  { name: "Clopidogrel 75mg Tab", generic_name: "Clopidogrel 75mg", company: "Generic PMBJP / NLEM", category: "Anti-Platelet", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 36.00 },

  // Antibiotics & Anti-Infectives
  { name: "Azithromycin 500mg Tab", generic_name: "Azithromycin 500mg", company: "Generic PMBJP / NLEM", category: "Macrolide Antibiotic", hsn_code: "30042099", gst_percent: 5, pack_size: 3, unit_label: "strip", selling_price: 32.00 },
  { name: "Azithromycin 250mg Tab", generic_name: "Azithromycin 250mg", company: "Generic PMBJP", category: "Macrolide Antibiotic", hsn_code: "30042099", gst_percent: 5, pack_size: 6, unit_label: "strip", selling_price: 34.00 },
  { name: "Amoxicillin 500mg Cap", generic_name: "Amoxicillin Trihydrate 500mg", company: "Generic PMBJP / NLEM", category: "Penicillin Antibiotic", hsn_code: "30041010", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 45.00 },
  { name: "Amoxicillin 500mg + Clavulanic Acid 125mg Tab (Moxikind-CV 625)", generic_name: "Amoxicillin 500mg + Potassium Clavulanate 125mg", company: "Mankind Pharma", category: "Beta-lactamase Inhibitor Antibiotic", hsn_code: "30041010", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 185.00 },
  { name: "Ciprofloxacin 500mg Tab", generic_name: "Ciprofloxacin 500mg", company: "Generic PMBJP / NLEM", category: "Fluoroquinolone Antibiotic", hsn_code: "30042099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 28.00 },
  { name: "Ofloxacin 200mg Tab", generic_name: "Ofloxacin 200mg", company: "Generic PMBJP", category: "Fluoroquinolone Antibiotic", hsn_code: "30042099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 32.00 },
  { name: "Ofloxacin 200mg + Ornidazole 500mg Tab (O2)", generic_name: "Ofloxacin 200mg + Ornidazole 500mg", company: "Medley Pharmaceuticals", category: "Anti-Diarrheal Antibiotic", hsn_code: "30042099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 95.00 },
  { name: "Cefixime 200mg Tab (Taxim-O 200)", generic_name: "Cefixime 200mg", company: "Alkem Laboratories", category: "Cephalosporin Antibiotic", hsn_code: "30042099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 105.00 },
  { name: "Cefuroxime Axetil 500mg Tab", generic_name: "Cefuroxime Axetil 500mg", company: "Generic PMBJP", category: "Cephalosporin Antibiotic", hsn_code: "30042099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 190.00 },
  { name: "Metronidazole 400mg Tab (Flagyl)", generic_name: "Metronidazole 400mg", company: "Abbott India Ltd", category: "Anti-Amebic / Antiprotozoal", hsn_code: "30049099", gst_percent: 5, pack_size: 15, unit_label: "strip", selling_price: 22.00 },

  // Gastrointestinal, Antacids & Anti-Emetics
  { name: "Pantoprazole 40mg Tab (Pan-40)", generic_name: "Pantoprazole Sodium 40mg", company: "Alkem Laboratories", category: "Proton Pump Inhibitor (PPI)", hsn_code: "30049099", gst_percent: 5, pack_size: 15, unit_label: "strip", selling_price: 135.00 },
  { name: "Pantoprazole 40mg + Domperidone 30mg SR Cap (Pan-D)", generic_name: "Pantoprazole 40mg + Domperidone 30mg SR", company: "Alkem Laboratories", category: "Antacid & Antiemetic", hsn_code: "30049099", gst_percent: 5, pack_size: 15, unit_label: "strip", selling_price: 198.00 },
  { name: "Rabeprazole 20mg + Domperidone 30mg SR Cap (Rabeloc-RD)", generic_name: "Rabeprazole Sodium 20mg + Domperidone 30mg SR", company: "Cadila Pharmaceuticals", category: "Antacid & Antiemetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 125.00 },
  { name: "Omeprazole 20mg Cap (Omez 20)", generic_name: "Omeprazole 20mg", company: "Dr. Reddy's Laboratories", category: "Proton Pump Inhibitor (PPI)", hsn_code: "30049099", gst_percent: 5, pack_size: 20, unit_label: "strip", selling_price: 65.00 },
  { name: "Ranitidine 150mg Tab (Aciloc 150)", generic_name: "Ranitidine HCl 150mg", company: "Cadila Pharmaceuticals", category: "H2 Blocker Antacid", hsn_code: "30049099", gst_percent: 5, pack_size: 30, unit_label: "strip", selling_price: 42.00 },
  { name: "Ondansetron 4mg MD Tab (VomiErrorKind / Emeset)", generic_name: "Ondansetron Orally Disintegrating 4mg", company: "Cipla Ltd", category: "Antiemetic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 48.00 },
  { name: "Loperamide 2mg Cap", generic_name: "Loperamide HCl 2mg", company: "Generic PMBJP", category: "Anti-Diarrheal", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 8.00 },

  // Allergy, Cold & Respiratory
  { name: "Cetirizine 10mg Tab (Cetzine)", generic_name: "Cetirizine Dihydrochloride 10mg", company: "Dr. Reddy's Laboratories", category: "Anti-Allergic / Antihistamine", hsn_code: "30049099", gst_percent: 5, pack_size: 15, unit_label: "strip", selling_price: 24.00 },
  { name: "Levocetirizine 5mg Tab", generic_name: "Levocetirizine Dihydrochloride 5mg", company: "Generic PMBJP", category: "Anti-Allergic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 18.00 },
  { name: "Montelukast 10mg + Levocetirizine 5mg Tab (Monticope / Montek-LC)", generic_name: "Montelukast 10mg + Levocetirizine 5mg", company: "Mankind Pharma", category: "Anti-Asthmatic / Anti-Allergic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 145.00 },
  { name: "Fexofenadine 120mg Tab (Allegra 120)", generic_name: "Fexofenadine HCl 120mg", company: "Sanofi India Ltd", category: "Anti-Allergic", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 165.00 },
  { name: "Ambroxol 30mg + Guaiphenesin 50mg + Terbutaline 1.25mg Syrup (Ascoril-LS)", generic_name: "Ambroxol + Guaiphenesin + Terbutaline Expectroant", company: "Glenmark Pharmaceuticals", category: "Cough Syrup", hsn_code: "30049099", gst_percent: 5, pack_size: 1, unit_label: "bottle", selling_price: 118.00 },

  // Vitamins, Minerals & Supplements
  { name: "Calcium Carbonate 500mg + Vitamin D3 250IU Tab (Shelcal 500)", generic_name: "Elemental Calcium 500mg + Vitamin D3 250IU", company: "Torrent Pharmaceuticals", category: "Calcium Supplement", hsn_code: "30045090", gst_percent: 5, pack_size: 15, unit_label: "strip", selling_price: 132.00 },
  { name: "Cholecalciferol (Vitamin D3) 60,000 IU Cap (Evion D3 / Calcirol)", generic_name: "Cholecalciferol 60000 IU", company: "Cadila Healthcare", category: "Vitamin D Supplement", hsn_code: "30045090", gst_percent: 5, pack_size: 4, unit_label: "strip", selling_price: 120.00 },
  { name: "Evion 400mg Cap (Vitamin E)", generic_name: "Tocopheryl Acetate (Vitamin E) 400mg", company: "Procter & Gamble Hygiene", category: "Vitamin E Supplement", hsn_code: "30045090", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 38.00 },
  { name: "Methylcobalamin 1500mcg + Alpha Lipoic Acid Cap (Nurokind-LC)", generic_name: "Methylcobalamin 1500mcg + ALA + Pyridoxine + Folic Acid", company: "Mankind Pharma", category: "Multivitamin & Neurotropic", hsn_code: "30045090", gst_percent: 5, pack_size: 15, unit_label: "strip", selling_price: 215.00 },
  { name: "Ferrous Ascorbate + Folic Acid + Zinc Tab (Orofer XT)", generic_name: "Ferrous Ascorbate eq to Elemental Iron 100mg + Folic Acid 1.5mg", company: "Emcure Pharmaceuticals", category: "Iron & Folic Acid Supplement", hsn_code: "30045090", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 175.00 },
  { name: "B-Complex + Vitamin C Cap (Becosules)", generic_name: "B-Complex Forte with Vitamin C", company: "Pfizer Ltd", category: "B-Complex Supplement", hsn_code: "30045090", gst_percent: 5, pack_size: 20, unit_label: "strip", selling_price: 52.00 },

  // Dermatology, Antifungal & Topical
  { name: "Itraconazole 100mg Cap (Canditral 100)", generic_name: "Itraconazole 100mg", company: "Glenmark Pharmaceuticals", category: "Antifungal", hsn_code: "30049099", gst_percent: 5, pack_size: 10, unit_label: "strip", selling_price: 168.00 },
  { name: "Fluconazole 150mg Tab (Forcan 150)", generic_name: "Fluconazole 150mg", company: "Cipla Ltd", category: "Antifungal", hsn_code: "30049099", gst_percent: 5, pack_size: 1, unit_label: "strip", selling_price: 14.00 },
  { name: "Clobetasol Propionate 0.05% Cream 20g", generic_name: "Clobetasol Propionate 0.05% Cream", company: "Generic PMBJP", category: "Topical Steroid", hsn_code: "30049099", gst_percent: 5, pack_size: 1, unit_label: "tube", selling_price: 28.00 },
];

async function seed() {
  console.log(`Starting Indian Generic Medicine seed dataset loading (${indianMedicinesSeed.length} top NLEM/PMBJP medicines)...`);

  // Fetch the first store ID to attach seed items, or seed globally
  const { data: stores } = await supabase.from("stores").select("id").limit(1);
  const targetStoreId = stores?.[0]?.id ?? null;

  let inserted = 0;
  let skipped = 0;

  for (const item of indianMedicinesSeed) {
    // Check if medicine with this name already exists in target store
    let query = supabase.from("medicines").select("id").eq("name", item.name);
    if (targetStoreId) {
      query = query.eq("store_id", targetStoreId);
    }
    const { data: existing } = await query;

    if (existing && existing.length > 0) {
      skipped++;
      continue;
    }

    const { error } = await supabase.from("medicines").insert({
      store_id: targetStoreId,
      name: item.name,
      generic_name: item.generic_name,
      company: item.company,
      category: item.category,
      hsn_code: item.hsn_code,
      gst_percent: item.gst_percent,
      pack_size: item.pack_size,
      unit_label: item.unit_label,
      selling_price: item.selling_price,
      reorder_level: 10,
      prescription_required: item.category.toLowerCase().includes("antibiotic") || item.category.toLowerCase().includes("diabetic"),
      is_active: true,
    });

    if (error) {
      console.error(`Failed to insert ${item.name}:`, error.message);
    } else {
      inserted++;
    }
  }

  console.log(`✅ Seeding Complete! Inserted: ${inserted}, Skipped (Already Existed): ${skipped}`);
}

seed().catch(console.error);
