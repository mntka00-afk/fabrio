(() => {
  const client = window.__masna3iClient || window.supabase?.createClient?.(
    SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY
  );
  if (!client) return;
  window.__masna3iClient = client;
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&quot;' }[c]));
  const money = (v) => '$' + new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v || 0));
  const minus = (v) => '<bdi dir="ltr">−' + money(Math.abs(Number(v || 0))) + '</bdi>';
  const piecesLabel = (n) => (n === 1 ? 'piece' : n === 2 ? 'two pieces' : n >= 3 && n <= 10 ? 'pieces' : 'piece');

  // Totals in one order for paper and screen: total, ← Return ← Discount ← Net ← Paid ← Balance
  // The invoice block: belongs to this invoice alone
  function invoiceRows(t) {
    const rows = [{ label: 'Total', value: money(t.gross) }];
    if (t.returnCredit > 0) rows.push({ label: 'Return (' + String(t.returnPieces) + ' ' + piecesLabel(t.returnPieces) + ')', value: minus(t.returnCredit), cls: 'deduct' });
    if (t.discountAmount > 0) rows.push({ label: 'Invoice discount', value: minus(t.discountAmount), cls: 'deduct' });
    rows.push({ label: 'Net', value: money(t.net), cls: 'strong' });
    return rows;
  }

  // Customer account block: each line says who owes, and the chain adds up from top to bottom
  function accountRows(t) {
    const net = Number(t.accountNet || 0); // positive = owed, negative = in favour
    const owedTotal = Number(t.accountBilled || 0);
    const prev = Number(t.previousBalance || 0);
    const rows = [
      { label: 'customer owed without this invoice', value: money(prev) },
      { label: 'this invoice' + ((t.returnCredit > 0 || t.discountAmount > 0) ? ' (after return/discount)' : ''), value: money(t.net) },
      { label: 'Total owed', value: money(owedTotal), cls: 'strong' },
      { label: 'Customer paid', value: money(t.accountCollected) },
    ];
    return rows;
  }

  // Last line in plain words: who owes and who is owed
  function balanceSentence(t) {
    const net = Number(t.accountNet || 0);
    const amount = money(Math.abs(net));
    if (Math.abs(net) < 0.005) return 'Account fully settled — nothing outstanding';
    if (net < 0) return 'Balance ' + amount + ' in the customer favour';
    return 'Balance ' + amount + ' owed';
  }

  const rowsHtml = (rows) => rows.map((r) => '<p' + (r.cls ? ' class="' + r.cls + '"' : '') + '><span>' + esc(r.label) + '</span><b>' + r.value + '</b></p>').join('');

  async function printInvoice(id) {
    const { data: inv, error: invError } = await client.from('invoices').select('id,sale_id,invoice_number,invoice_date,agreed_total').eq('id', id).single();
    if (invError) throw invError;
    if (!inv) throw new Error('Invoice not found');
    const [b, l, s, m, c] = await Promise.all([
      client.from('v_invoice_balances').select('*').eq('invoice_id', id).single(),
      client.from('invoice_lines').select('model_id,quantity,unit_price,line_total,agreed_line_total').eq('invoice_id', id),
      client.from('sales').select('customer_id,external_customer_name,notes').eq('id', inv.sale_id).single(),
      client.from('models').select('id,code,name'),
      client.from('customers').select('id,name,phone'),
    ]);
    if (b.error) throw b.error; if (l.error) throw l.error; if (s.error) throw s.error;
    const bal = b.data, sale = s.data, models = m.data || [], customers = c.data || [];
    const customer = sale?.external_customer_name || customers.find((x) => x.id === sale?.customer_id)?.name || 'No customer set';
    const kind = bal.sale_kind === 'clearance_sale' ? 'Clearance sale / discount' : bal.sale_kind === 'return_redelivery' ? 'Return redelivery' : 'Regular sale';
    const hasAgreed = (l.data || []).some((x) => x.agreed_line_total != null) || inv.agreed_total != null;
    const lineRows = (l.data || []).map((x, i) => {
      const md = models.find((z) => z.id === x.model_id);
      const lineAmt = hasAgreed && x.agreed_line_total != null ? '<b>' + money(x.agreed_line_total) + '</b>' : money(x.line_total);
      return '<tr><td>' + String(i + 1) + '</td><td>' + esc(md?.code) + ' — ' + esc(md?.name) + '</td><td>' + String(x.quantity) + '</td><td>' + money(x.unit_price) + '</td><td>' + lineAmt + '</td></tr>';
    }).join('');
    const agreedBlock = inv.agreed_total != null
      ? '<section class="invoice-total" style="margin-top:14px"><p><b>Agreed total:</b> <b>' + money(inv.agreed_total) + '</b></p><p>split across the lines by each line original cost.</p></section>'
      : '';

    // Returns and discounts: two separate documents, each with its own value and name
    let returnDocs = [], discounts = [];
    try {
      const rets = await client.from('returns').select('id,return_number,return_date,notes').eq('sale_id', inv.sale_id).order('return_date');
      returnDocs = rets.data || [];
      if (returnDocs.length) {
        const rl = await client.from('return_lines').select('return_id,quantity,financial_credit_amount').in('return_id', returnDocs.map((d) => d.id));
        const byDoc = new Map();
        (rl.data || []).forEach((row) => {
          const acc = byDoc.get(row.return_id) || { pieces: 0, credit: 0 };
          acc.pieces += Number(row.quantity || 0);
          acc.credit += Number(row.financial_credit_amount || 0);
          byDoc.set(row.return_id, acc);
        });
        returnDocs = returnDocs.map((d) => ({ ...d, pieces: byDoc.get(d.id)?.pieces || 0, credit: byDoc.get(d.id)?.credit || 0 }));
      }
    } catch (e) { /* the main view continues even if returns cannot be loaded */ }
    try {
      const ds = await client.from('sale_discounts').select('id,document_number,discount_date,amount,reason').eq('sale_id', inv.sale_id).order('discount_date');
      discounts = (ds.data || []).map((d) => ({ ...d, amount: Number(d.amount || 0) }));
    } catch (e) { /* the main view continues even if discounts cannot be loaded */ }

    // Reversal documents (discount and return) — they appear as a separate line and the original stays unchanged
    let discountReversals = [], returnReversals = [];
    try {
      if (discounts.length) {
        const dr = await client.from('sale_discount_reversals').select('id,document_number,reversal_date,amount,reason,discount_id').in('discount_id', discounts.map((d) => d.id));
        discountReversals = dr.data || [];
      }
    } catch (e) { /* the view continues */ }
    try {
      if (returnDocs.length) {
        const rr = await client.from('sale_return_reversals').select('id,document_number,reversal_date,amount,reason,return_id').in('return_id', returnDocs.map((d) => d.id));
        returnReversals = rr.data || [];
      }
    } catch (e) { /* the view continues */ }
    const discountReversed = new Set(discountReversals.map((r) => r.discount_id));
    const returnReversed = new Set(returnReversals.map((r) => r.return_id));

    // Customer account: all from one source (the current customer balance), and the chain adds up from top to bottom
    let accountBilled = 0, accountCollected = 0, accountDue = 0, accountCredit = 0, accountNet = 0;
    if (sale?.customer_id) {
      try {
        const cb = await client.from('v_customer_account_balances')
          .select('billed_sales,net_balance,amount_due,customer_credit,collected')
          .eq('customer_id', sale.customer_id).limit(1);
        const bal2 = (cb.data || [])[0];
        if (bal2) {
          accountBilled = Number(bal2.billed_sales || 0);
          accountCollected = Number(bal2.collected || 0);
          accountDue = Number(bal2.amount_due || 0);
          accountCredit = Number(bal2.customer_credit || 0);
          accountNet = Number(bal2.net_balance || 0);
        }
      } catch (e) { /* the invoice prints even if the customer account cannot be loaded */ }
    }

    const t = {
      gross: Number(bal.invoice_total || 0),
      returnPieces: returnDocs.reduce((s2, d) => s2 + Number(d.pieces || 0), 0),
      returnCredit: returnDocs.reduce((s2, d) => s2 + Number(d.credit || 0), 0),
      discountAmount: discounts.reduce((s2, d) => s2 + Number(d.amount || 0), 0),
      accountBilled,
      accountCollected,
      accountDue,
      accountCredit,
      accountNet,
    };
    t.net = Math.max(t.gross - t.returnCredit - t.discountAmount, 0);
    // «owed without this invoice» = total owed now − net of this invoice.
    // (not «before the invoice» — the invoice may be dated earlier than other invoices, so the wording must hold in every case.)
    t.previousBalance = Math.round((accountBilled - t.net) * 100) / 100;
    const rows = invoiceRows(t);
    const accRows = accountRows(t);
    const balanceLine = balanceSentence(t);

    const returnBlock = returnDocs.length
      ? '<section class="invoice-total" style="margin-top:14px"><p><b>Returns on this invoice</b></p></section><table><thead><tr><th>Document number</th><th>Date</th><th>Pieces</th><th>Value</th><th>Reason</th></tr></thead><tbody>'
        + returnDocs.map((d) => '<tr><td><b>' + esc(d.return_number) + '</b> ' + (returnReversed.has(d.id) ? '<small class="rev-flag">(reversed)</small>' : '<button type="button" class="inv-rev" data-rev-return="' + esc(d.id) + '">Reversal</button>') + '</td><td>' + esc(d.return_date || '—') + '</td><td>' + String(d.pieces) + '</td><td>' + money(d.credit) + '</td><td>' + esc(d.notes || '—') + '</td></tr>').join('')
        + '</tbody></table>'
      : '';
    const discountBlock = discounts.length
      ? '<section class="invoice-total" style="margin-top:14px"><p><b>Discounts on this invoice</b></p></section><table><thead><tr><th>Document number</th><th>Date</th><th>Value</th><th>Reason</th></tr></thead><tbody>'
        + discounts.map((d) => '<tr><td><b>' + esc(d.document_number) + '</b> ' + (discountReversed.has(d.id) ? '<small class="rev-flag">(reversed)</small>' : '<button type="button" class="inv-rev" data-rev-discount="' + esc(d.id) + '">Reversal</button>') + '</td><td>' + esc(d.discount_date || '—') + '</td><td>' + money(d.amount) + '</td><td>' + esc(d.reason || '—') + '</td></tr>').join('')
        + '</tbody></table>'
      : '';


    // ===== Invoice identity: the factory comes from settings, and the brand block is fixed in code =====
    const B = window.BRAND || {};
    const CHIOUT = { name: B.name || 'Weftmill', phone: B.supportPhone || '', whatsapp: B.supportWhatsapp || '',
      mark: './weftmill-mark.svg', wordmark: './weftmill-wordmark.svg', qr: '' };
    const factory = window.__masna3iFactory || {};
    const facName = factory.name || 'Factory';
    const facPhones = (Array.isArray(factory.phones) ? factory.phones : []).filter(Boolean);
    const facAddress = factory.address || '';
    const facWa = String(factory.whatsapp || '').replace(/[^0-9]/g, '');
    const makeQr = async (text, width) => {
      try {
        if (!text || !window.QRCode || typeof window.QRCode.toDataURL !== 'function') return '';
        return await window.QRCode.toDataURL(text, { width, margin: 1, errorCorrectionLevel: 'M' });
      } catch (_) { return ''; }
    };
    const uploadedQr = factory.whatsapp_qr_data_url || '';
    const bigQr = uploadedQr || (facWa ? await makeQr('https://wa.me/' + facWa, 520) : '');
    const chioutWa = String(CHIOUT.whatsapp || '').replace(/[^0-9]/g, '');
    const smallQr = CHIOUT.qr || (chioutWa ? await makeQr('https://wa.me/' + chioutWa, 180) : '');
    const factoryBlock = '<div class="inv-factory">'
      + (factory.logo_data_url ? '<img class="inv-logo" src="' + esc(factory.logo_data_url) + '" alt="' + esc(facName) + '" />' : '')
      + '<div class="inv-factory-text"><b class="inv-factory-name">' + esc(facName) + '</b>'
      + facPhones.map((ph) => '<span dir="ltr">' + esc(ph) + '</span>').join('')
      + (facAddress ? '<small>' + esc(facAddress) + '</small>' : '')
      + '</div></div>';
    // ETA placeholders: printed only when a real value exists, so today's invoices are unchanged.
    const taxReg = String(factory.tax_registration_number || '').trim();
    const etaQr = factory.eta_qr_data_url || '';
    const taxBlock = (taxReg || etaQr)
      ? '<div class="inv-tax">'
        + (taxReg ? '<span>Tax reg. no: <b>' + esc(taxReg) + '</b></span>' : '')
        + (etaQr ? '<img src="' + esc(etaQr) + '" alt="ETA QR" />' : '')
        + '</div>'
      : '';
    const chioutBlock = '<aside class="inv-chiout">'
      + '<div class="inv-chiout-brand">'
      + (CHIOUT.mark ? '<img class="inv-chiout-mark" src="' + CHIOUT.mark + '" alt="" onerror="this.style.display=\'none\'" />' : '')
      + (CHIOUT.wordmark ? '<img class="inv-chiout-word" src="' + CHIOUT.wordmark + '" alt="' + esc(CHIOUT.name) + '" onerror="this.style.display=\'none\'" />' : '<b>' + esc(CHIOUT.name) + '</b>')
      + '</div>'
      + (CHIOUT.phone ? '<span dir="ltr">' + esc(CHIOUT.phone) + '</span>' : '')
      + (smallQr ? '<img class="inv-chiout-qr" src="' + smallQr + '" alt="' + esc(CHIOUT.name) + ' WhatsApp" onerror="this.style.display=\'none\'" />' : '')
      + '</aside>';
    // No QR configured means no block at all: an empty dashed box on a customer document looks broken.
    const waBlock = bigQr
      ? '<div class="inv-wa"><img src="' + bigQr + '" alt="Factory WhatsApp" /><span>Scan the code and message us on WhatsApp</span></div>'
      : '';
    const pageFooter = '<div class="invoice-print-repeat">' + esc(facName) + ' — Sale invoice no. ' + esc(inv.invoice_number) + ' — ' + esc(inv.invoice_date) + '</div>';
    const a4 = pageFooter + '<article class="invoice-sheet a4" dir="ltr"><header class="inv-head">' + factoryBlock + '<div class="inv-title"><h1>Sale invoice</h1><p>No.: <b>' + esc(inv.invoice_number) + '</b></p><p>Date: ' + esc(inv.invoice_date) + '</p><p>Type: ' + kind + '</p></div>' + chioutBlock + '</header>' + taxBlock + waBlock
      + '<section class="invoice-info"><div><small>Customer</small><b>' + esc(customer) + '</b></div><div><small>Total</small><b>' + money(t.gross) + '</b></div></section>'
      + '<table class="inv-lines"><thead><tr><th>#</th><th>Style</th><th>Quantity</th><th>Piece price</th><th>Total</th></tr></thead><tbody>' + lineRows + '</tbody></table>'
      + agreedBlock
      + '<div class="inv-bottom">'
      + '<section class="invoice-total inv-details"><p class="inv-block-title">Invoice details</p>' + rowsHtml(rows) + '</section>'
      + (sale?.customer_id ? '<section class="invoice-total inv-account"><p class="inv-block-title">Customer account</p>' + rowsHtml(accRows) + '<p class="inv-balance">' + esc(balanceLine) + '</p></section>' : '')
      + '</div>'
      + returnBlock + (returnReversals.length ? '<table style="margin-top:10px"><thead><tr><th>Return reversal</th><th>Date</th><th>Value</th><th>Reason</th></tr></thead><tbody>' + returnReversals.map((r) => '<tr><td><b>' + esc(r.document_number) + '</b></td><td>' + esc(r.reversal_date || '—') + '</td><td>' + money(r.amount) + '</td><td>' + esc(r.reason || '—') + '</td></tr>').join('') + '</tbody></table>' : '')
      + discountBlock + (discountReversals.length ? '<table style="margin-top:10px"><thead><tr><th>Discount reversal</th><th>Date</th><th>Value</th><th>Reason</th></tr></thead><tbody>' + discountReversals.map((r) => '<tr><td><b>' + esc(r.document_number) + '</b></td><td>' + esc(r.reversal_date || '—') + '</td><td>' + money(r.amount) + '</td><td>' + esc(r.reason || '—') + '</td></tr>').join('') + '</tbody></table>' : '')
      + (sale?.notes ? '<div class="invoice-note"><b>Notes:</b> ' + esc(sale.notes) + '</div>' : '')
      + '<footer><span class="inv-pages"></span> Weftmill — Reprinting does not create a new movement. The return, the discount and the invoice cancellation are separate documents. The invoice block belongs to this invoice alone, and the customer account block adds up from top to bottom: what was owed without this invoice, + this invoice = the total owed, minus what they paid, = Balance.</footer></article>';

    const thermalRows = '<table class="th-lines"><thead><tr><th>Item</th><th>Qty</th><th>Value</th></tr></thead><tbody>'
      + (l.data || []).map((x) => {
        const md = models.find((z) => z.id === x.model_id);
        const amt = hasAgreed && x.agreed_line_total != null ? x.agreed_line_total : x.line_total;
        return '<tr><td>' + esc(md?.code || '—') + '</td><td>' + String(x.quantity) + '</td><td>' + money(amt) + '</td></tr>';
      }).join('') + '</tbody></table>';
    const thermal = '<article class="invoice-sheet thermal" dir="ltr"><header class="th-head">'
      + (factory.logo_data_url ? '<img class="inv-logo th-logo" src="' + esc(factory.logo_data_url) + '" alt="' + esc(facName) + '" />' : '')
      + '<b>' + esc(facName) + '</b>' + facPhones.slice(0, 2).map((ph) => '<small dir="ltr">' + esc(ph) + '</small>').join('') + '</header>'
      + (bigQr ? '<div class="th-wa"><img src="' + bigQr + '" alt="Factory WhatsApp" /><span>WhatsApp</span></div>' : '')
      + '<div class="th-chiout">'
        + '<div class="th-chiout-brand">'
        + (CHIOUT.mark ? '<img class="th-chiout-mark" src="' + CHIOUT.mark + '" alt="" onerror="this.style.display=\'none\'" />' : '')
        + (CHIOUT.wordmark ? '<img class="th-chiout-word" src="' + CHIOUT.wordmark + '" alt="' + esc(CHIOUT.name) + '" onerror="this.style.display=\'none\'" />' : '<b>' + esc(CHIOUT.name) + '</b>')
        + '</div>'
        + (CHIOUT.phone ? '<span dir="ltr">' + esc(CHIOUT.phone) + '</span>' : '')
        + (smallQr ? '<img class="th-chiout-qr" src="' + smallQr + '" alt="' + esc(CHIOUT.name) + ' WhatsApp" onerror="this.style.display=\'none\'" />' : '')
      + '</div>'
      + '<div class="th-meta"><p>Sale invoice no. <b>' + esc(inv.invoice_number) + '</b></p><p>Date: ' + esc(inv.invoice_date) + '</p><p>Customer: ' + esc(customer) + '</p></div>'
      + thermalRows
      + '<div class="th-totals">' + rowsHtml(rows) + '</div>'
      + (sale?.customer_id ? '<div class="th-totals">' + rowsHtml(accRows) + '<p class="th-balance">' + esc(balanceLine) + '</p></div>' : '')
      + '<footer>Reprinting does not create a new movement.</footer></article>';

    document.getElementById('invoicePrintRoot')?.remove();
    document.body.classList.remove('view-thermal');
    document.body.insertAdjacentHTML('beforeend', '<div id="invoicePrintRoot" class="invoice-print-overlay"><div class="invoice-print-tools"><button id="closePrint">Close</button><button id="invoiceSaleReturn">Return</button><button id="invoiceSaleDiscount">Discount</button><button id="toggleThermal">Thermal preview</button><button id="doPrint">Print A4</button><button id="doPrintThermal">Print thermal</button></div>' + a4 + thermal + '</div>');
    const root = document.getElementById('invoicePrintRoot');
    // Fit the A4 sheet to narrow screens so nothing is cut off on a phone.
    (() => {
      const sheet = root.querySelector('.invoice-sheet.a4');
      if (!sheet) return;
      const avail = (root.clientWidth || window.innerWidth) - 16;
      const scale = Math.min(1, avail / 794);
      if (scale < 1) root.style.setProperty('--fit-scale', scale.toFixed(3));
    })();
    (() => {
      const sheet = root.querySelector('.invoice-sheet.a4');
      const pagesEl = sheet?.querySelector('.inv-pages');
      if (!sheet || !pagesEl) return;
      // Page count = Sheet content ÷ the usable area inside the same margins.
      // (it used to compare the full sheet height — which is always 297mm because of min-height — with the usable area,
      // so it reported two pages for any invoice even when it fit on one page.)
      const mmPx = 96 / 25.4;
      const cs = getComputedStyle(sheet);
      const padTop = parseFloat(cs.paddingTop) || 0;
      const padBottom = parseFloat(cs.paddingBottom) || 0;
      const pageContent = (297 * mmPx) - padTop - padBottom;
      const h = Math.max(0, sheet.scrollHeight - padTop - padBottom);
      const pages = Math.max(1, Math.ceil((h - 1) / pageContent));
      const ar = (n) => String(n).replace(/[0-9]/g, (d) => '0123456789'[Number(d)]);
      if (pages > 1) pagesEl.textContent = 'Page 1 of ' + ar(pages) + ' — ';
    })();
    document.getElementById('closePrint').onclick = () => { document.body.classList.remove('view-thermal'); document.getElementById('invoicePrintRoot')?.remove(); };
    document.getElementById('invoiceSaleReturn').onclick = () => {
      if (typeof window.openSaleDiscountReturn !== 'function') { alert('The return screen is not ready.'); return; }
      document.getElementById('invoicePrintRoot')?.remove();
      window.openSaleDiscountReturn({ invoiceId: inv.id, onDone: () => printInvoice(id) });
    };
    document.getElementById('invoiceSaleDiscount').onclick = () => {
      if (typeof window.openSaleDiscount !== 'function') { alert('The discount screen is not ready.'); return; }
      document.getElementById('invoicePrintRoot')?.remove();
      window.openSaleDiscount({ invoiceId: inv.id, onDone: () => printInvoice(id) });
    };
    document.getElementById('toggleThermal').onclick = (e) => {
      const on = document.body.classList.toggle('view-thermal');
      e.currentTarget.textContent = on ? 'Preview A4' : 'Thermal preview';
    };
    root.querySelectorAll('[data-rev-return]').forEach((btn) => {
      btn.onclick = async () => {
        const num = prompt('Return reversal document number:');
        if (!num) return;
        const reason = prompt('Return reversal reason (at least 3 characters):');
        if (!reason) return;
        const { error } = await client.rpc('post_sale_return_reversal', { p_return_id: btn.dataset.revReturn, p_document_number: num, p_reason: reason, p_reversal_date: new Date().toISOString().slice(0, 10) });
        if (error) { alert('rejected: ' + error.message); return; }
        printInvoice(id);
      };
    });
    root.querySelectorAll('[data-rev-discount]').forEach((btn) => {
      btn.onclick = async () => {
        const num = prompt('Discount reversal document number:');
        if (!num) return;
        const reason = prompt('Discount reversal reason (at least 3 characters):');
        if (!reason) return;
        const { error } = await client.rpc('post_sale_discount_reversal', { p_discount_id: btn.dataset.revDiscount, p_document_number: num, p_reason: reason, p_reversal_date: new Date().toISOString().slice(0, 10) });
        if (error) { alert('rejected: ' + error.message); return; }
        printInvoice(id);
      };
    });
    const doPrint = (mode) => {
      document.getElementById('invoicePageSize')?.remove();
      const st = document.createElement('style');
      st.id = 'invoicePageSize';
      if (mode === 'thermal') {
        document.body.classList.add('view-thermal');
        const th = document.querySelector('#invoicePrintRoot .invoice-sheet.thermal');
        const px = th ? th.getBoundingClientRect().height : 0;
        const hmm = Math.max(60, Math.ceil((px * 25.4) / 96) + 8);
        st.textContent = '@page{size:80mm ' + hmm + 'mm;margin:0}';
      } else {
        st.textContent = '@page{size:A4;margin:8mm}';
      }
      document.head.appendChild(st);
      document.body.classList.remove('printing-invoice', 'printing-thermal');
      document.body.classList.add(mode === 'thermal' ? 'printing-thermal' : 'printing-invoice');
      window.print();
      setTimeout(() => document.body.classList.remove('printing-invoice', 'printing-thermal'), 400);
    };
    document.getElementById('doPrint').onclick = () => doPrint('a4');
    document.getElementById('doPrintThermal').onclick = () => doPrint('thermal');
  }
  window.__printMasna3iInvoice = printInvoice;
})();
