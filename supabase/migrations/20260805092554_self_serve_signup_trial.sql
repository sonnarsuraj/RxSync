-- Self-serve signup (public /signup, not admin-provisioned) gives a
-- time-boxed trial rather than immediate 'active' status. Null means "no
-- trial constraint" — every existing/admin-created store stays unaffected;
-- the dashboard layout only enforces this when subscription_status='trial'.
alter table stores add column trial_ends_at timestamptz;

comment on column stores.trial_ends_at is
  'Set for self-serve signups (subscription_status=''trial''): trial expiry. Null for admin-provisioned stores, which aren''t trial-gated.';
