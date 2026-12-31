(() => {
  if (!document.getElementById('app')) return;

  async function readyView() {
  const rows = await fetchOne('v_ready_balances', 'model_id,model_code,model_name,ready_pieces');
  const tr = rows.map((r) => `<tr><td><b>${escapeHtml(r.model_code)}</b> — ${escapeHtml(r.model_name)}</td><td>${qty(r.ready_pieces)}</td><td><span class="status-pill ok">Available for sale</span></td><td><button class="table-button" data-nav="sales">Sell part</button></td></tr>`);
  document.getElementById('view').innerHTML = `<div class="hero"><div><h2>Ready for sale</h2><p>READY is the only sellable source.</p></div></div><div class="stats-grid">${statCard('◈','Total READY',qty(rows.reduce((s,r)=>s+Number(r.ready_pieces||0),0)),'finished pieces')}${statCard('✓','Sales source','READY','No sales from WIP')}</div><div class="panel">${table(['Style','Ready quantity','Status',''], tr, 'لا توجد قطع جاهزة للبيع حتى الآن.')}</div>`;
  bindInnerNav();
}

  window.readyView = readyView;
})();