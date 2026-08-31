import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function testFixedQuery() {
  console.log("=== Testing Fixed Audit Logs Query ===");

  const { data: logsData, error } = await supabase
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
    return;
  }

  const actorIds = Array.from(new Set(logsData.map((l) => l.actor_id).filter(Boolean)));
  const profileMap = new Map();

  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", actorIds);

    if (profiles) {
      for (const p of profiles) {
        profileMap.set(p.id, p);
      }
    }
  }

  console.log("Query Success! Returned", logsData.length, "audit logs and", profileMap.size, "actor profiles.");
}

testFixedQuery();
