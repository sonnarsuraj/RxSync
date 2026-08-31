import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function testQuery() {
  console.log("=== Testing Audit Logs Query ===");

  const { data, error } = await supabase
    .from("audit_logs")
    .select(`
      id,
      created_at,
      action,
      actor_id,
      store_id,
      target_id,
      ip_address,
      details,
      stores (name)
    `)
    .limit(5);

  if (error) {
    console.error("Query Error:", error);
  } else {
    console.log("Query Success! Returned", data.length, "rows.");
    console.log("Sample:", JSON.stringify(data[0], null, 2));
  }
}

testQuery();
