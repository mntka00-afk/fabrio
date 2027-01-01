(() => {
  // Transfer finished pieces between two styles — A classification correction, not new production.
  // The cost moves unchanged and the movement is recorded with a document and a reason.
  const db = () => window.__masna3iClient || (typeof client !== 'undefined' ? client : null);
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' }[c]));
  const today = () => new Date().toISOString().slice(0, 10);
  const newDoc = () => 'TRF-' + Date.now().toString(36).toUpperCase().slice(-6);

  async function openReadyTransfer() {
    const c = db();
    if (!c) return;
    document.getElementById('readyTransferModal')?.remove();

    const [modelsRes, readyRes] = await Promise.all([
      c.from('models').select('id,code,name').order('name'),
      c.from('v_ready_balances').select('model_id,ready_pieces'),
    ]);
    if (modelsRes.error) { alert('Could not load styles: ' + modelsRes.error.message); return; }
    const models = modelsRes.data || [];
    const readyBy = new Map((readyRes.data || []).map((r) => [r.model_id, Number(r.ready_pieces || 0)]));
    if (!models.length) { alert('No styles recorded yet.'); return; }
    const withStock = models.filter((m) => (readyBy.get(m.id) || 0) > 0);
    if (!withStock.length) { alert('No finished pieces (READY) in any style to transfer.'); return; }

    const fromOptions = withStock.map((m) => `<option value="${m.id}">${esc(m.code)} — ${esc(m.name)} (ready ${readyBy.get(m.id)})</option>`).join('');
    const toOptions = models.map((m) => `<option value="${m.id}">${esc(m.code)} — ${esc(m.name)}</option>`).join('');

    const el = document.createElement('div');
    el.id = 'readyTransferModal';
    el.className = 'modal-backdrop';
    el.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-head"><div><span class="eyebrow">Classification correction</span><h3>Transfer finished pieces between two styles</h3><span>Pieces move from READY style toREADY another style at the same cost.</span></div><button type="button" class="modal-close" data-close-transfer>×</button></div>
      <form class="modal-form" id="readyTransferForm">
        <label>From style<select name="from" required>${fromOptions}</select></label>
        <div class="rule-box" id="readyTransferAvail">Available quantity: —</div>
        <label>To style<select name="to" required>${toOptions}</select></label>
        <label>Number of pieces<input name="pieces" type="number" min="1" step="1" required placeholder="e.g. 5" /></label>
        <label>Transfer reason *<textarea name="reason" rows="2" required minlength="3" maxlength="300" placeholder="e.g. the wrong style was entered on the invoice"></textarea></label>
        <label>Transfer document number<input name="doc" maxlength="60" value="${newDoc()}" /></label>
        <div class="rule-box">The cost moves unchanged — A transfer is not a sale or an expense, and it does not touch invoices or cash.</div>
        <div id="readyTransferStatus" class="modal-status"></div>
        <div class="modal-actions"><button type="button" class="button secondary" data-close-transfer>Cancel</button><button type="submit" class="button">Transfer pieces</button></div>
      </form>
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close-transfer]')) el.remove(); });

    const form = el.querySelector('#readyTransferForm');
    const availBox = el.querySelector('#readyTransferAvail');
    const syncAvail = () => {
      const avail = readyBy.get(form.from.value) || 0;
      availBox.textContent = `Available in the source style: ${avail} pieces`;
      availBox.style.color = avail > 0 ? '' : '#b42318';
      const pieces = form.querySelector('[name=pieces]');
      pieces.max = String(avail);
    };
    form.from.onchange = () => {
      // The target must be another style — the first different style is picked automatically.
      if (form.to.value === form.from.value) {
        const alt = models.find((m) => m.id !== form.from.value);
        if (alt) form.to.value = alt.id;
      }
      syncAvail();
    };
    if (form.to.value === form.from.value) {
      const alt = models.find((m) => m.id !== form.from.value);
      if (alt) form.to.value = alt.id;
    }
    syncAvail();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = el.querySelector('#readyTransferStatus');
      const submit = form.querySelector('button[type="submit"]');
      const pieces = Number(form.querySelector('[name=pieces]').value);
      const reason = form.querySelector('[name=reason]').value.trim();
      const doc = form.querySelector('[name=doc]').value.trim();
      const avail = readyBy.get(form.from.value) || 0;
      if (form.from.value === form.to.value) { status.className = 'modal-status error'; status.textContent = 'Choose two different styles.'; return; }
      if (!Number.isInteger(pieces) || pieces <= 0) { status.className = 'modal-status error'; status.textContent = 'The number of pieces must be a whole number greater than zero.'; return; }
      if (pieces > avail) { status.className = 'modal-status error'; status.textContent = `Available in the source style: ${avail} pieces only.`; return; }
      if (reason.length < 3) { status.className = 'modal-status error'; status.textContent = 'Enter the transfer reason (at least 3 characters).'; return; }
      submit.disabled = true;
      status.className = 'modal-status info';
      status.textContent = 'Transferring…';
      const { data, error } = await c.rpc('post_ready_transfer', {
        p_from_model_id: form.from.value,
        p_to_model_id: form.to.value,
        p_pieces: pieces,
        p_document_number: doc || null,
        p_reason: reason,
        p_transfer_date: today(),
      });
      if (error) { submit.disabled = false; status.className = 'modal-status error'; status.textContent = 'Could not transfer: ' + error.message; return; }
      el.remove();
      try { if (typeof clearReadCache === 'function') clearReadCache(); } catch (err) { /* ignore */ }
      try { if (typeof setStatus === 'function') setStatus(`Transferred ${data?.pieces ?? pieces} pieces — document ${data?.document_number ?? doc}.`, 'info'); } catch (err) { /* ignore */ }
      try { if (typeof renderRoute === 'function') renderRoute(true); } catch (err) { /* ignore */ }
    });
  }

  window.openReadyTransfer = openReadyTransfer;

  document.addEventListener('click', (event) => {
    const btn = event.target.closest?.('#openReadyTransfer');
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    openReadyTransfer();
  }, true);
})();
