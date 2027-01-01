(() => {
  // Edit a sale invoice in place: same invoice and same number, only the lines change.
  const db = () => window.__masna3iClient || (typeof client !== 'undefined' ? client : null);
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' }[c]));

  async function openInvoiceEdit(invoiceId) {
    const c = db();
    if (!c || !invoiceId) return;
    document.getElementById('invoiceEditModal')?.remove();

    const [invRes, linesRes, modelsRes, readyRes] = await Promise.all([
      c.from('invoices').select('id,invoice_number,sale_id').eq('id', invoiceId).maybeSingle(),
      c.from('invoice_lines').select('id,model_id,quantity,unit_price').eq('invoice_id', invoiceId),
      c.from('models').select('id,code,name').eq('active', true).order('name'),
      c.from('v_ready_balances').select('model_id,ready_pieces'),
    ]);
    if (invRes.error || !invRes.data) { alert('Could not load the invoice: ' + (invRes.error?.message || 'not found')); return; }
    if (linesRes.error) { alert('Could not load the invoice lines: ' + linesRes.error.message); return; }
    const models = modelsRes.data || [];
    const readyBy = new Map((readyRes.data || []).map((r) => [r.model_id, Number(r.ready_pieces || 0)]));
    const inv = invRes.data;
    const lines = (linesRes.data || []).map((l) => ({ model_id: l.model_id, quantity: Number(l.quantity), unit_price: Number(l.unit_price) }));

    const modelOptions = (selected) => models.map((m) => `<option value="${m.id}" ${m.id === selected ? 'selected' : ''}>${esc(m.code)} — ${esc(m.name)} (Ready ${readyBy.get(m.id) || 0})</option>`).join('');

    const rowHtml = (line, idx) => `<div class="purchase-line" data-edit-line="${idx}">
        <label>Style<select data-edit-model required><option value="">Select style</option>${modelOptions(line.model_id)}</select></label>
        <label>Quantity<input data-edit-qty type="number" min="1" step="1" value="${line.quantity || ''}" required /></label>
        <label>Unit price<input data-edit-price type="number" min="0" step="0.01" value="${line.unit_price ?? ''}" required /></label>
        <button type="button" class="button secondary" data-remove-edit-line ${idx === 0 && lines.length === 1 ? 'disabled' : ''}>Remove</button>
      </div>`;

    const el = document.createElement('div');
    el.id = 'invoiceEditModal';
    el.className = 'modal-backdrop';
    el.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-head"><div><span class="eyebrow">Edit in place</span><h3>Edit invoice ${esc(inv.invoice_number)}</h3><span>same number and same document — only the lines change.</span></div><button type="button" class="modal-close" data-close-edit-invoice>×</button></div>
      <form class="modal-form" id="invoiceEditForm">
        <div class="panel-subhead"><div><h4>Invoice lines</h4><span>The old pieces go back to stock and the new ones are deducted.</span></div><button type="button" class="button secondary" id="addInvoiceEditLine">＋ Add line</button></div>
        <div id="invoiceEditLines">${lines.map(rowHtml).join('')}</div>
        <label>Edit reason *<textarea name="reason" rows="2" required minlength="3" maxlength="300" placeholder="e.g. the customer wants linen instead of silk"></textarea></label>
        <div class="rule-box">Editing is blocked if the invoice has a collection, a return or a discount — leave that to the documents path.</div>
        <div id="invoiceEditStatus" class="modal-status"></div>
        <div class="modal-actions"><button type="button" class="button secondary" data-close-edit-invoice>Cancel</button><button type="submit" class="button">Save changes</button></div>
      </form>
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close-edit-invoice]')) el.remove(); });

    const linesBox = el.querySelector('#invoiceEditLines');
    let idx = lines.length;
    const bindRemove = () => {
      linesBox.querySelectorAll('[data-remove-edit-line]').forEach((b) => {
        b.onclick = () => {
          const row = b.closest('[data-edit-line]');
          if (!row || linesBox.querySelectorAll('[data-edit-line]').length <= 1) return;
          row.remove();
        };
      });
    };
    bindRemove();
    el.querySelector('#addInvoiceEditLine').onclick = () => {
      linesBox.insertAdjacentHTML('beforeend', rowHtml({ model_id: '', quantity: '', unit_price: '' }, idx++));
      bindRemove();
    };

    el.querySelector('#invoiceEditForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = el.querySelector('#invoiceEditStatus');
      const submit = el.querySelector('button[type="submit"]');
      const reason = el.querySelector('[name=reason]').value.trim();
      const rows = [...linesBox.querySelectorAll('[data-edit-line]')];
      const items = rows.map((row) => ({
        model_id: row.querySelector('[data-edit-model]').value,
        quantity: Number(row.querySelector('[data-edit-qty]').value),
        unit_price: Number(row.querySelector('[data-edit-price]').value),
      }));
      if (!items.length) { status.className = 'modal-status error'; status.textContent = 'The invoice must have at least one line.'; return; }
      if (items.some((x) => !x.model_id || !Number.isInteger(x.quantity) || x.quantity <= 0 || !Number.isFinite(x.unit_price) || x.unit_price < 0)) {
        status.className = 'modal-status error'; status.textContent = 'Check the style, quantity and price on every line.'; return;
      }
      if (reason.length < 3) { status.className = 'modal-status error'; status.textContent = 'Enter the edit reason (at least 3 characters).'; return; }
      submit.disabled = true;
      status.className = 'modal-status info';
      status.textContent = 'Saving changes…';
      const { data, error } = await c.rpc('edit_sale_invoice', { p_invoice_id: invoiceId, p_items: items, p_reason: reason });
      if (error) { submit.disabled = false; status.className = 'modal-status error'; status.textContent = 'Could not save the edit: ' + error.message; return; }
      el.remove();
      try { if (typeof clearReadCache === 'function') clearReadCache(); } catch (err) { /* ignore */ }
      try { if (typeof setStatus === 'function') setStatus(`Invoice updated — Total ${data?.total_after ?? ''}.`, 'info'); } catch (err) { /* ignore */ }
      try { if (typeof renderRoute === 'function') renderRoute(true); } catch (err) { /* ignore */ }
    });
  }

  window.openInvoiceEdit = openInvoiceEdit;

  document.addEventListener('click', (event) => {
    const btn = event.target.closest?.('[data-edit-invoice]');
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    openInvoiceEdit(btn.dataset.editInvoice);
  }, true);
})();
