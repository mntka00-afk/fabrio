(() => {
  if (!document.getElementById('app')) return;

  async function inventoryView() {
  const rows = await fetchOne('v_inventory_balances', 'material_id,code,name,kind,unit,current_quantity,minimum_stock');
  const low = rows.filter((r) => r.minimum_stock != null && Number(r.current_quantity || 0) <= Number(r.minimum_stock));
  const tableRows = rows.map((r) => `<tr><td><b>${escapeHtml(r.name)}</b><br><span class="subtext">${escapeHtml(r.code)}</span></td><td>${escapeHtml(r.kind === 'fabric' ? 'Fabric' : 'Trim')}</td><td>${qty(r.current_quantity)} ${escapeHtml(unitLabel(r.unit))}</td><td>${r.minimum_stock == null ? '—' : qty(r.minimum_stock)}</td><td><span class="status-pill ${low.includes(r) ? 'warning' : 'ok'}">${low.includes(r) ? 'Low' : 'OK'}</span></td><td><button class="table-button" data-stocktake="${r.material_id}">Stocktake</button> <button class="table-button" data-basic-edit="material" data-edit-id="${r.material_id}">Edit</button></td></tr>`);
  document.getElementById('view').innerHTML = `
    <div class="hero"><div><h2>Inventory</h2><p>Fabrics and trims — stock never goes negative.</p></div><div class="hero-actions"><button class="button secondary" type="button" id="openNewMaterialInventory">＋ New material</button><button class="button secondary" id="openStocktakeAll">＋ Stocktake</button></div></div>
    <div class="stats-grid">${statCard('▣','Total items',qty(rows.length),'registered')}${statCard('⚠','Low stock',qty(low.length),'needs attention')}${statCard('✓','Negative stock','0','blocked below zero')}${statCard('◈','On hand',qty(rows.reduce((s,r)=>s+Number(r.current_quantity||0),0)),'in each item unit')}</div>
    <div class="panel">${table(['Item','Type','System quantity','Minimum','Status',''], tableRows, 'No materials yet.')}</div>`;

  const openStocktake = (materialId = '') => {
    const selected = rows.find(r => r.material_id === materialId) || rows[0];
    const options = rows.map(r => `<option value="${escapeHtml(r.material_id)}" ${selected?.material_id===r.material_id?'selected':''}>${escapeHtml(r.code)} — ${escapeHtml(r.name)} | System: ${qty(r.current_quantity)} ${escapeHtml(unitLabel(r.unit))}</option>`).join('');
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop" id="stocktakeModal">
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="stocktakeTitle">
          <div class="modal-head"><div><h3 id="stocktakeTitle">Stocktake</h3><span>Enter the counted quantity; the system posts the correction.</span></div><button class="modal-close" id="closeStocktake">×</button></div>
          <form id="stocktakeForm" class="stack-form">
            <label>Item<select id="stocktakeMaterial" required>${options}</select></label>
            <div class="rule-box" id="stocktakeSystem">System quantity: —</div>
            <label>Counted quantity<input id="stocktakeActual" type="number" min="0" step="0.01" required></label>
            <div class="rule-box" id="stocktakeDifference">Difference: —</div>
            <label>Stocktake date<input id="stocktakeDate" type="date" value="${new Date().toISOString().slice(0,10)}" required></label>
            <label>Notes<input id="stocktakeNotes" maxlength="300" placeholder="Optional"></label>
            <div class="modal-actions"><button type="button" class="button secondary" id="cancelStocktake">Cancel</button><button type="submit" class="button" id="saveStocktake">Save stocktake</button></div>
            <div class="global-status" id="stocktakeStatus"></div>
          </form>
        </div>
      </div>`);
    const modal=document.getElementById('stocktakeModal');
    const select=document.getElementById('stocktakeMaterial');
    const actual=document.getElementById('stocktakeActual');
    const system=document.getElementById('stocktakeSystem');
    const diff=document.getElementById('stocktakeDifference');
    const status=document.getElementById('stocktakeStatus');
    const close=()=>modal?.remove();
    const sync=()=>{
      const row=rows.find(r=>r.material_id===select.value);
      const sys=Number(row?.current_quantity||0), act=Number(actual.value||0), d=act-sys;
      system.textContent=`System quantity: ${qty(sys)} ${unitLabel(row?.unit)}`;
      diff.textContent=actual.value===''?'Difference: —':`Difference: ${d>0?'+':''}${currency.format(d)} ${unitLabel(row?.unit)} — ${d===0?'no change':'posting '+(d>0?'increase':'shortage')}`;
    };
    select.onchange=sync; actual.oninput=sync; sync();
    document.getElementById('closeStocktake').onclick=close;
    document.getElementById('cancelStocktake').onclick=close;
    modal.addEventListener('click',e=>{if(e.target===modal)close();});
    document.getElementById('stocktakeForm').onsubmit=async e=>{
      e.preventDefault();
      const row=rows.find(r=>r.material_id===select.value), act=Number(actual.value);
      if(!row) return status.textContent='Select the item first.';
      if(!Number.isFinite(act)||act<0) return status.textContent='Counted quantity must be zero or more.';
      if(act===Number(row.current_quantity||0)) return status.textContent='No difference — nothing posted.';
      const button=document.getElementById('saveStocktake'); button.disabled=true; button.textContent='Saving…'; status.textContent='';
      const {error}=await client.rpc('post_stocktake',{p_material_id:row.material_id,p_actual_quantity:act,p_effective_date:document.getElementById('stocktakeDate').value,p_notes:document.getElementById('stocktakeNotes').value.trim()||null});
      if(error){status.textContent='Could not post the stocktake: '+error.message;button.disabled=false;button.textContent='Save stocktake';return;}
      close(); setStatus('Stocktake posted and the item balance updated.','info'); await renderRoute(true);
    };
  };
  document.getElementById('openNewMaterialInventory').onclick=()=>{
    if (typeof window.masna3iOpenMaterialForm==='function') window.masna3iOpenMaterialForm();
    else alert('Could not open the material form. Refresh and try again.');
  };
  document.getElementById('openStocktakeAll').onclick=()=>openStocktake();
  document.querySelectorAll('[data-stocktake]').forEach(b=>b.onclick=()=>openStocktake(b.dataset.stocktake));
}

  window.inventoryView = inventoryView;
})();