(() => {
  const client = window.__masna3iClient || window.supabase?.createClient?.(
    'https://cdocbsrotkkhexmnpkqe.supabase.co',
    'sb_publishable_ocu_lJDJPVuF3Lh3yVXY3g_0_T8PD1y'
  );
  if (!client) return;
  window.__masna3iClient = client;

  const today = () => new Date().toISOString().slice(0, 10);
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#039;', '"':'&quot;' }[c]));

  async function loadData() {
    const [{ data: suppliers, error: se }, { data: materials, error: me }] = await Promise.all([
      client.from('suppliers').select('id,name').eq('active', true).order('name'),
      client.from('materials').select('id,code,name,kind,unit').eq('active', true).order('name'),
    ]);
    if (se) throw se;
    if (me) throw me;
    return { suppliers: suppliers || [], materials: materials || [] };
  }

  function lineTemplate(materials, index) {
    const options = materials.map((m) => `<option value="${m.id}">${esc(m.code)} — ${esc(m.name)} (${m.kind === 'fabric' ? 'Fabric' : 'Trim'})</option>`).join('');
    return `<div class="purchase-line" data-purchase-line="${index}">
      <label>Item<select data-purchase-material required><option value="">Select item</option>${options}</select></label>
      <label>Color / description<input data-purchase-color maxlength="120" placeholder="Optional" /></label>
      <label>Quantity<input data-purchase-qty type="number" min="0.001" step="0.001" required /></label>
      <label>Unit price<input data-purchase-price type="number" min="0" step="0.01" required /></label>
      <button type="button" class="button secondary purchase-remove" data-remove-purchase-line ${index === 0 ? 'disabled' : ''}>Remove</button>
    </div>`;
  }

  async function openPurchaseModal() {
    let data;
    try { data = await loadData(); } catch (e) { alert(`Could not load purchase data: ${e.message}`); return; }
    if (!data.suppliers.length || !data.materials.length) {
      const missing = [!data.suppliers.length ? 'supplier' : '', !data.materials.length ? 'item' : ''].filter(Boolean).join(' و ');
      alert(`Before recording a purchase, add a ${missing} first.`);
      return;
    }

    document.querySelector('.modal-backdrop.purchase-modal')?.remove();
    const supplierOptions = data.suppliers.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop purchase-modal';
    modal.innerHTML = `<div class="modal-card purchase-modal-card" role="dialog" aria-modal="true">
      <div class="modal-head"><div><h3>New purchase</h3><span>A purchase increases stock and keeps each line price as history.</span></div><button type="button" class="modal-close" data-close-purchase>×</button></div>
      <form id="purchaseForm" class="modal-form">
        <div class="form-grid">
          <label>Invoice number<input id="purchaseInvoice" required maxlength="80" placeholder="e.g. PUR-001" /></label>
          <label>Supplier<select id="purchaseSupplier" required><option value="">Select supplier</option>${supplierOptions}</select></label>
          <label>Purchase date<input id="purchaseDate" type="date" value="${today()}" required /></label>
        </div>
        <div class="panel-subhead"><div><h4>Purchase lines</h4><span>One invoice can hold more than one material.</span></div><button type="button" class="button secondary" id="addPurchaseLine">＋ Add line</button></div>
        <div id="purchaseLines">${lineTemplate(data.materials, 0)}</div>
        <label>Notes<textarea id="purchaseNotes" rows="2" placeholder="Optional"></textarea></label>
        <div id="purchaseStatus" class="modal-status"></div>
        <div class="modal-actions"><button type="button" class="button secondary" data-close-purchase>Cancel</button><button type="submit" class="button" id="purchaseSubmit">Record purchase</button></div>
      </form>
    </div>`;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelectorAll('[data-close-purchase]').forEach((b) => b.onclick = close);
    let lineCount = 1;
    const lines = modal.querySelector('#purchaseLines');
    modal.querySelector('#addPurchaseLine').onclick = () => { lines.insertAdjacentHTML('beforeend', lineTemplate(data.materials, lineCount++)); bindRemove(); };
    function bindRemove() {
      lines.querySelectorAll('[data-remove-purchase-line]').forEach((b) => b.onclick = () => { const row = b.closest('[data-purchase-line]'); if (row && lines.querySelectorAll('[data-purchase-line]').length > 1) row.remove(); });
    }
    bindRemove();

    modal.querySelector('#purchaseForm').onsubmit = async (event) => {
      event.preventDefault();
      const submit = modal.querySelector('#purchaseSubmit');
      const status = modal.querySelector('#purchaseStatus');
      submit.disabled = true; status.className = 'modal-status'; status.textContent = 'Recording the purchase…';
      try {
        const rows = [...lines.querySelectorAll('[data-purchase-line]')];
        const pLines = rows.map((row) => ({
          material_id: row.querySelector('[data-purchase-material]').value,
          color: row.querySelector('[data-purchase-color]').value.trim() || null,
          quantity: Number(row.querySelector('[data-purchase-qty]').value),
          unit_price: Number(row.querySelector('[data-purchase-price]').value),
        }));
        if (pLines.some((x) => !x.material_id || !Number.isFinite(x.quantity) || x.quantity <= 0 || !Number.isFinite(x.unit_price) || x.unit_price < 0)) throw new Error('Check the item, quantity and unit price on every line.');
        const { error } = await client.rpc('post_purchase', {
          p_invoice_number: modal.querySelector('#purchaseInvoice').value.trim(),
          p_supplier_id: modal.querySelector('#purchaseSupplier').value,
          p_purchase_date: modal.querySelector('#purchaseDate').value,
          p_lines: pLines,
          p_notes: modal.querySelector('#purchaseNotes').value.trim() || null,
        });
        if (error) throw error;
        status.className = 'modal-status success'; status.textContent = 'Purchase recorded and stock increased.';
        setTimeout(() => { close(); renderRoute(true); }, 500);
      } catch (e) {
        status.className = 'modal-status error'; status.textContent = `Could not record the purchase: ${e.message}`; submit.disabled = false;
      }
    };
  }

  if (!document.documentElement.dataset.purchaseClickDelegation) {
    document.documentElement.dataset.purchaseClickDelegation = '1';
    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('.hero .button');
      if (!button || !button.textContent.includes('New purchase')) return;
      event.preventDefault();
      openPurchaseModal();
    });
  }

  async function purchasesView() {
    const [purchases, suppliers, totals] = await Promise.all([
      fetchOne('purchase_invoices', 'id,invoice_number,supplier_id,purchase_date,created_at'),
      fetchOne('suppliers', 'id,name'),
      fetchOne('v_purchase_totals', 'purchase_invoice_id,total_amount'),
    ]);
    const rows = purchases.map((p) => `<tr><td>${escapeHtml(p.invoice_number)}</td><td>${escapeHtml(suppliers.find((s)=>s.id===p.supplier_id)?.name || '—')}</td><td>${escapeHtml(p.purchase_date)}</td><td>${money(totals.find((t)=>t.purchase_invoice_id===p.id)?.total_amount)}</td><td><button class="table-button" type="button" data-purchase-details="${p.id}">Details</button></td></tr>`);
    document.getElementById('view').innerHTML = `<div class="hero"><div><h2>Purchases</h2><p>A purchase increases stock and posts to the supplier — it is not an operating expense.</p></div><div class="hero-actions"><button class="button secondary" type="button" id="openNewMaterialPurchases">＋ New material</button><button class="button" type="button">＋ New purchase</button></div></div><div class="panel purchase-note"><b>How it works:</b> a purchase enters stock and keeps its historical price per line.</div><div class="panel">${table(['Invoice no.','Supplier','Date','Total','Action'], rows, 'No purchase invoices yet.')}</div>`;
  }
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('#openNewMaterialPurchases');
    if (!button) return;
    event.preventDefault();
    if (typeof window.masna3iOpenMaterialForm === 'function') window.masna3iOpenMaterialForm();
    else alert('Could not open the material form. Refresh and try again.');
  }, true);

  window.purchasesView = purchasesView;
})();
