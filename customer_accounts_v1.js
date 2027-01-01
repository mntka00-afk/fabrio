(() => {
  function c() {
    if (window.__masna3iClient) return window.__masna3iClient;
    const createClient = window.supabase?.createClient;
    if (!createClient) return null;
    window.__masna3iClient = createClient(
      'https://cdocbsrotkkhexmnpkqe.supabase.co',
      'sb_publishable_ocu_lJDJPVuF3Lh3yVXY3g_0_T8PD1y',
    );
    return window.__masna3iClient;
  }
  if (!c()) return;

  const escapeHtml = (v) => String(v ?? '').replace(/[&<>'"]/g, (x) => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&#34;' }[x]));
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (x) => ({
    '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&#34;'
  }[x]));
  const money = (v) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v || 0)) + ' $';
  const qty = (v) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(v || 0));
  const today = () => new Date().toISOString().slice(0, 10);
  const kindLabel = (k) => k === 'cash' ? 'Cash' : k === 'bank' ? 'Bank' : k || '—';
  // Balance in plain words: who owes and who is owed
  const balanceSentence = (balance) => {
    const net = Number(balance?.net_balance || 0);
    const amount = money(Math.abs(net));
    if (Math.abs(net) < 0.005) return 'Account fully settled — nothing outstanding';
    return net < 0 ? `Balance ${amount} in the customer favour` : `Balance ${amount} owed`;
  };

  async function openMoneyAccountModal(onCreated) {
    document.getElementById('moneyAccountModal')?.remove();
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.id = 'moneyAccountModal';
    modal.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="moneyAccountTitle">
        <div class="modal-head">
          <div><span class="eyebrow">Money accounts</span><h3 id="moneyAccountTitle">Add cash / bank account</h3><span>An account starts at zero; opening balances have their own path.</span></div>
          <button type="button" class="modal-close" data-close-money-account>×</button>
        </div>
        <form id="moneyAccountForm" class="stack-form">
          <label>Account name<input id="moneyAccountName" required maxlength="120" placeholder="e.g. Factory cash" /></label>
          <label>Type<select id="moneyAccountKind" required><option value="cash">Cash</option><option value="bank">Bank</option></select></label>
          <div id="moneyAccountStatus" class="modal-status"></div>
          <div class="modal-actions">
            <button type="button" class="button secondary" data-close-money-account>Cancel</button>
            <button type="submit" class="button" id="saveMoneyAccount">Save account</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll('[data-close-money-account]').forEach((b) => b.onclick = close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

    modal.querySelector('#moneyAccountForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const submit = modal.querySelector('#saveMoneyAccount');
      const status = modal.querySelector('#moneyAccountStatus');
      const name = modal.querySelector('#moneyAccountName').value.trim();
      const kind = modal.querySelector('#moneyAccountKind').value;
      if (!name) return;
      submit.disabled = true;
      status.className = 'modal-status info';
      status.textContent = 'Creating the account…';
      try {
        const { data, error } = await c().from('money_accounts')
          .insert({ name, kind, active: true })
          .select('id,name,kind,active')
          .single();
        if (error) throw error;
        status.className = 'modal-status success';
        status.textContent = 'The account was created and activated.';
        await new Promise((resolve) => setTimeout(resolve, 220));
        close();
        onCreated?.(data);
        window.renderRoute?.(true);
      } catch (err) {
        status.className = 'modal-status error';
        status.textContent = 'Could not create the account: ' + err.message;
        submit.disabled = false;
      }
    });
  }

  async function openCustomerAccount(customerId, autoCollect = false) {
    document.getElementById('customerAccountModal')?.remove();
    const supabase = c();
    if (!supabase) return;

    const [
      { data: customers, error: customerError },
      { data: balances, error: balanceError },
      { data: invoiceBalances, error: invoiceError },
      { data: statement, error: statementError },
      { data: accounts, error: accountsError },
    ] = await Promise.all([
      supabase.from('customers').select('id,code,name,phone,address,notes').eq('id', customerId).limit(1),
      supabase.from('v_customer_account_balances').select('*').eq('customer_id', customerId).limit(1),
      supabase.from('v_invoice_balances').select('invoice_id,invoice_number,invoice_date,customer_id,invoice_total,net_total,is_cancelled,sale_kind').eq('customer_id', customerId).order('invoice_date', { ascending: true }),
      supabase.from('v_customer_account_statement').select('event_date,event_type,event_label,reference,notes,debit_amount,credit_amount,running_balance').eq('customer_id', customerId).order('event_date', { ascending: true }),
      supabase.from('money_accounts').select('id,name,kind,active').order('name'),
    ]);

    if (customerError || balanceError || invoiceError || statementError || accountsError) {
      const err = customerError || balanceError || invoiceError || statementError || accountsError;
      alert('Could not load the customer account: ' + err.message);
      return;
    }

    const customer = customers?.[0];
    if (!customer) return;
    const balance = balances?.[0] || {};
    const invoices = invoiceBalances || [];
    const openInvoices = invoices.filter((x) => !x.is_cancelled && Number(x.net_total || 0) > 0);
    const activeAccounts = (accounts || []).filter((x) => x.active);

    const modal = document.createElement('div');
    modal.id = 'customerAccountModal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" style="max-width:1280px">
        <div class="modal-head">
          <div>
            <span class="eyebrow">Customer account</span>
            <h3>${esc(customer.name)} ${customer.code ? '— ' + esc(customer.code) : ''}</h3>
            <span>${esc(customer.phone || customer.address || 'Customer account, invoices and money movements')}</span>
          </div>
          <div class="modal-actions">
            <button type="button" class="button" id="customerAccountCollect">＋ Receive from customer</button>
            <button type="button" class="modal-close" id="closeCustomerAccount">×</button>
          </div>
        </div>

        <div class="stats-grid three" style="margin-bottom:6px">
          <div class="stat-card"><div><span>Billed to customer</span><strong>${money(balance.billed_sales)}</strong><small>${qty(invoices.filter((i) => !i.is_cancelled).length)} invoice</small></div></div>
          <div class="stat-card"><div><span>Customer paid</span><strong>${money(balance.collected)}</strong><small>all recorded collections</small></div></div>
          <div class="stat-card"><div><span>Balance</span><strong>${money(Math.abs(Number(balance.net_balance || 0)))}</strong><small>${Number(balance.net_balance || 0) < -0.004 ? 'in the customer favour' : Number(balance.net_balance || 0) > 0.004 ? 'owed' : 'fully settled'}</small></div></div>
        </div>

        <div class="panel note-panel" style="margin:0 0 14px"><b>${escapeHtml(balanceSentence(balance))}</b></div>

        <div id="customerCollectionPane" style="display:none;margin-bottom:14px"></div>

        <div class="panel" style="margin-bottom:14px">
          <div class="panel-head">
            <div><h3>Invoices</h3><span>Invoices are documents for review. The balance and collections are on the customer account as a whole.</span></div>
          </div>
          <div id="customerInvoices"></div>
        </div>

        <div class="panel">
          <div class="panel-head"><div><h3>Statement</h3><span>Debit (invoices) / credit (collections) / balance — in date order.</span></div></div>
          <div id="customerStatement"></div>
        </div>
      </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelector('#closeCustomerAccount').onclick = close;
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

    const invoiceRows = invoices.map((r) => `
      <tr>
        <td><b>${esc(r.invoice_number)}</b></td>
        <td>${esc(r.invoice_date || '—')}</td>
        <td>${money(r.invoice_total)}</td>
        <td>${money(r.net_total)}</td>
        <td>${r.is_cancelled ? '<span class="status-pill neutral">Cancelled</span>' : esc(r.sale_kind === 'clearance_sale' ? 'Clearance sale' : r.sale_kind === 'return_redelivery' ? 'Return redelivery' : 'Regular sale')}</td>
      </tr>`).join('');
    modal.querySelector('#customerInvoices').innerHTML = invoiceRows
      ? `<div class="table-wrap"><table><thead><tr><th>Invoice</th><th>Date</th><th>Total</th><th>Net</th><th>Sale type</th></tr></thead><tbody>${invoiceRows}</tbody></table></div>`
      : '<div class="empty-state"><b>No invoices for this customer yet.</b><span>Recording a sale for this customer will show the invoice here.</span></div>';

    const statementRows = (statement || []).map((r) => `<tr>
      <td>${esc(r.event_date || '—')}</td>
      <td><span class="status-pill neutral">${esc(r.event_label || r.event_type || '—')}</span></td>
      <td><b>${esc(r.reference || '—')}</b><br><span class="subtext">${esc(r.notes || '')}</span></td>
      <td>${money(r.debit_amount)}</td>
      <td>${money(r.credit_amount)}</td>
      <td><b>${money(r.running_balance)}</b></td>
    </tr>`).join('');
    modal.querySelector('#customerStatement').innerHTML = statementRows
      ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Movement</th><th>Reference / details</th><th>owed</th><th>Payment</th><th>Balance</th></tr></thead><tbody>${statementRows}</tbody></table></div>`
      : '<div class="empty-state"><b>No money movements yet.</b><span>The statement appears after the first sale or collection.</span></div>';

    const pane = modal.querySelector('#customerCollectionPane');
    const renderCollectionPane = () => {
      if (!activeAccounts.length) {
        pane.innerHTML = '<div class="panel note-panel"><h3>Cash / bank account not ready</h3><p>There is no active account to receive the collection. Create it here and it appears in the same flow.</p><button type="button" class="button" id="createAccountFromCustomerCollection">＋ Create cash / bank account</button></div>';
        modal.querySelector('#createAccountFromCustomerCollection').onclick = () => openMoneyAccountModal((created) => {
          activeAccounts.push(created);
          renderCollectionPane();
        });
        return;
      }

      const due = Math.max(Number(balance.amount_due || 0), 0);

      pane.innerHTML = `
        <div class="panel" style="border:1px dashed #cbd5e1">
          <div class="panel-head"><div><h3>Collection from ${esc(customer.name)}</h3><span>Enter the actual payment on the customer account. No invoice selection needed, and they can pay more than what is due.</span></div><strong>${money(due)}</strong></div>
          <div class="form-grid">
            <label>Collection amount<input id="customerCollectionAmount" type="number" min="0.01" step="0.01" placeholder="e.g. 1000" /></label>
            <label>Receiving account<select id="customerCollectionAccount"><option value="">Select account</option>${activeAccounts.map(a => '<option value="' + esc(a.id) + '">' + esc(a.name) + ' — ' + kindLabel(a.kind) + '</option>').join('')}</select></label>
          </div>
          <div class="form-grid">
            <label>Collection date<input id="customerCollectionDate" type="date" value="${today()}" required /></label>
            <label>Reference<input id="customerCollectionReference" maxlength="120" placeholder="Receipt / transfer number (optional)" /></label>
          </div>
          <label>Notes<input id="customerCollectionNotes" maxlength="300" placeholder="Notes (optional)" /></label>
          <div class="allocation-total"><span>Balance after collection</span><strong id="customerAfterCollection">${money(due)}</strong></div>
          <div class="modal-actions"><button type="button" class="button secondary" id="cancelCustomerCollection">Close collection</button><button type="button" class="button" id="saveCustomerCollection">Save collection</button></div>
          <div id="customerCollectionStatus" class="modal-status"></div>
        </div>`;

      const amount = modal.querySelector('#customerCollectionAmount');
      const after = modal.querySelector('#customerAfterCollection');
      const status = modal.querySelector('#customerCollectionStatus');
      const save = modal.querySelector('#saveCustomerCollection');
      const refresh = () => {
        const n = Number(amount.value || 0);
        const left = due - n;
        after.textContent = left < -0.004 ? money(Math.abs(left)) + ' in the customer favour' : money(Math.max(left, 0));
        status.className = 'modal-status';
        status.textContent = left < -0.004 ? 'The payment is more than what is due: the difference is recorded as customer credit.' : '';
      };
      amount.addEventListener('input', refresh);
      modal.querySelector('#cancelCustomerCollection').onclick = () => { pane.style.display = 'none'; };

      save.onclick = async () => {
        const n = Number(amount.value || 0);
        const accountId = modal.querySelector('#customerCollectionAccount').value;
        if (!(n > 0)) return status.textContent = 'The collection amount must be greater than zero.';
        if (!accountId) return status.textContent = 'Select the receiving account.';
        save.disabled = true;
        save.textContent = 'Saving…';
        status.className = 'modal-status info';
        status.textContent = 'Posting the movement on the customer account…';
        try {
          const { error } = await supabase.rpc('post_customer_collection_account', {
            p_customer_id: customerId,
            p_amount: n,
            p_collection_date: modal.querySelector('#customerCollectionDate').value,
            p_account_id: accountId,
            p_reference: modal.querySelector('#customerCollectionReference').value.trim() || null,
            p_notes: modal.querySelector('#customerCollectionNotes').value.trim() || null
          });
          if (error) throw error;
          status.className = 'modal-status success';
          status.textContent = 'The collection was posted on the customer actual account.';
          setTimeout(() => {
            modal.remove();
            clearReadCache();
            renderRoute(true);
          }, 350);
        } catch (err) {
          status.className = 'modal-status error';
          status.textContent = 'Could not post the collection: ' + err.message;
          save.disabled = false;
          save.textContent = 'Save collection';
        }
      };
    };
    modal.querySelector('#customerAccountCollect').onclick = () => {
      pane.style.display = pane.style.display === 'none' ? 'block' : 'none';
      if (pane.style.display === 'block') renderCollectionPane();
    };
    if (autoCollect) {
      pane.style.display = 'block';
      renderCollectionPane();
    }
  }

  function openCustomerPicker() {
    document.getElementById('customerPickerModal')?.remove();
    const supabase = c();
    supabase.from('customers').select('id,code,name').eq('active', true).order('name').then(async ({ data: customers, error }) => {
      if (error) return alert('Could not load customers: ' + error.message);
      const ids = (customers || []).map((x) => x.id);
      let balances = [];
      if (ids.length) {
        const res = await supabase.from('v_customer_account_balances').select('customer_id,code,name,amount_due,customer_credit').in('customer_id', ids);
        if (res.error) return alert('Could not load customer balances: ' + res.error.message);
        balances = res.data || [];
      }
      const byId = new Map(balances.map((x) => [x.customer_id, x]));
      const debtors = (customers || []).map((customer) => ({ ...customer, ...(byId.get(customer.id) || {}) }))
        .filter((x) => Number(x.amount_due || 0) > 0);

      const modal = document.createElement('div');
      modal.id = 'customerPickerModal';
      modal.className = 'modal-backdrop';
      modal.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true" style="max-width:900px">
          <div class="modal-head"><div><span class="eyebrow">Collections</span><h3>Choose a customer account</h3><span>Choose the customer first; the invoices appear inside their account.</span></div><button type="button" class="modal-close" id="closeCustomerPicker">×</button></div>
          <div class="panel" style="margin:0">${debtors.length ? `
            <div class="table-wrap"><table><thead><tr><th>Customer</th><th>Due</th><th>Credit balance</th><th>Action</th></tr></thead><tbody>
              ${debtors.map((x) => `<tr><td><b>${esc(x.name)}</b><br><span class="subtext">${esc(x.code || '')}</span></td><td><b>${money(x.amount_due)}</b></td><td>${money(x.customer_credit)}</td><td><button type="button" class="button" data-pick-customer="${esc(x.customer_id)}">Open account</button></td></tr>`).join('')}
            </tbody></table></div>`
            : '<div class="empty-state"><b>No customer accounts currently have an amount due.</b><span>Recording an invoice for a registered customer shows their account here.</span></div>'}
          </div>
        </div>`;
      document.body.appendChild(modal);
      modal.querySelector('#closeCustomerPicker').onclick = () => modal.remove();
      modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
      modal.querySelectorAll('[data-pick-customer]').forEach((b) => b.onclick = () => {
        modal.remove();
        openCustomerAccount(b.dataset.pickCustomer, true);
      });
    });
  }

  document.addEventListener('click', (event) => {
    const statementButton = event.target.closest('[data-account-statement][data-account-type="customer"]');
    if (statementButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openCustomerAccount(statementButton.dataset.accountStatement, false);
      return;
    }

    const openAccountButton = event.target.closest('[data-open-customer-account]');
    if (openAccountButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openCustomerAccount(openAccountButton.dataset.openCustomerAccount, false);
      return;
    }

    const collectButton = event.target.closest('[data-collect-customer]');
    if (collectButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openCustomerAccount(collectButton.dataset.collectCustomer, true);
      return;
    }

    const pickerButton = event.target.closest('[data-open-customer-picker]');
    if (pickerButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openCustomerPicker();
      return;
    }

    const addMoney = event.target.closest('[data-add-money-account]');
    if (addMoney) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openMoneyAccountModal();
      return;
    }

    const toggle = event.target.closest('[data-toggle-money-account]');
    if (toggle) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const id = toggle.dataset.toggleMoneyAccount;
      const next = toggle.dataset.nextActive === 'true';
      toggle.disabled = true;
      c().from('money_accounts').update({ active: next }).eq('id', id).then(({ error }) => {
        if (error) {
          alert('Could not change the account status: ' + error.message);
          toggle.disabled = false;
        } else {
          window.renderRoute?.(true);
        }
      });
    }
  }, true);

  window.__openCustomerAccount = openCustomerAccount;
  window.__openCustomerCollection = (customerId) => openCustomerAccount(customerId, true);
  window.__openMoneyAccountModal = openMoneyAccountModal;
})();