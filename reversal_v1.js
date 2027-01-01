(() => {
  // Cancel a financial document: an expense, a customer collection, a supplier payment.
  // The original document is not changed; the cancellation is a new document with a number and a reason.
  const CONFIG = {
    expense: {
      title: 'Cancel expense',
      rpc: 'post_expense_reversal',
      idParam: 'p_expense_id',
      prefix: 'CAN-EXP-',
    },
    collection: {
      title: 'Cancel collection',
      rpc: 'post_collection_reversal',
      idParam: 'p_collection_id',
      prefix: 'CAN-COL-',
    },
    supplier_payment: {
      title: 'Cancel supplier payment',
      rpc: 'post_supplier_payment_reversal',
      idParam: 'p_supplier_payment_id',
      prefix: 'CAN-PAY-',
    },
    sale_invoice: {
      title: 'Cancel sale invoice',
      rpc: 'cancel_sale_invoice',
      idParam: 'p_invoice_id',
      prefix: 'CAN-INV-',
      dateParam: 'p_cancel_date',
      outcome: true,
      outcomes: [
        { value: 'good_ready', label: 'returned good', hint: 'pieces go back to ready for sale' },
        { value: 'scrap', label: 'returned damaged', hint: 'damaged lot — not for sale' },
        { value: 'lost', label: 'lost / destroyed', hint: 'no pieces go back to stock' },
      ],
      note: 'The cancellation returns every piece to stock and clears the invoice debt; collections stay counted for the customer. A cancellation is a numbered document with a reason.',
    },
  };

  const today = () => new Date().toISOString().slice(0, 10);
  const suggestion = (prefix) => prefix + String(Date.now()).slice(-6);

  window.cancelFinancialDocument = function ({ kind, id, label, onDone }) {
    const cfg = CONFIG[kind];
    if (!cfg || !id) return;
    const existing = document.getElementById('cancelDocumentModal');
    if (existing) existing.remove();

    const el = document.createElement('div');
    el.id = 'cancelDocumentModal';
    el.className = 'modal-backdrop';
    el.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="cancelDocTitle">
      <div class="modal-head"><div><span class="eyebrow">Cancellation document</span><h3 id="cancelDocTitle">${escapeHtml(cfg.title)}</h3><span>${escapeHtml(label || '')}</span></div><button type="button" class="modal-close" data-close-cancel>×</button></div>
      <form id="cancelDocForm" class="modal-form">
        <label>Cancellation document number*<input name="doc" required maxlength="60" value="${suggestion(cfg.prefix)}" /></label>
        <label>Cancellation date*<input name="date" type="date" required value="${today()}" /><span class="subtext">as day-month-year</span></label>
        ${cfg.outcomes ? `<fieldset class="cancel-outcome" dir="rtl" style="border:1px solid #e2e8f0;border-radius:10px;padding:6px 10px;margin:0;direction:rtl;text-align:right">
          <legend style="font-weight:700;padding:0 6px;font-size:13px">How did the goods come back?*</legend>
          ${cfg.outcomes.map((o) => `<div dir="rtl" style="display:grid;grid-template-columns:auto auto;justify-content:start;column-gap:8px;align-items:baseline;margin:2px 0;direction:rtl">
            <input id="oc-${o.value}" type="radio" name="outcome" value="${o.value}" required style="margin:0;width:auto;align-self:center" />
            <label for="oc-${o.value}" style="display:block;margin:0;padding:0;cursor:pointer;text-align:right;font-weight:600;font-size:13px;line-height:1.5">
              ${escapeHtml(o.label)}<span class="subtext" style="font-weight:400;font-size:11px"> — ${escapeHtml(o.hint)}</span>
            </label>
          </div>`).join('')}
        </fieldset>` : ''}
        <label>Cancellation reason*<textarea name="reason" rows="3" required minlength="3" maxlength="300" placeholder="e.g. wrong amount / the customer paid by mistake / payment to the wrong supplier"></textarea></label>
        <p class="subtext">${escapeHtml(cfg.note || 'The original document is not changed or deleted. The cancellation is a new document that reverses its effect on cash and balances, and it appears in reports.')}</p>
        <div id="cancelDocStatus" class="modal-status"></div>
        <div class="modal-actions"><button type="button" class="button secondary" data-close-cancel>Back</button><button type="submit" class="button">Save cancellation</button></div>
      </form>
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-close-cancel]')) el.remove();
    });

    el.querySelector('#cancelDocForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const status = el.querySelector('#cancelDocStatus');
      const submit = form.querySelector('button[type="submit"]');
      const fd = new FormData(form);
      const reason = String(fd.get('reason') || '').trim();
      const doc = String(fd.get('doc') || '').trim();
      const outcome = String(fd.get('outcome') || '').trim();
      if (cfg.outcomes && !outcome) {
        status.textContent = 'Choose the goods condition first (returned good / returned damaged / lost).';
        status.className = 'modal-status error';
        return;
      }
      if (reason.length < 3) {
        status.textContent = 'Enter the cancellation reason (at least 3 characters).';
        status.className = 'modal-status error';
        return;
      }
      submit.disabled = true;
      status.textContent = 'Saving the cancellation…';
      status.className = 'modal-status info';

      const params = {
        [cfg.idParam]: id,
        p_document_number: doc,
        p_reason: reason,
        [cfg.dateParam || 'p_reversal_date']: String(fd.get('date') || today()),
      };
      if (cfg.outcomes && outcome) params.p_outcome = outcome;
      const db = window.__masna3iClient || client;
      if (!db) {
        status.textContent = 'The app session is not ready.';
        status.className = 'modal-status error';
        submit.disabled = false;
        return;
      }
      const { error } = await db.rpc(cfg.rpc, params);
      if (error) {
        status.textContent = 'Could not cancel: ' + error.message;
        status.className = 'modal-status error';
        submit.disabled = false;
        return;
      }
      status.textContent = 'Cancellation document recorded.';
      status.className = 'modal-status success';
      el.remove();
      if (typeof clearReadCache === 'function') clearReadCache();
      if (typeof onDone === 'function') onDone();
      else if (typeof renderRoute === 'function') renderRoute(true);
    });
  };

  // One shared flow: any cancel button on any screen opens the same document.
  document.addEventListener('click', (event) => {
    const map = [
      ['[data-cancel-expense]', 'expense', 'data-cancel-expense'],
      ['[data-cancel-collection]', 'collection', 'data-cancel-collection'],
      ['[data-cancel-payment]', 'supplier_payment', 'data-cancel-payment'],
      ['[data-cancel-invoice]', 'sale_invoice', 'data-cancel-invoice'],
    ];
    for (const [selector, kind, attr] of map) {
      const btn = event.target.closest(selector);
      if (!btn) continue;
      event.preventDefault();
      window.cancelFinancialDocument({ kind, id: btn.getAttribute(attr), label: btn.getAttribute('data-cancel-label') || '' });
      return;
    }
  }, true);
})();
