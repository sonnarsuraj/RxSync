-- Prevents a TOCTOU duplicate-name race: two concurrent bulk imports (or an
-- import racing the manual add-medicine form) could each pass their own
-- pre-insert duplicate check and both insert the same medicine name, since
-- until now only barcode was protected by a unique index. Case/whitespace-
-- insensitive (matching the app-level check's normalizeText: lowercase,
-- collapse whitespace) and scoped to active rows — a deactivated medicine's
-- name doesn't block reusing that name for a new one. Deliberately NOT as
-- aggressive as the app-level heuristic, which also strips punctuation
-- ("Vitamin-D3" == "Vitamin D3") — this constraint only needs to catch the
-- literal/near-literal collisions a real race would produce (the same string,
-- processed twice), not double as the primary fuzzy-duplicate detector; being
-- looser here avoids ever hard-blocking two legitimately distinct product
-- names that happen to share punctuation-stripped alphanumerics.
create unique index medicines_store_name_key
  on medicines (store_id, lower(trim(regexp_replace(name, '\s+', ' ', 'g'))))
  where is_active;
