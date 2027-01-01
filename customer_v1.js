(() => {
  const URL = 'https://owddpwsfnmrdjqcnrhyr.supabase.co';
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im93ZGRwd3Nmbm1yZGpxY25yaHlyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg3MzEzNjcsImV4cCI6MjExNDMwNzM2N30.qXx5i2kVN1Ind-GLdU094HH2h7MWYe5RmVNrX1_5t-4';

  function getClient() {
    if (window.__masna3iClient) return window.__masna3iClient;
    const createClient = window.supabase?.createClient;
    if (!createClient) return null;
    window.__masna3iClient = createClient(URL, KEY);
    return window.__masna3iClient;
  }

  async function factoryId(c) {
    const { data: sessionData, error: sessionError } = await c.auth.getSession();
    if (sessionError) throw sessionError;
    const user = sessionData?.session?.user;
    if (!user) throw new Error('Session expired — sign in again.');
    const { data, error } = await c.from('factory_memberships')
      .select('factory_id')
      .eq('user_id', user.id)
      .eq('active', true)
      .limit(1);
    if (error) throw error;
    if (!data?.[0]?.factory_id) throw new Error('No factory is linked to this account.');
    return data[0].factory_id;
  }

  function openCustomerModal() {
    if (document.getElementById('customerCreateModal')) return;
    const el = document.createElement('div');
    el.id = 'customerCreateModal';
    el.className = 'modal-backdrop';
    el.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="customerCreateTitle">
      <div class="modal-head"><div><span class="eyebrow">Customer data</span><h3 id="customerCreateTitle">Add customer</h3></div><button type="button" class="modal-close" data-close-customer>×</button></div>
      <form id="customerCreateForm" class="modal-form">
        <div class="form-grid">
          <label>Customer code*<input name="code" required maxlength="80" placeholder="C-001" /></label>
          <label>Customer name*<input name="name" required maxlength="160" placeholder="Customer name" /></label>
        </div>
        <div class="form-grid">
          <label>Phone<input name="phone" maxlength="50" placeholder="+1 555 0100" /></label>
          <label>Address<input name="address" maxlength="240" placeholder="Address" /></label>
        </div>
        <label>Notes<textarea name="notes" rows="3" placeholder="Optional notes"></textarea></label>
        <div id="customerCreateStatus" class="modal-status"></div>
        <div class="modal-actions"><button type="button" class="button secondary" data-close-customer>Cancel</button><button type="submit" class="button">Save customer</button></div>
      </form>
    </div>`;
    document.body.appendChild(el);
    const close = () => el.remove();
    el.querySelectorAll('[data-close-customer]').forEach((b) => b.onclick = close);
    el.addEventListener('click', (e) => { if (e.target === el) close(); });

    el.querySelector('#customerCreateForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const status = el.querySelector('#customerCreateStatus');
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      status.className = 'modal-status info';
      status.textContent = 'Saving the customer…';
      try {
        const c = getClient();
        if (!c) throw new Error('System session is not ready.');
        const fid = await factoryId(c);
        const fd = new FormData(form);
        const payload = {
          factory_id: fid,
          code: String(fd.get('code') || '').trim(),
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim() || null,
          address: String(fd.get('address') || '').trim() || null,
          notes: String(fd.get('notes') || '').trim() || null,
        };
        const { error } = await c.from('customers').insert(payload);
        if (error) throw error;
        status.className = 'modal-status success';
        status.textContent = 'Customer saved.';
        setTimeout(() => { close(); location.hash = 'accounts'; clearReadCache(); renderRoute(true); }, 400);
      } catch (err) {
        status.className = 'modal-status error';
        status.textContent = `Could not save the customer: ${err.message}`;
        submit.disabled = false;
      }
    });
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-add-customer]');
    if (!button) return;
    event.preventDefault();
    openCustomerModal();
  }, true);

  window.__openCustomerModal = openCustomerModal;

  async function customersView() {
    const [customers, balances] = await Promise.all([
      fetchOne('customers', 'id,code,name,phone,address'),
      fetchOne('v_customer_account_balances', 'customer_id,amount_due,customer_credit'),
    ]);
    const balanceMap = new Map(balances.map((b) => [b.customer_id, b]));
    const rows = customers.map(c => {
      const b = balanceMap.get(c.id) || {};
      const due = Number(b.amount_due || 0);
      const credit = Number(b.customer_credit || 0);
      return `<tr>
        <td><b>${escapeHtml(c.code || '—')}</b></td>
        <td><b>${escapeHtml(c.name)}</b></td>
        <td>${escapeHtml(c.phone || '—')}</td>
        <td>${money(due)}</td>
        <td>${money(credit)}</td>
        <td>
          <button class="table-button" data-basic-edit="customer" data-edit-id="${escapeHtml(c.id)}">Edit</button>
          <button class="table-button" data-account-statement="${escapeHtml(c.id)}" data-account-type="customer">Open account</button>
          ${due > 0 ? `<button class="table-button" data-collect-customer="${escapeHtml(c.id)}">Collect</button>` : ''}
        </td>
      </tr>`;
    });
    document.getElementById('view').innerHTML = `<div class="hero"><div><h2>Customers</h2><p>Each customer account brings invoices and payments together.</p></div><button class="button" data-add-customer>＋ Add customer</button></div><div class="panel">${table(['Code','Customer','Phone','Due','In credit','Account'], rows, 'No customers yet.')}</div>`;
    bindInnerNav();
  }
  window.customersView = customersView;
})();
