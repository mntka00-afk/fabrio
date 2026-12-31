(() => {
  if (!document.getElementById('app')) return;

  async function invoicesView() {
    const [balances, customers] = await Promise.all([
      fetchOne('v_invoice_balances', 'invoice_id,invoice_number,invoice_date,customer_id,invoice_total,net_total,is_cancelled,sale_kind'),
      fetchOne('customers', 'id,name'),
    ]);

    const kind = (value) => value === 'clearance_sale'
      ? 'Clearance sale'
      : value === 'return_redelivery'
        ? 'Return redelivery'
        : 'Regular sale';

    const rows = balances.map((r) => {
      const customer = customers.find((c) => c.id === r.customer_id)?.name || '—';
      return `<tr>
        <td><b>${escapeHtml(r.invoice_number)}</b></td>
        <td>${escapeHtml(customer)}</td>
        <td>${escapeHtml(r.invoice_date || '—')}</td>
        <td>${escapeHtml(kind(r.sale_kind))}</td>
        <td><b>${money(r.invoice_total)}</b></td>
        <td>${r.is_cancelled ? '<span class="status-pill neutral">Cancelled</span>' : money(r.net_total)}</td>
        <td><button type="button" class="button secondary" data-print-invoice="${escapeHtml(r.invoice_id)}">View / print</button>${r.sale_kind === 'normal_sale' ? ` <button type="button" class="table-button" data-edit-invoice="${escapeHtml(r.invoice_id)}">Edit</button>` : ''}${(r.sale_kind === 'clearance_sale' || r.is_cancelled) ? '' : ` <button type="button" class="table-button" data-cancel-invoice="${escapeHtml(r.invoice_id)}" data-cancel-label="${escapeHtml(r.invoice_number)}">Cancel</button>`}</td>
      </tr>`;
    });

    document.getElementById('view').innerHTML = `
      <div class="hero"><div><h2>Invoices</h2><p>Documents, sales invoices, details and printing.</p></div></div>
      <div class="panel invoice-rule"><b>Accounting rule:</b> the invoice is the document of record; actual money is recorded on the customer account.</div>
      <div class="panel">${table(['Invoice no.','Customer','Date','Sale type','Total','Net','Action'], rows, 'No invoices yet.')}</div>`;

    document.querySelectorAll('[data-print-invoice]').forEach((button) => button.addEventListener('click', () => {
      const fn = window.__printMasna3iInvoice;
      if (typeof fn === 'function') fn(button.dataset.printInvoice);
      else setStatus('The invoice view is not ready.', 'error');
    }));
  }

  window.invoicesView = invoicesView;
})();