// The test files that talk to a real database. Shared by run-pure-tests.cjs (skips them) and run-db-tests.cjs
// (runs only them), so the two lists can't drift.
module.exports = [
  "test-accounts-actions.cjs",
  "test-chat-rate-limit.cjs",
  "test-checkout-concurrency.cjs",
  "test-checkout-split-roundoff.cjs",
  "test-customers-plus.cjs",
  "test-device-sessions.cjs",
  "test-opening-actions.cjs",
  "test-sale-rate.cjs",
  "test-split-roundoff.cjs",
  "test-store-day-numbering.cjs",
  "test-supplier-return.cjs",
];

// QA stores a test expects to exist (made with scripts/qa/store.cjs up <name>, state in .qa/<name>.json).
// run-db-tests.cjs creates them before that test and always removes them after. The other tests make their own data.
module.exports.QA_STORES = {
  "test-accounts-actions.cjs": ["qa-c", "qa-c2"],
  "test-checkout-concurrency.cjs": ["qa-conc"],
  "test-customers-plus.cjs": ["qa-f", "qa-f2"],
};

// Production Supabase project ref. run-db-tests.cjs and .github/workflows/db-tests.yml refuse it.
module.exports.PROD_REF = "epjayksrocvcafntrqdj";
