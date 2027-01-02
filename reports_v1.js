(() => {
  const client = window.__masna3iClient || window.supabase?.createClient?.(
    SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY
  );
  if (!client) return;
  window.__masna3iClient = client;

  const iso = (d) => d.toISOString().slice(0, 10);
  const monthAgo = () => { const d = new Date(); d.setDate(d.getDate() - 29); return iso(d); };
  const today = () => iso(new Date());
  const sum = (rows, key) => rows.reduce((t, r) => t + Number(r?.[key] || 0), 0);
  const days = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 86400000));

  function drillModal(title, subtitle, rows, emptyText) {
    document.getElementById('drillModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'drillModal';
    wrap.className = 'modal-backdrop';
    const body = rows.length
      ? rows.map((r, i) => `<tr>
          <td>${i + 1}</td>
          <td><b>${escapeHtml(r.label)}</b>${r.sub ? `<br><span class="subtext">${escapeHtml(r.sub)}</span>` : ''}</td>
          <td>${r.value}</td>
          <td>${r.action ? `<button class="table-button" ${r.action}>Details</button>` : ''}</td>
        </tr>`).join('')
      : '';
    wrap.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true">
      <div class="modal-head"><div><h3>${escapeHtml(title)}</h3><span>${escapeHtml(subtitle || '')}</span></div><button class="modal-close" data-drill-close>×</button></div>
      ${rows.length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>Line</th><th>Value</th><th></th></tr></thead><tbody>${body}</tbody></table></div>` : `<div class="empty-state"><b>${escapeHtml(emptyText || 'No data in the selected period.')}</b></div>`}
    </div>`;
    document.body.appendChild(wrap);
    wrap.querySelectorAll('[data-drill-close]').forEach((b) => b.onclick = () => wrap.remove());
    wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
  }

  function drillInvoice(id) {
    if (typeof window.__printMasna3iInvoice === 'function') window.__printMasna3iInvoice(id);
  }
  function drillCustomer(id) {
    if (typeof window.__openCustomerAccount === 'function') window.__openCustomerAccount(id);
    else setStatus('The customer account screen is not ready.', 'error');
  }

  async function load(from, to) {
    const q = (p) => p;
    const [daily, models, inventory, customers, suppliers, dq, ready, wip, money, clearance, invoices, salesRows, purchases, movements, expenses, returnsRows, returnLinesRows, discountRows, discountReversalRows] = await Promise.all([
      client.from('v_reporting_daily_financials').select('report_date,normal_sales,clearance_sales,return_redelivery_sales,gross_sales,return_credits,net_sales,historical_cogs,returned_cogs,net_cogs,gross_margin,collections,fixed_expenses,variable_expenses,operating_expenses').gte('report_date', from).lte('report_date', to).order('report_date'),
      client.from('v_model_sales_performance').select('report_date,sale_kind,model_id,model_code,model_name,pieces,sales_amount,historical_cogs').gte('report_date', from).lte('report_date', to),
      client.from('v_inventory_valuation').select('material_id,code,name,kind,unit,current_quantity,minimum_stock,inventory_value').order('code'),
      client.from('v_customer_account_balances').select('customer_id,name,net_balance,amount_due,customer_credit'),
      client.from('v_supplier_account_balances').select('supplier_id,name,payable_balance,purchases,payments'),
      client.from('v_reporting_data_quality').select('issue_code,issue_count'),
      client.from('v_ready_balances').select('model_id,model_code,model_name,ready_pieces'),
      client.from('v_wip_balances').select('model_id,model_code,model_name,wip_pieces'),
      client.from('v_money_balances').select('account_id,name,kind,active,balance').eq('active', true),
      client.from('v_reporting_daily_clearance').select('report_date,clearance_sales,clearance_cogs,clearance_result').gte('report_date', from).lte('report_date', to),
      client.from('v_invoice_balances').select('invoice_id,invoice_number,invoice_date,customer_id,invoice_total,net_total,returned_credit_total,is_cancelled,sale_kind'),
      client.from('v_sales_report').select('invoice_id,invoice_number,invoice_date,customer_id,sale_kind,pieces,sales_amount').gte('invoice_date', from).lte('invoice_date', to),
      client.from('v_purchase_totals').select('purchase_invoice_id,supplier_id,total_amount'),
      client.from('money_movements').select('id,account_id,direction,amount,source_type,movement_date,reference,notes').gte('movement_date', from).lte('movement_date', to),
      client.from('expenses').select('id,expense_number,expense_date,amount,cost_type,account_id,description').gte('expense_date', from).lte('expense_date', to),
      client.from('returns').select('id,return_number,return_date,sale_id,notes,customer_note').gte('return_date', from).lte('return_date', to),
      client.from('return_lines').select('return_id,financial_credit_amount'),
      client.from('sale_discounts').select('id,document_number,discount_date,amount,reason,sale_id').gte('discount_date', from).lte('discount_date', to),
      client.from('sale_discount_reversals').select('id,document_number,reversal_date,amount,reason,discount_id').gte('reversal_date', from).lte('reversal_date', to)
    ]);
    [daily, models, inventory, customers, suppliers, dq, ready, wip, money, clearance, invoices, salesRows, purchases, movements, expenses, returnsRows, returnLinesRows, discountRows, discountReversalRows]
      .forEach((r) => { if (r.error) throw r.error; });
    return {
      daily: daily.data || [], models: models.data || [], inventory: inventory.data || [],
      customers: customers.data || [], suppliers: suppliers.data || [], dq: dq.data || [],
      ready: ready.data || [], wip: wip.data || [], money: money.data || [],
      clearance: clearance.data || [], invoices: invoices.data || [], salesRows: salesRows.data || [],
      purchases: purchases.data || [], movements: movements.data || [], expenses: expenses.data || [],
      returns: returnsRows.data || [],
      returnLines: returnLinesRows.data || [],
      discounts: discountRows.data || [],
      discountReversals: discountReversalRows.data || []
    };
  }

  let cache = null;

  async function render(from = monthAgo(), to = today()) {
    try {
      const d = await load(from, to);
      cache = d;

      const netSales = sum(d.daily, 'net_sales');
      const grossSales = sum(d.daily, 'gross_sales');
      const netCogs = sum(d.daily, 'net_cogs');
      const grossMargin = sum(d.daily, 'gross_margin');
      const collected = sum(d.daily, 'collections');
      const fixed = sum(d.daily, 'fixed_expenses');
      const variable = sum(d.daily, 'variable_expenses');
      const returnCredits = sum(d.daily, 'return_credits');
      const returnedCogs = sum(d.daily, 'returned_cogs');
      const clrSales = sum(d.clearance, 'clearance_sales');
      const clrCogs = sum(d.clearance, 'clearance_cogs');
      const clrResult = sum(d.clearance, 'clearance_result');

      const customerDue = d.customers.reduce((t, r) => t + Number(r.amount_due || 0), 0);
      const supplierDue = d.suppliers.reduce((t, r) => t + Math.max(Number(r.payable_balance || 0), 0), 0);
      const cashBank = d.money.reduce((t, r) => t + Number(r.balance || 0), 0);
      const readyPieces = sum(d.ready, 'ready_pieces');
      const wipPieces = sum(d.wip, 'wip_pieces');
      const inventoryValue = sum(d.inventory, 'inventory_value');
      const lowStock = d.inventory.filter((r) => r.minimum_stock != null && Number(r.current_quantity || 0) <= Number(r.minimum_stock)).length;
      const qualityIssues = sum(d.dq, 'issue_count');

      // Net Profit = Gross margin (sales − cost of sales) − Variable expenses − Fixed expenses
      // reversed discounts are added back to the reversed net profit (not deducted twice)
      const discountTotal = sum(d.discounts, 'amount') - sum(d.discountReversals, 'amount');
      const profit = grossMargin - variable - fixed - discountTotal;

      // Best customer by value and by quantity
      const byCustomer = new Map();
      d.salesRows.forEach((r) => {
        if (!r.customer_id) return;
        const cur = byCustomer.get(r.customer_id) || { amount: 0, pieces: 0, name: d.customers.find((c) => c.customer_id === r.customer_id)?.name || 'customer' };
        cur.amount += Number(r.sales_amount || 0);
        cur.pieces += Number(r.pieces || 0);
        byCustomer.set(r.customer_id, cur);
      });
      const customerList = [...byCustomer.entries()].map(([id, v]) => ({ id, ...v }));
      const bestCustomerAmount = customerList.slice().sort((a, b) => b.amount - a.amount)[0];
      const bestCustomerPieces = customerList.slice().sort((a, b) => b.pieces - a.pieces)[0];

      // Best supplier by purchases
      const bySupplier = new Map();
      d.purchases.forEach((p) => {
        const cur = bySupplier.get(p.supplier_id) || { amount: 0, name: d.suppliers.find((s) => s.supplier_id === p.supplier_id)?.name || 'supplier' };
        cur.amount += Number(p.total_amount || 0);
        bySupplier.set(p.supplier_id, cur);
      });
      const bestSupplier = [...bySupplier.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.amount - a.amount)[0];

      // Highest and oldest debt
      const owingCustomers = d.customers.filter((c) => Number(c.amount_due || 0) > 0).sort((a, b) => Number(b.amount_due) - Number(a.amount_due));
      const owingIds = new Set(d.customers.filter((c) => Number(c.amount_due || 0) > 0).map((c) => c.customer_id));
      const openInvoices = d.invoices
        .filter((i) => !i.is_cancelled && Number(i.net_total || 0) > 0 && i.sale_kind !== 'return_redelivery' && owingIds.has(i.customer_id))
        .sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date)));

      // Best-selling style + Slow-moving goods
      const byModel = new Map();
      d.models.forEach((r) => {
        if (r.sale_kind === 'return_redelivery') return;
        const cur = byModel.get(r.model_id) || { pieces: 0, amount: 0, code: r.model_code, name: r.model_name };
        cur.pieces += Number(r.pieces || 0);
        cur.amount += Number(r.sales_amount || 0);
        byModel.set(r.model_id, cur);
      });
      const modelList = [...byModel.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.pieces - a.pieces);
      const soldModelIds = new Set(d.salesRows.length ? d.models.filter((m) => m.sale_kind !== 'return_redelivery').map((m) => m.model_id) : []);
      const deadStock = d.ready.filter((r) => Number(r.ready_pieces || 0) > 0 && !soldModelIds.has(r.model_id));

      // Cash movements
      const cashIn = d.movements.filter((m) => m.direction === 'in').reduce((t, m) => t + Number(m.amount || 0), 0);
      const cashOut = d.movements.filter((m) => m.direction === 'out').reduce((t, m) => t + Number(m.amount || 0), 0);

      const warnings = qualityIssues
        ? `<div class="panel note-panel" style="margin-bottom:14px"><h3>Data quality alert</h3><p>there is ${qty(qualityIssues)} There is a problem with the report quality indicators. Do not rely on the results until it is closed.</p></div>`
        : '';

      const clickCard = (icon, label, value, meta, drill) =>
        `<div class="stat-card" style="cursor:pointer" data-drill="${escapeHtml(drill)}">
           <div class="stat-icon">${icon}</div><div><span>${label}</span><strong>${value}</strong><small>${meta}</small></div>
         </div>`;

      document.getElementById('view').innerHTML = `
        <div class="hero"><div><h2>Decision centre</h2><p>Every number here is clickable — it opens the document or account behind it. The numbers come from the original movements in the selected period.</p></div>
          <div class="hero-actions">
            <input type="date" id="reportFrom" value="${from}" class="inline-input" style="width:auto;min-width:168px" />
            <input type="date" id="reportTo" value="${to}" class="inline-input" style="width:auto;min-width:168px" />
            <button class="button secondary" id="applyReportFilter">Refresh period</button>
          </div>
        </div>
        ${warnings}
        <div class="stats-grid">
          ${clickCard('↗', 'Net sales', money(netSales), 'Click to view invoices', 'sales')}
          ${clickCard('✓', 'Collections', money(collected), 'Click to view collections', 'collections')}
          ${clickCard('●', 'Customer debt', money(customerDue), `${qty(owingCustomers.length)} customer debtor`, 'customers')}
          ${clickCard('▰', 'Supplier debt', money(supplierDue), 'Click to view suppliers', 'suppliers')}
        </div>
        <div class="stats-grid">
          ${clickCard('▣', 'Cash and bank', moneyWithSign(cashBank), isNegativeMoney(cashBank) ? 'negative balance — cash is overdrawn' : 'Click for cash movements', 'cash')}
          ${clickCard('◈', 'Stock value', money(inventoryValue), `${qty(lowStock)} items at minimum`, 'inventory')}
          ${clickCard('◫', 'In progress (WIP)', `${qty(wipPieces)} piece`, 'click for details', 'wip')}
          ${clickCard('◆', 'Ready for sale', `${qty(readyPieces)} piece`, 'click for details', 'ready')}
        </div>

        <div class="two-col">
          <div class="panel">
            <div class="panel-head"><div><h3>Net profit for the period</h3><span>Net sales − Cost of sales − Variable expenses − Fixed expenses − discounts. Click any line to view its documents.</span></div><strong>${moneyWithSign(profit)}</strong></div>
            <div class="report-line" data-drill="sales"><span>Net sales</span><b>${money(netSales)}</b></div>
            <div class="report-line" data-drill="cogs"><span>− Cost of sales (at the cost when sold)</span><b>${money(netCogs)}</b></div>
            <div class="report-line" data-drill="sale-discounts"><span>− Discounts on Invoices</span><b>${money(discountTotal)}</b></div>
            <div class="report-line" data-drill="expenses-variable"><span>− Variable expenses</span><b>${money(variable)}</b></div>
            <div class="report-line" data-drill="expenses-fixed"><span>− Fixed expenses</span><b>${money(fixed)}</b></div>
            <div class="report-line total"><span>Net Profit</span><b>${moneyWithSign(profit)}</b></div>
            <p class="subtext" style="margin-top:8px">Margin Total = Net sales − Cost of sales = ${money(grossMargin)}</p>
          </div>
          <div class="panel">
            <div class="panel-head"><div><h3>Discount and clearance</h3><span>each one on its own line.</span></div></div>
            <div class="report-line" data-drill="discounts"><span>Return (pieces came back)</span><b>${money(returnCredits)}</b></div>
            <div class="report-line" data-drill="sale-discounts"><span>Invoice discount (no pieces)</span><b>${money(discountTotal)}</b></div>
            <div class="report-line" data-drill="discounts"><span>Cost of returned goods (reversed)</span><b>${money(returnedCogs)}</b></div>
            <div class="report-line" data-drill="clearance"><span>Clearance revenue</span><b>${money(clrSales)}</b></div>
            <div class="report-line" data-drill="clearance"><span>Clearance cost</span><b>${money(clrCogs)}</b></div>
            <div class="report-line total" data-drill="clearance"><span>Clearance result</span><b>${moneyWithSign(clrResult)}</b></div>
          </div>
        </div>

        <div class="three-col">
          <div class="panel">
            <h3>Best customer</h3>
            <div class="report-line" data-drill="best-customer-amount"><span>by value</span><b>${bestCustomerAmount ? escapeHtml(bestCustomerAmount.name) + ' — ' + money(bestCustomerAmount.amount) : '—'}</b></div>
            <div class="report-line" data-drill="best-customer-pieces"><span>by quantity</span><b>${bestCustomerPieces ? escapeHtml(bestCustomerPieces.name) + ' — ' + qty(bestCustomerPieces.pieces) + ' piece' : '—'}</b></div>
          </div>
          <div class="panel">
            <h3>Best supplier</h3>
            <div class="report-line" data-drill="best-supplier"><span>by purchases</span><b>${bestSupplier ? escapeHtml(bestSupplier.name) + ' — ' + money(bestSupplier.amount) : '—'}</b></div>
          </div>
          <div class="panel">
            <h3>Cash movements</h3>
            <div class="report-line" data-drill="cash"><span>in</span><b>${money(cashIn)}</b></div>
            <div class="report-line" data-drill="cash"><span>out</span><b>${money(cashOut)}</b></div>
            <div class="report-line total" data-drill="cash"><span>Net</span><b>${moneyWithSign(cashIn - cashOut)}</b></div>
          </div>
        </div>

        <div class="two-col">
          <div class="panel">
            <h3>Debt</h3>
            <div class="report-line" data-drill="top-debt"><span>Highest debt</span><b>${owingCustomers[0] ? escapeHtml(owingCustomers[0].name) + ' — ' + money(owingCustomers[0].amount_due) : '—'}</b></div>
            <div class="report-line" data-drill="oldest-debt"><span>Oldest debt</span><b>${openInvoices[0] ? escapeHtml(openInvoices[0].invoice_number) + ' — ' + escapeHtml(openInvoices[0].invoice_date) + ' (' + days(openInvoices[0].invoice_date, to) + ' day)' : '—'}</b></div>
          </div>
          <div class="panel">
            <h3>Styles</h3>
            <div class="report-line" data-drill="top-model"><span>Best-selling style</span><b>${modelList[0] ? escapeHtml(modelList[0].code) + ' — ' + qty(modelList[0].pieces) + ' piece' : '—'}</b></div>
            <div class="report-line" data-drill="dead-stock"><span>Slow-moving goods (ready, not sold in the period)</span><b>${deadStock.length ? qty(deadStock.reduce((t, r) => t + Number(r.ready_pieces || 0), 0)) + ' piece' : 'none'}</b></div>
          </div>
        </div>

        <div class="panel" style="margin-top:14px">
          <div class="panel-head"><div><h3>Daily indicators</h3><span>Click any day to view its movements.</span></div></div>
          ${table(['Date', 'Net sales', 'Net COGS', 'Margin', 'Collections'], d.daily.map((r) => `<tr data-drill="day-${escapeHtml(r.report_date)}" style="cursor:pointer"><td><b>${escapeHtml(r.report_date)}</b></td><td>${money(r.net_sales)}</td><td>${money(r.net_cogs)}</td><td>${moneyWithSign(r.gross_margin)}</td><td>${money(r.collections)}</td></tr>`), 'No money movements in the period.')}
        </div>
      `;

      document.getElementById('applyReportFilter').onclick = async () => {
        const a = document.getElementById('reportFrom').value;
        const b = document.getElementById('reportTo').value;
        if (!a || !b || a > b) { setStatus('Check the date range.', 'error'); return; }
        await render(a, b);
      };

      // Clicking any number opens what is behind it
      document.getElementById('view').querySelectorAll('[data-drill]').forEach((el) => {
        el.addEventListener('click', (ev) => {
          ev.preventDefault();
          openDrill(el.dataset.drill);
        });
      });
    } catch (error) {
      setStatus(`Could not load the reports: ${error.message}`, 'error');
    }
  }

  function openDrill(kind) {
    const d = cache;
    if (!d) return;
    if (kind === 'sales') {
      return drillModal('Invoices', 'every invoice in the period — click details to view the invoice', d.salesRows.map((r) => ({
        label: r.invoice_number, sub: `${r.invoice_date} — ${d.customers.find((c) => c.customer_id === r.customer_id)?.name || 'No customer set'}`, value: money(r.sales_amount),
        action: `data-drill-invoice="${escapeHtml(r.invoice_id)}"`
      })));
    }
    if (kind === 'collections') {
      const rows = d.movements.filter((m) => m.source_type === 'collection').map((m) => ({ label: m.reference || 'Collection', sub: `${m.movement_date} — ${d.money.find((a) => a.account_id === m.account_id)?.name || ''}`, value: money(m.amount) }));
      return drillModal('Collections', 'collection movements in the period', rows);
    }
    if (kind === 'customers' || kind === 'top-debt') {
      const rows = d.customers.filter((c) => Number(c.amount_due || 0) > 0).sort((a, b) => Number(b.amount_due) - Number(a.amount_due)).map((c) => ({
        label: c.name, sub: `balance in the customer favour: ${money(c.customer_credit)}`, value: money(c.amount_due), action: `data-drill-customer="${escapeHtml(c.customer_id)}"`
      }));
      return drillModal('Customer debt', 'highest first', rows);
    }
    if (kind === 'suppliers') {
      const rows = d.suppliers.filter((s) => Number(s.payable_balance || 0) > 0).sort((a, b) => Number(b.payable_balance) - Number(a.payable_balance)).map((s) => ({
        label: s.name, sub: `Purchases ${money(s.purchases)} — Payments ${money(s.payments)}`, value: money(s.payable_balance)
      }));
      return drillModal('Supplier debt', '', rows);
    }
    if (kind === 'cash') {
      const rows = d.movements.slice().sort((a, b) => String(b.movement_date).localeCompare(String(a.movement_date))).map((m) => ({
        label: m.reference || m.source_type, sub: `${m.movement_date} — ${d.money.find((a) => a.account_id === m.account_id)?.name || ''} — ${m.notes || ''}`,
        value: `<span class="${m.direction === 'in' ? '' : 'amount-negative'}">${m.direction === 'in' ? '+' : '−'} ${money(m.amount)}</span>`
      }));
      return drillModal('Cash movements', 'movements in the period', rows);
    }
    if (kind === 'inventory') {
      const rows = d.inventory.filter((r) => Number(r.current_quantity || 0) > 0 || Number(r.inventory_value || 0) > 0).map((r) => ({
        label: `${r.code} — ${r.name}`, sub: `${qty(r.current_quantity)} ${r.unit}${r.minimum_stock != null ? ' — Minimum ' + qty(r.minimum_stock) : ''}`, value: money(r.inventory_value)
      }));
      return drillModal('Inventory', 'quantity and value from the layers', rows);
    }
    if (kind === 'wip') {
      const rows = d.wip.filter((r) => Number(r.wip_pieces || 0) > 0).map((r) => ({ label: `${r.model_code} — ${r.model_name}`, sub: '', value: `${qty(r.wip_pieces)} piece` }));
      return drillModal('In progress', 'pieces in production', rows);
    }
    if (kind === 'ready') {
      const rows = d.ready.filter((r) => Number(r.ready_pieces || 0) > 0).map((r) => ({ label: `${r.model_code} — ${r.model_name}`, sub: '', value: `${qty(r.ready_pieces)} piece` }));
      return drillModal('Ready for sale', '', rows);
    }
    if (kind === 'expenses-variable' || kind === 'expenses-fixed') {
      const type = kind === 'expenses-variable' ? 'variable' : 'fixed';
      const rows = d.expenses.filter((e) => e.cost_type === type).map((e) => ({ label: e.expense_number, sub: `${e.expense_date} — ${e.description || ''}`, value: money(e.amount) }));
      return drillModal(type === 'variable' ? 'Variable expenses' : 'Fixed expenses', 'every expense with its document', rows);
    }
    if (kind === 'discounts') {
      const creditByReturn = new Map();
      d.returnLines.forEach((l) => {
        creditByReturn.set(l.return_id, (creditByReturn.get(l.return_id) || 0) + Number(l.financial_credit_amount || 0));
      });
      const rows = d.returns
        .slice()
        .sort((a, b) => String(b.return_date).localeCompare(String(a.return_date)))
        .map((r) => ({
          label: r.return_number,
          sub: `${r.return_date} — ${r.customer_note || r.notes || ''}`,
          value: money(creditByReturn.get(r.id) || 0)
        }));
      return drillModal('Discount and return', 'discount documents recorded from the invoice, at the discount value', rows, 'No discount or return in the period.');
    }
    if (kind === 'sale-discounts') {
      const rows = d.discounts
        .slice()
        .sort((a, b) => String(b.discount_date).localeCompare(String(a.discount_date)))
        .map((x) => ({
          label: x.document_number,
          sub: `${x.discount_date} — ${x.reason || ''}`,
          value: money(x.amount)
        }));
      return drillModal('Invoice discount', 'discount documents for an amount, with no stock movement', rows, 'No discount in the period.');
    }
    if (kind === 'cogs') {
      const byModel = new Map();
      d.models.forEach((r) => {
        const key = `${r.model_code} — ${r.model_name}`;
        byModel.set(key, (byModel.get(key) || 0) + Number(r.historical_cogs || 0));
      });
      const rows = [...byModel.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
        .map(([key, v]) => ({ label: key, sub: '', value: money(v) }));
      return drillModal('Cost of sales charged', 'at the piece cost when sold, style by style', rows, 'No cost of sales in the period.');
    }
    if (kind === 'clearance') {
      const rows = d.salesRows.filter((r) => r.sale_kind === 'clearance_sale').map((r) => ({ label: r.invoice_number, sub: r.invoice_date, value: money(r.sales_amount), action: `data-drill-invoice="${escapeHtml(r.invoice_id)}"` }));
      return drillModal('Clearance sale', 'Invoices in the period', rows, 'No clearance sale in the period.');
    }
    if (kind === 'best-customer-amount' || kind === 'best-customer-pieces') {
      const byAmount = kind === 'best-customer-amount';
      const rows = [...new Set(d.salesRows.map((r) => r.customer_id))].filter(Boolean).map((id) => {
        const rows2 = d.salesRows.filter((r) => r.customer_id === id);
        const amount = sum(rows2, 'sales_amount');
        const pieces = sum(rows2, 'pieces');
        return { label: d.customers.find((c) => c.customer_id === id)?.name || 'customer', sub: '', sortKey: byAmount ? amount : pieces, value: byAmount ? money(amount) : `${qty(pieces)} piece`, action: `data-drill-customer="${escapeHtml(id)}"` };
      }).sort((a, b) => b.sortKey - a.sortKey);
      return drillModal(byAmount ? 'Customers by value' : 'Customers by quantity', '', rows);
    }
    if (kind === 'best-supplier') {
      const map = new Map();
      d.purchases.forEach((p) => { map.set(p.supplier_id, (map.get(p.supplier_id) || 0) + Number(p.total_amount || 0)); });
      const rows = [...map.entries()].map(([id, amount]) => ({ label: d.suppliers.find((s) => s.supplier_id === id)?.name || 'supplier', sub: '', sortKey: amount, value: money(amount) })).sort((a, b) => b.sortKey - a.sortKey);
      return drillModal('Suppliers by purchases', '', rows);
    }
    if (kind === 'top-model') {
      const map = new Map();
      d.models.filter((m) => m.sale_kind !== 'return_redelivery').forEach((m) => {
        const cur = map.get(m.model_id) || { pieces: 0, amount: 0, code: m.model_code, name: m.model_name };
        cur.pieces += Number(m.pieces || 0); cur.amount += Number(m.sales_amount || 0);
        map.set(m.model_id, cur);
      });
      const rows = [...map.values()].sort((a, b) => b.pieces - a.pieces).map((m) => ({ label: `${m.code} — ${m.name}`, sub: '', value: `${qty(m.pieces)} piece — ${money(m.amount)}` }));
      return drillModal('Styles by sales', '', rows);
    }
    if (kind === 'dead-stock') {
      const sold = new Set(d.models.filter((m) => m.sale_kind !== 'return_redelivery').map((m) => m.model_id));
      const rows = d.ready.filter((r) => Number(r.ready_pieces || 0) > 0 && !sold.has(r.model_id)).map((r) => ({ label: `${r.model_code} — ${r.model_name}`, sub: 'No sales in the selected period', value: `${qty(r.ready_pieces)} piece` }));
      return drillModal('Slow-moving goods', 'ready stock that was not sold in the period', rows, 'No slow-moving goods in the period.');
    }
    if (kind.startsWith('day-')) {
      const day = kind.slice(4);
      const rows = d.salesRows.filter((r) => r.invoice_date === day).map((r) => ({ label: r.invoice_number, sub: d.customers.find((c) => c.customer_id === r.customer_id)?.name || 'No customer set', value: money(r.sales_amount), action: `data-drill-invoice="${escapeHtml(r.invoice_id)}"` }));
      return drillModal('Day activity ' + day, 'Invoices on this day', rows, 'No invoices on this day.');
    }
  }

  document.addEventListener('click', (event) => {
    const inv = event.target.closest?.('[data-drill-invoice]');
    if (inv) { event.preventDefault(); drillInvoice(inv.dataset.drillInvoice); return; }
    const cus = event.target.closest?.('[data-drill-customer]');
    if (cus) { event.preventDefault(); drillCustomer(cus.dataset.drillCustomer); }
  });

  window.reportsView = () => render();
})();
