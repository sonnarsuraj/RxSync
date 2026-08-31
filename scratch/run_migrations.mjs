import pkg from "pg";
const { Client } = pkg;
import fs from "fs";
import path from "path";

const connectionString = "postgresql://postgres.epjayksrocvcafntrqdj:surajSonnar%40777@aws-0-ap-southeast-2.pooler.supabase.com:5432/postgres";

async function main() {
  const client = new Client({ connectionString });
  console.log("Connecting to Supabase Database...");
  await client.connect();

  const migrationsToRun = [
    "20260831130000_security_audit_and_rate_limiting.sql",
    "20260831140000_add_prescribing_doctor.sql",
    "20260831150000_pass_doctor_fields_through_create_sale.sql",
  ];

  for (const fileName of migrationsToRun) {
    const filePath = path.join("supabase", "migrations", fileName);
    console.log(`\nExecuting migration: ${fileName}...`);
    const sql = fs.readFileSync(filePath, "utf8");
    try {
      await client.query(sql);
      console.log(`✓ Migration ${fileName} applied successfully.`);
    } catch (err) {
      console.error(`✕ Error executing ${fileName}:`, err.message);
    }
  }

  await client.end();
  console.log("\nAll migrations processed!");
}

main().catch((err) => {
  console.error("Migration runner failed:", err);
  process.exit(1);
});
