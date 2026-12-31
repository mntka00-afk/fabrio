(() => {
  if (!document.getElementById('app')) return;

  async function collectionsView() {
  const [customerBalances, invoiceBalances, collections, accounts] = await Promise.all([
    fetchOne('v_customer_account_balances', 'customer_id,code,name,amount_due,customer_credit'),
    fetchOne('v_invoice_balances', 'invoice_id,invoice_number,invoice_date,customer_id,net_total,is_cancelled'),
    fetchOne('collections', 'id,collection_date,account_id,amount,reference,created_at,reversal_of_id'),
    fetchOne('money_accounts', 'id,name,kind,active'),
  ]);

  const debtors = customerBalances.filter((r) => Number(r.amount_due || 0) > 0);
  const unassignedOpenInvoices = invoiceBalances.filter(
    (r) => !r.customer_id && !r.is_cancelled && Number(r.net_total || 0) > 0
  );
  const unassignedOutstanding = unassignedOpenInvoices.reduce(
    (s, r) => s + Number(r.net_total || 0), 0
  );
  const totalOutstanding = debtors.reduce((s, r) => s + Number(r.amount_due || 0), 0);
  const totalCollected = collections.reduce((s, r) => s + Number(r.amount || 0), 0);
  const activeAccounts = accounts.filter((a) => a.active);

  const rows = collections
    .slice()
    .sort((a, b) => String(b.collection_date || b.created_at || '').localeCompare(String(a.collection_date || a.created_at || '')))
    .map((r) => `<tr>
      <td>${escapeHtml(r.collection_date || r.created_at?.slice(0, 10) || '—')}</td>
      <td>${escapeHtml(r.reference || '—')}</td>
      <td>${escapeHtml(accounts.find((a) => a.id === r.account_id)?.name || '—')}</td>
      <td><b>${money(r.amount)}</b></td>
      <td>${r.reversal_of_id ? '<span class="status-pill neutral">Reversal</span>' : '<span class="status-pill ok">Posted</span>'}</td>
      <td>${r.reversal_of_id
        ? '—'
        : `<button type="button" class="table-button" data-cancel-collection="${escapeHtml(r.id)}" data-cancel-label="${escapeHtml(r.reference || '')}">Reverse</button>`}</td>
    </tr>`);

  document.getElementById('view').innerHTML = `
    <div class="hero">
      <div><h2>Collections</h2><p>Money is received against the customer account as a whole, not a specific invoice. Invoices are the document of record.</p></div>
      <button class="button" data-open-customer-picker>＋ Receive from customer</button>
    </div>
    ${!activeAccounts.length ? `<div class="panel note-panel">
      <h3>No cash or bank account yet</h3>
      <p>Create a cash or bank account once. It then appears in collections, payments and expenses.</p>
      <button class="button" data-add-money-account>＋ Create cash / bank account</button>
    </div>` : ''}
    ${unassignedOpenInvoices.length ? `<div class="panel note-panel">
      <h3>Note: invoices without a customer</h3>
      <p>${qty(unassignedOpenInvoices.length)} open invoice(s) worth <b>${money(unassignedOutstanding)}</b> have no registered customer, so they do not appear on a customer account.</p>
      <button class="button secondary" data-nav="invoices">Review invoices without a customer</button>
    </div>` : ''}
    <div class="stats-grid">
      ${statCard('▣', 'Total due from customers', money(totalOutstanding), `${qty(debtors.length)} customers owing`)}
      ${statCard('✓', 'Total collected', money(totalCollected), 'posted movements')}
      ${statCard('●', 'Cash / bank accounts', qty(activeAccounts.length), 'available')}
      ${statCard('↗', 'Customers to collect from', qty(debtors.length), 'start from the account')}
    </div>
    <div class="panel">
      <div class="panel-head"><div><h3>Open customer accounts</h3><span>Collected against the account as a whole; overpayment stays as credit.</span></div></div>
      ${table(['Customer','Code','Due','In credit','Action'], debtors.map((r) => `
        <tr>
          <td><b>${escapeHtml(r.name)}</b></td>
          <td>${escapeHtml(r.code || '—')}</td>
          <td><b>${money(r.amount_due)}</b></td>
          <td>${money(r.customer_credit)}</td>
          <td><button class="button" data-open-customer-account="${escapeHtml(r.customer_id)}">Open account</button><button class="table-button" data-collect-customer="${escapeHtml(r.customer_id)}">Collect</button></td>
        </tr>`), 'No customer accounts with balances.')}
    </div>
    <div class="panel collection-panel">
      <div class="panel-head"><div><h3>Recent collections</h3><span>Every entry hits a cash or bank account.</span></div></div>
      ${table(['Date','Reference','Account','Amount','Status','Action'], rows, 'No collections yet.')}
    </div>
  `;
  bindInnerNav();
}

  window.collectionsView = collectionsView;
})();