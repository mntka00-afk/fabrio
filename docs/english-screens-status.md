# English edition — screen translation status

Measured by scanning rendered text on the live site (every leaf element inside `.view`, plus
input/select placeholders) for Arabic characters. Not a code grep: only what a user can see counts.

## Nav screens (18) — measured

| Screen | Arabic strings before | after |
| --- | --- | --- |
| Expenses | 41 | 0 |
| Opening Balances | 30 | 0 |
| Supplier Payments | 26 | 0 |
| Suppliers | 10 | 0 |
| Finished Goods (READY) | 11 | 0 |
| Factory Settings | 1 | 0 |
| Dashboard, Styles, Cutting, In Progress, Inventory, Purchases, Sales, Invoices, Collections, Accounts, Customers, Reports | 0 | 0 |

Data-layer strings that looked like UI text but come from the database were fixed in `fabrio-en`
data: `expense_categories.name` is now Rent / Electricity / Salaries / Maintenance /
Transport and shipping / Miscellaneous expenses.

## Still to measure (sub-screens, not reachable from the sidebar)

Returns, discounts and reversals, printing, customer statements, invoice edit, ready transfer,
style cost, purchase prerequisites. Their copy lives in:
`reports_v1.js`, `customer_accounts_v1.js`, `returns_v1.js`, `edit_basic_v1.js`, `reversal_v1.js`,
`supplier_returns_v1.js`, `printing_v1.js`, `discount_return_v1.js`, `purchase_prereq_v1.js`,
`purchase_details_fix_v1.js`, `invoice_edit_v1.js`, `ready_transfer_v1.js`, `model_cost_v1.js`.

Method for the next pass: open each sub-screen with the demo account, run the same DOM scan, then
translate the strings found and re-scan. Cache-bust the edited files with `?v=` in `index.html`;
GitHub Pages holds a stale copy for about a minute.

## Sub-screen pass (measured 1 Jan)

Reachable sub-screens translated to English:
- Invoice edit modal (`invoice_edit_v1.js`, 30 strings) — done.
- Customer account modal + collection form (`customer_accounts_v1.js`, 88 strings) — done; the
  collection form was also the screen with the label/control overlap, fixed by `modal_forms_v1.css`
  (published to both editions).

Translated but **not reachable from the UI** (no route, no button anywhere):
- `model_cost_v1.js` (style cost, 79 strings)
- `ready_transfer_v1.js` (finished-goods transfer, 36 strings)
Both files load in `index.html` but nothing opens them; the 18 nav routes do not include them.

Still Arabic (counts = distinct Arabic segments in the file):
- `returns_v1.js` 65 (customer returns)
- `discount_return_v1.js` 71 (discount and return document)
- `reversal_v1.js` 30 (document reversal)
- `printing_v1.js` 105 (invoice print layout and totals blocks)
- `supplier_returns_v1.js` 41 (supplier returns)

Note: `returns_v1.js` and `supplier_returns_v1.js` cover screens the owner closed by decision
(see `tests/UNWIRED_FUNCTIONS.md`); `printing_v1.js` carries the invoice print sheet and the
"خيوط" branding block, which stays Arabic by the owner's instruction.


## Final measured pass (1 Jan, QA factory "Weftmill Showroom — Screens")

All 18 nav screens scanned on the live site for visible Arabic characters and for JS errors:
**18/18 clean (0 Arabic strings, 0 alerts)**. Screenshots in the PDF sent to the parent.

Modals verified by screenshot: invoice edit, collection form, customer account, cancellation
document, A4 invoice print sheet.

Translated in this pass: account statements (39 strings), reports and decision centre (123),
factory settings (42), empty states on expenses and supplier payments.

Still open:
- 4 screens exist in code with no route/button (style cost, ready transfer, customer returns,
  discount/return document). Left untouched by instruction.
- 4 QA test factories still in `fabrio-en`; cleanup needs the Supabase management token.
- Demo account data left as-is pending the parent's decision.
