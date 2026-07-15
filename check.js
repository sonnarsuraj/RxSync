require('dotenv').config({ path: '.env' });
const { createClient } = require('@supabase/supabase-js');

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

async function check() {
  const { data, error } = await sb.from('customer_credit_transactions').select('*').limit(1);
  console.log('Transactions:', JSON.stringify(data, null, 2));
}

check();
