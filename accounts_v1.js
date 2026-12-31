(() => {
  if (!document.getElementById('app')) return;

  async function accountsView() {
  const [customerBalances, purchaseBalances, moneyBalances, expenses, suppliers, customers] = await Promise.all([
    fetchOne('v_customer_account_balances', 'customer_id,code,name,amount_due,customer_credit'),
    fetchOne('v_supplier_account_balances', 'supplier_id,payable_balance'),
    fetchOne('v_money_balances', 'account_id,name,kind,balance,active'),
    fetchOne('expenses', 'amount,cost_type'),
    fetchOne('suppliers', 'id,name'),
    fetchOne('customers', 'id,code,name,phone,address'),
  ]);

  const customerDue = customerBalances.reduce((s,r)=>s+Number(r.amount_due||0),0);
  const supplierDue = purchaseBalances.reduce((s,r)=>s+Math.max(Number(r.payable_balance||0),0),0);
  const expenseTotal = expenses.reduce((s,r)=>s+Number(r.amount||0),0);
  const cash = moneyBalances.reduce((s,r)=>s+Number(r.balance||0),0);
  const activeAccounts = moneyBalances.filter((a) => a.active);

  const accountRows = moneyBalances.map(a =>
    `<tr>
      <td><b>${escapeHtml(a.name)}</b></td>
      <td>${escapeHtml(a.kind === 'cash' ? 'Cash' : 'Bank')}</td>
      <td><b>${moneyWithSign(a.balance)}</b>${isNegativeMoney(a.balance) ? ' <span class="status-pill warning">Negative balance</span>' : ''}</td>
      <td><span class="status-pill ${a.active ? 'ok' : 'neutral'}">${a.active ? 'Active' : 'Inactive'}</span></td>
      <td><button class="table-button" data-toggle-money-account="${escapeHtml(a.account_id)}" data-next-active="${a.active ? 'false' : 'true'}">${a.active ? 'Disable' : 'Enable'}</button></td>
    </tr>`
  );

  document.getElementById('view').innerHTML = `
    <div class="hero"><div><h2>Accounts</h2><p>Customers, suppliers, cash and bank in one place, with entity balances kept separate from money accounts.</p></div></div>
    <div class="stats-grid">
      ${statCard('●','Customer balances',money(customerDue),`${qty(customers.length)} customers`)}
      ${statCard('▰','Supplier balances',money(supplierDue),`${qty(suppliers.length)} suppliers`)}
      ${statCard('▥','Expenses posted',money(expenseTotal),'from real movements')}
      ${statCard('▣','Cash & bank',moneyWithSign(cash),isNegativeMoney(cash) ? 'negative balance' : `${qty(activeAccounts.length)} active accounts`)}
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><h3>Cash and bank accounts</h3><span>Used for collections, supplier payments and expenses. Disabling keeps history.</span></div>
        <button class="button" data-add-money-account>＋ Add account</button>
      </div>
      ${table(['Account','Type','Balance','Status','Action'], accountRows, 'No cash or bank accounts yet.')}
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-head"><div><h3>Customers</h3><span>Each customer account shows invoices, payments and returns.</span></div><button class="button secondary" data-add-customer>＋ Add customer</button></div>
        ${table(['Code','Customer','Phone','Due','In credit','Account'], customers.map(c=>{
          const b = customerBalances.find(x=>x.customer_id===c.id) || {};
          const due = Number(b.amount_due||0);
          return `<tr><td><b>${escapeHtml(c.code || '—')}</b></td><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.phone || '—')}</td><td>${money(due)}</td><td>${money(b.customer_credit)}</td><td><button class="table-button" data-account-statement="${escapeHtml(c.id)}" data-account-type="customer">Open account</button>${due > 0 ? ` <button class="table-button" data-collect-customer="${escapeHtml(c.id)}">Collect</button>` : ''}</td></tr>`;
        }), 'No customers yet.')}
      </div>
      <div class="panel"><div class="panel-head"><div><h3>Suppliers</h3><span>Purchases, payments and purchase returns.</span></div><button class="button secondary" data-add-supplier>＋ Add supplier</button></div>${table(['Supplier','Phone','Account'], suppliers.map(s=>`<tr><td><b>${escapeHtml(s.name)}</b></td><td>${escapeHtml(s.phone || '—')}</td><td><button class="table-button" data-account-statement="${escapeHtml(s.id)}" data-account-type="supplier">Statement</button></td></tr>`), 'No suppliers yet.')}</div>
    </div>

    <div class="two-col">
      <div class="panel"><h3>Supplier payments</h3><p class="muted">A payment separate from the purchase, using the same active cash and bank accounts.</p><button class="button secondary" data-nav="supplier-payments">Open supplier payments</button></div>
      <div class="panel"><h3>Expenses</h3><p class="muted">Expenses post to the chosen paying account and do not enter style cost automatically.</p><button class="button secondary" data-nav="expenses">Open expenses</button></div>
    </div>
  `;

  bindInnerNav();
}

  window.accountsView = accountsView;
})();