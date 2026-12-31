# English edition — database message layer

The Arabic edition raises user-facing errors from inside the database (PL/pgSQL `RAISE EXCEPTION`)
and builds document labels in two statement views. This note records the English conversion.

## What was converted (English project only)

| Layer | Count before | After |
| --- | --- | --- |
| Functions containing Arabic | 28 (40 public + 11 private total, unchanged) | 0 |
| Distinct Arabic string literals | 152 (191 occurrences) | 0 |
| Views with Arabic labels | 2 (`v_customer_account_statement`, `v_supplier_account_statement`) | 0 |

Method: `pg_get_functiondef` per function, literal-by-literal replacement with the same number of
`%` placeholders, applied with `CREATE OR REPLACE FUNCTION` (signatures, security, `search_path`
and grants untouched). Views replaced with `CREATE OR REPLACE VIEW` using the same definitions.

## Proof

- `select public.set_master_active('customer','00000000-0000-0000-0000-000000000000',false)`
  returns `P0001: The user is not a member of any factory.`
- `v_customer_account_statement.event_label` now reads `Sale invoice`.
- Screens re-captured after the change (dashboard, cutting, inventory) render normally, so the
  RPCs the UI calls still work.

## Notes

- `create_first_factory` seeds default expense categories; those are now English
  (`Rent`, `Salaries`, `Electricity`, `Maintenance`, `Transport and shipping`,
  `Miscellaneous expenses`) for factories created from now on. Existing demo data unchanged.
- No application code matches on error message text, so translated messages cannot break UI logic.

## Demo data corrections (English demo factory)

- Removed two duplicate supplier rows created by two seed scripts (`Harbor Textiles Ltd`,
  `Northside Trims Co` each existed twice). Both removed rows had zero purchase invoices,
  payments, returns and opening balances, so nothing was orphaned. Supplier count is now 2.
- `Main Cash` was -5,880.00 because the five demo expenses were paid from cash with no opening
  float. Recorded a 25,000 cash opening balance (2026-10-01) through `post_opening_balance`, so
  Main Cash is 19,120.00. Business Bank unchanged at 2,286.80.
