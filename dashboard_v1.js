(() => {
  if (!document.getElementById('app')) return;

  async function dashboard() {
  const [invoices, collections, ready, wip, inventory, models, purchases] = await Promise.all([
    fetchOne('v_invoice_totals', 'invoice_id,invoice_number,invoice_date,invoice_total'),
    fetchOne('collections', 'amount,created_at'),
    fetchOne('v_ready_balances', 'model_id,model_code,model_name,ready_pieces'),
    fetchOne('v_wip_balances', 'model_id,model_code,model_name,wip_pieces'),
    fetchOne('v_inventory_balances', 'material_id,code,name,unit,current_quantity,minimum_stock'),
    fetchOne('models', 'id,code,name'),
    fetchOne('v_purchase_totals', 'purchase_invoice_id,total_amount'),
  ]);
  const salesTotal = invoices.reduce((s, r) => s + Number(r.invoice_total || 0), 0);
  const collectionTotal = collections.reduce((s, r) => s + Number(r.amount || 0), 0);
  const readyTotal = ready.reduce((s, r) => s + Number(r.ready_pieces || 0), 0);
  const wipTotal = wip.reduce((s, r) => s + Number(r.wip_pieces || 0), 0);
  const low = inventory.filter((r) => r.minimum_stock != null && Number(r.current_quantity || 0) <= Number(r.minimum_stock));
  const purchaseTotal = purchases.reduce((s, r) => s + Number(r.total_amount || 0), 0);
  const activity = [...invoices.map((x) => ({ date: x.invoice_date, title: `Sale ${x.invoice_number}`, value: money(x.invoice_total) })), ...collections.slice(0, 4).map((x) => ({ date: x.created_at?.slice(0, 10), title: 'Collection', value: money(x.amount) }))].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
  const production = models.slice(0, 8).map((m) => { const w = wip.find((x) => x.model_id === m.id)?.wip_pieces || 0; const r = ready.find((x) => x.model_id === m.id)?.ready_pieces || 0; return `<tr><td><b>${escapeHtml(m.code)}</b><br><span class="subtext">${escapeHtml(m.name)}</span></td><td>${qty(w)}</td><td>${qty(r)}</td><td><span class="status-pill ${r ? 'ok' : 'neutral'}">${r ? 'Ready' : 'Follow up'}</span></td></tr>`; });
  document.getElementById('view').innerHTML = `
    <div class="hero"><div><h2>Today at a glance</h2><p>Read straight from your own transactions.</p></div><div class="hero-actions"><button class="button secondary" data-nav="reports">View reports</button><button class="button" data-nav="cutting">✂ Start cutting</button></div></div>
    <div class="stats-grid">${statCard('▤', 'Sales', money(salesTotal), `${qty(invoices.length)} invoices`)}${statCard('▥', 'Collections', money(collectionTotal), 'received')}${statCard('◈', 'READY', qty(readyTotal), 'pieces ready')}${statCard('▣', 'Low stock', qty(low.length), 'items to review')}</div>
    <div class="two-col">
      <div class="panel"><div class="panel-head"><div><h3>Production status</h3><span>Style / WIP / READY</span></div><button class="link-button" data-nav="models">View all</button></div>${table(['Style','WIP','READY','Status'], production, 'No styles yet.')}</div>
      <div class="panel"><div class="panel-head"><div><h3>Recent activity</h3><span>Latest transactions</span></div></div><div class="activity-list">${activity.length ? activity.map((a) => `<div class="activity-row"><span class="dot"></span><div><b>${escapeHtml(a.title)}</b><small>${escapeHtml(a.date || '')}</small></div><strong>${a.value}</strong></div>`).join('') : '<div class="empty-state compact"><b>No activity yet</b><span>Start by recording a purchase, a style, or a cutting order.</span></div>'}</div></div>
    </div>
    <div class="three-col">
      <div class="panel mini-panel"><span>Styles</span><strong>${qty(models.length)}</strong><small>active</small></div>
      <div class="panel mini-panel"><span>Total purchases</span><strong>${money(purchaseTotal)}</strong><small>from purchase invoices</small></div>
      <div class="panel mini-panel"><span>WIP</span><strong>${qty(wipTotal)}</strong><small>pieces in progress</small></div>
    </div>`;
  bindInnerNav();
}

  window.dashboardView = dashboard;
})();