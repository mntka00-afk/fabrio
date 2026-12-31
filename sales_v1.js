(() => {
  const client = window.__masna3iClient || window.supabase?.createClient?.(
    'https://cdocbsrotkkhexmnpkqe.supabase.co',
    'sb_publishable_ocu_lJDJPVuF3Lh3yVXY3g_0_T8PD1y'
  );
  if (!client) return;
  window.__masna3iClient = client;

  const today = () => new Date().toISOString().slice(0, 10);
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#039;', '"':'&quot;' }[c]));

  async function loadReadyModels() {
    const [{ data: ready, error: re }, { data: models, error: me }] = await Promise.all([
      client.from('v_ready_balances').select('model_id,model_code,model_name,ready_pieces').gt('ready_pieces', 0).order('model_code'),
      client.from('models').select('id,code,name,selling_price').eq('active', true).order('code'),
    ]);
    if (re) throw re;
    if (me) throw me;
    const map = new Map((models || []).map((m) => [m.id, m]));
    return (ready || []).map((r) => ({ ...r, selling_price: map.get(r.model_id)?.selling_price ?? null }));
  }

  function lineTemplate(rows, index) {
    const options = rows.map((m) => `<option value="${m.model_id}" data-price="${m.selling_price ?? ''}">${esc(m.model_code)} — ${esc(m.model_name)} (READY: ${m.ready_pieces})</option>`).join('');
    return `<div class="purchase-line sale-line" data-sale-line="${index}">
      <label>Style<select data-sale-model required><option value="">Select a style from READY</option>${options}</select></label>
      <label>Quantity<input data-sale-qty type="number" min="1" step="1" required placeholder="e.g. 2" /></label>
      <label>Selling price per piece<input data-sale-price type="number" min="0" step="0.01" required /></label>
      <button type="button" class="button secondary" data-remove-sale-line ${index === 0 ? 'disabled' : ''}>Remove</button>
    </div>`;
  }

  async function openSaleModal(mode = 'normal') {
    const clearance = mode === 'clearance';
    const title = clearance ? 'Clearance sale' : 'New sale';
    const description = clearance
      ? 'Clearance sale from READY only, at the actual selling price used.'
      : 'Sold from READY only. Partial and multi-style sales are allowed.';
    const submitLabel = clearance ? 'Record clearance sale' : 'Record sale';
    const rpcName = clearance ? 'post_clearance_sale_and_invoice_v2' : 'post_sale_and_invoice_v2';

    let ready;
    try { ready = await loadReadyModels(); } catch (e) { alert(`Could not load READY: ${e.message}`); return; }
    if (!ready.length) {
      alert('No READY pieces available to sell.');
      return;
    }

    document.querySelector('.modal-backdrop.sale-modal')?.remove();
    const { data: customers, error: customersError } = await client.from('customers').select('id,code,name').eq('active', true).order('name');
    if (customersError) { alert(`Could not load customers: ${customersError.message}`); return; }
    const optionsCustomers = (customers || []).map((c) => `<option value="${c.id}">${esc(c.code)} — ${esc(c.name)}</option>`).join('');
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop sale-modal';
    modal.innerHTML = `<div class="modal-card sale-modal-card" role="dialog" aria-modal="true">
      <div class="modal-head"><div><h3>${title}</h3><span>${description}</span></div><button type="button" class="modal-close" data-close-sale>×</button></div>
      <form id="saleForm" class="modal-form">
        <div class="form-grid">
          <label>Invoice number<input id="saleInvoice" required maxlength="80" placeholder="e.g. INV-001" /></label>
          <label>Sale date<input id="saleDate" type="date" value="${today()}" required /></label>
        </div>
        <div class="form-grid">
    <label>Customer type
      <select id="saleCustomerType">
        <option value="registered">Registered customer</option>
        <option value="external">Walk-in customer</option>
      </select>
    </label>
    <div id="registeredCustomerWrap" style="display:flex;gap:10px;align-items:end">
      <label style="flex:1">Customer
        <select id="saleCustomer"><option value="">No specific customer</option>${optionsCustomers}</select>
      </label>
      <button type="button" class="button secondary" id="addCustomerFromSale">＋ Add customer</button>
    </div>
    <label id="externalCustomerWrap" style="display:none">Walk-in customer name
      <input id="externalCustomerName" maxlength="160" placeholder="Name printed on the invoice" />
      <small class="field-help">No customer account is created.</small>
    </label>
  </div>
        <div class="panel-subhead"><div><h4>Sale lines</h4><span>Every line is deducted from READY when saved.</span></div><button type="button" class="button secondary" id="addSaleLine">＋ Add style</button></div>
        <div id="saleLines">${lineTemplate(ready, 0)}</div>
        ${clearance ? `<label>Agreed total (optional)
          <input id="saleAgreedTotal" type="number" min="0" step="0.01" placeholder="e.g. 2000 — leave empty to use each line price" />
          <small class="field-help">If you enter a total, it is allocated across lines by original cost; the last line absorbs the rounding.</small>
        </label>` : ''}
        <label>Notes<textarea id="saleNotes" rows="2" placeholder="Optional"></textarea></label>
        <div id="saleStatus" class="modal-status"></div>
        <div class="modal-actions"><button type="button" class="button secondary" data-close-sale>Cancel</button><button type="submit" class="button" id="saleSubmit">${submitLabel}</button></div>
      </form>
    </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    const customerType = modal.querySelector('#saleCustomerType');
    const registeredWrap = modal.querySelector('#registeredCustomerWrap');
    const externalWrap = modal.querySelector('#externalCustomerWrap');
    const syncCustomerType = () => {
      const external = customerType.value === 'external';
      registeredWrap.style.display = external ? 'none' : 'flex';
      externalWrap.style.display = external ? 'block' : 'none';
    };
    customerType.addEventListener('change', syncCustomerType);
    syncCustomerType();

    modal.querySelector('#addCustomerFromSale').onclick = () => {
      if (window.__openCustomerModal) window.__openCustomerModal();
    };
    modal.querySelectorAll('[data-close-sale]').forEach((b) => b.onclick = close);

    const lines = modal.querySelector('#saleLines');
    let lineCount = 1;
    const bindLine = (row) => {
      const model = row.querySelector('[data-sale-model]');
      const price = row.querySelector('[data-sale-price]');
      model.addEventListener('change', () => {
        const selected = model.selectedOptions[0];
        const raw = selected?.dataset?.price ?? '';
        price.value = raw === '' ? '' : raw;
      });
      row.querySelector('[data-remove-sale-line]')?.addEventListener('click', () => {
        if (lines.querySelectorAll('[data-sale-line]').length > 1) row.remove();
      });
    };
    lines.querySelectorAll('[data-sale-line]').forEach(bindLine);
    modal.querySelector('#addSaleLine').onclick = () => {
      lines.insertAdjacentHTML('beforeend', lineTemplate(ready, lineCount++));
      bindLine(lines.lastElementChild);
    };

    modal.querySelector('#saleForm').onsubmit = async (event) => {
      event.preventDefault();
      const submit = modal.querySelector('#saleSubmit');
      const status = modal.querySelector('#saleStatus');
      submit.disabled = true;
      status.className = 'modal-status info';
      status.textContent = 'Recording the sale and issuing the invoice…';

      try {
        const rows = [...lines.querySelectorAll('[data-sale-line]')];
        const pItems = rows.map((row) => ({
          model_id: row.querySelector('[data-sale-model]').value,
          quantity: Number(row.querySelector('[data-sale-qty]').value),
          unit_price: Number(row.querySelector('[data-sale-price]').value),
        }));
        if (pItems.some((x) => !x.model_id || !Number.isInteger(x.quantity) || x.quantity <= 0 || !Number.isFinite(x.unit_price) || x.unit_price < 0)) {
          throw new Error('Check the style, quantity and price on every line.');
        }
        const external = customerType.value === 'external';
        const externalName = modal.querySelector('#externalCustomerName').value.trim();
        if (external && !externalName) throw new Error('Enter the walk-in customer name.');
        const registeredCustomerId = external ? null : (modal.querySelector('#saleCustomer').value || null);

        const agreedField = modal.querySelector('#saleAgreedTotal');
        const agreedRaw = agreedField ? agreedField.value.trim() : '';
        const agreedTotal = agreedRaw === '' ? null : Number(agreedRaw);
        if (agreedTotal !== null && (!Number.isFinite(agreedTotal) || agreedTotal < 0)) {
          throw new Error('Agreed total must be zero or more.');
        }
        const useAgreed = clearance && agreedTotal !== null;
        const { data, error } = await client.rpc(useAgreed ? 'post_clearance_sale_and_invoice_v3' : rpcName, {
          p_invoice_number: modal.querySelector('#saleInvoice').value.trim(),
          p_sale_date: modal.querySelector('#saleDate').value,
          p_items: pItems,
          p_customer_id: registeredCustomerId,
          p_external_customer_name: external ? externalName : null,
          p_notes: modal.querySelector('#saleNotes').value.trim() || null,
          ...(useAgreed ? { p_agreed_total: agreedTotal } : {}),
        });
        if (error) throw error;
        status.className = 'modal-status success';
        status.textContent = useAgreed
          ? `Clearance sale recorded at an agreed total of $${agreedTotal}, allocated across lines. Reference: ${data?.invoice_id || 'created'}`
          : `${clearance ? 'Clearance sale' : 'Sale'} recorded and the invoice issued. Reference: ${data?.invoice_id || 'created'}`;
        setTimeout(() => { close(); location.hash = 'sales'; clearReadCache(); renderRoute(true); }, 700);
      } catch (e) {
        status.className = 'modal-status error';
        status.textContent = `Could not record the sale: ${e.message}`;
        submit.disabled = false;
      }
    };
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('.hero .button[data-sale-kind]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    openSaleModal(button.dataset.saleKind);
  }, true);

  async function salesView() {
    const invoices = await fetchOne('v_invoice_totals', 'invoice_id,invoice_number,invoice_date,customer_id,invoice_total');
    const customers = await fetchOne('customers', 'id,name');
    const tr = invoices.map((r) => `<tr><td>${escapeHtml(r.invoice_number)}</td><td>${escapeHtml(customers.find((c)=>c.id===r.customer_id)?.name || '—')}</td><td>${escapeHtml(r.invoice_date)}</td><td>${money(r.invoice_total)}</td><td><button class="table-button" data-invoice="${r.invoice_id}">Invoice</button></td></tr>`);
    document.getElementById('view').innerHTML = `<div class="hero"><div><h2>Sales</h2><p>Sold from READY only — partial and multi-style sales.</p></div><div class="button-row"><button class="button" data-sale-kind="normal">＋ New sale</button><button class="button secondary" data-sale-kind="clearance">＋ Clearance sale</button></div></div><div class="panel purchase-note"><b>How it works:</b> the invoice is created with the sale and can hold more than one style.</div><div class="panel">${table(['Invoice','Customer','Date','Total',''], tr, 'No sales yet.')}</div>`;
    document.querySelectorAll('[data-invoice]').forEach((b)=>b.addEventListener('click',()=>{ location.hash='invoices'; state.invoiceId=b.dataset.invoice; renderRoute(); }));
  }
  window.salesView = salesView;
})();
