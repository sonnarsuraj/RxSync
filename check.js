require('dotenv').config({ path: '.env' });
const { createClient } = require('@supabase/supabase-js');

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

async function check() {
  const { data, count } = await sb.from('medicines').select('id, name, store_id', { count: 'exact' }).eq('store_id', 2);
  console.log('Store 2 Medicines:', data);
  console.log('Count:', count);
}

check();
