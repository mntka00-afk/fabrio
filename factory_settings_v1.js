(() => {
  if (!document.getElementById('app')) return;

  function esc(v) {
    return String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' }[c]));
  }

  async function factorySettingsView() {
    const c = window.__masna3iClient;
    const fid = window.__masna3iFactory?.id || state.factory?.id;
    if (!c || !fid) {
      document.getElementById('view').innerHTML = '<div class="panel empty-state"><b>Could not load the factory</b><span>sign in again.</span></div>';
      return;
    }
    const { data: f, error } = await c.from('factories')
      .select('id,name,logo_data_url,phones,whatsapp,address,whatsapp_qr_data_url').eq('id', fid).single();
    if (error) {
      document.getElementById('view').innerHTML = `<div class="panel empty-state"><b>Could not read the factory data</b><span>${esc(error.message)}</span></div>`;
      return;
    }

    let logoValue = f.logo_data_url || '';
    let waQrValue = f.whatsapp_qr_data_url || '';

    document.getElementById('view').innerHTML = `
      <section class="hero">
        <div><h2>Factory settings</h2><p>The name, logo and numbers that appear on the invoice. No name or logo is hardcoded in the app.</p></div>
        <div class="hero-actions"><button class="button" id="saveFactorySettings">Save settings</button></div>
      </section>
      <div class="panel form-panel">
        <div class="form-grid">
          <label>Factory name*<input id="facName" maxlength="160" value="${esc(f.name || '')}" /></label>
          <label>WhatsApp number (international format without +)<input id="facWa" dir="ltr" placeholder="201234567890" value="${esc(f.whatsapp || '')}" /></label>
        </div>
        <label>Phone numbers (one per line)<textarea id="facPhones" rows="3" dir="ltr" placeholder="01000000000">${esc((f.phones || []).join('\n'))}</textarea></label>
        <label>Address (optional)<textarea id="facAddress" rows="2">${esc(f.address || '')}</textarea></label>
        <label>Factory logo (PNG/JPG/SVG — under 400 KB)
          <input id="facLogoFile" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" />
        </label>
        <div class="logo-preview" id="logoPreview">${logoValue ? `<img src="${esc(logoValue)}" alt="Factory logo" />` : '<span>No logo saved</span>'}</div>
        <button type="button" class="button secondary" id="clearLogo">Clear the logo</button>
        <label>WhatsApp code image (from WhatsApp Business — PNG/JPG under 400 KB)
          <input id="facWaQrFile" type="file" accept="image/png,image/jpeg,image/webp" />
        </label>
        <div class="logo-preview" id="waQrPreview">${waQrValue ? `<img src="${esc(waQrValue)}" alt="WhatsApp code" />` : '<span>No code image saved — If the number is saved, a generated code appears instead</span>'}</div>
        <button type="button" class="button secondary" id="clearWaQr">Clear the code image</button>
        <p class="muted">What is saved here is what prints on the invoice (A4 and 80mm).</p>
      </div>
      ${window.ETA ? window.ETA.renderPanel() : ''}
      <div class="panel form-panel">
        <h3>Data integrity check</h3>
        <p class="muted">Read-only check. Run it before a demo or before starting real data: it looks for orphan rows — a sale line without its sale, or finished goods allocated without the lot or the line it belongs to.</p>
        <button type="button" class="button secondary" id="runConsistency">Run the check now</button>
        <div id="consistencyResult" class="muted" style="margin-top:12px"></div>
      </div>`;

    const fileInput = document.getElementById('facLogoFile');
    fileInput.onchange = () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (file.size > 400 * 1024) { alert('The logo is larger than 400 KB — reduce it first.'); fileInput.value = ''; return; }
      const reader = new FileReader();
      reader.onload = () => {
        logoValue = String(reader.result || '');
        document.getElementById('logoPreview').innerHTML = `<img src="${esc(logoValue)}" alt="Factory logo" />`;
      };
      reader.readAsDataURL(file);
    };
    const waQrInput = document.getElementById('facWaQrFile');
    waQrInput.onchange = () => {
      const file = waQrInput.files?.[0];
      if (!file) return;
      if (file.size > 400 * 1024) { alert('The code image is larger than 400 KB — reduce it first.'); waQrInput.value = ''; return; }
      const reader = new FileReader();
      reader.onload = () => {
        waQrValue = String(reader.result || '');
        document.getElementById('waQrPreview').innerHTML = `<img src="${esc(waQrValue)}" alt="WhatsApp code" />`;
      };
      reader.readAsDataURL(file);
    };
    document.getElementById('clearWaQr').onclick = () => {
      waQrValue = '';
      waQrInput.value = '';
      document.getElementById('waQrPreview').innerHTML = '<span>No code image saved — If the number is saved, a generated code appears instead</span>';
    };
    document.getElementById('clearLogo').onclick = () => {
      logoValue = '';
      fileInput.value = '';
      document.getElementById('logoPreview').innerHTML = '<span>No logo saved</span>';
    };

    document.getElementById('runConsistency').onclick = async (e) => {
      const btn = e.currentTarget;
      const box = document.getElementById('consistencyResult');
      btn.disabled = true; btn.textContent = 'Checking…';
      box.innerHTML = '';
      const { data, error } = await c.rpc('data_consistency_check');
      btn.disabled = false; btn.textContent = 'Run the check now';
      if (error) { box.innerHTML = `<b>Could not run the check</b><div>${esc(error.message)}</div>`; return; }
      const rows = data || [];
      if (!rows.length) { box.innerHTML = '<b>clean</b><div>No orphan rows in this factory.</div>'; return; }
      const body = rows.map((r) => `<tr><td>${esc(r.check_label)}</td><td dir="ltr">${esc(r.table_name)}</td><td dir="ltr">${esc(String(r.row_id || '').slice(0, 8))}</td><td dir="ltr">${esc(r.detail)}</td></tr>`).join('');
      box.innerHTML = `<b>found ${rows.length} rows need review</b><div class="table-wrap"><table><thead><tr><th>Type</th><th>Table</th><th>Row</th><th>Details</th></tr></thead><tbody>${body}</tbody></table></div>`;
    };

    document.getElementById('saveFactorySettings').onclick = async (e) => {
      const btn = e.currentTarget;
      const name = document.getElementById('facName').value.trim();
      if (!name) { alert('A factory name is required.'); return; }
      const phones = document.getElementById('facPhones').value.split('\n').map((s) => s.trim()).filter(Boolean);
      const whatsapp = document.getElementById('facWa').value.replace(/[^0-9]/g, '');
      const address = document.getElementById('facAddress').value.trim();
      btn.disabled = true; btn.textContent = 'Saving…';
      const { error: upErr } = await c.from('factories')
        .update({ name, phones, whatsapp: whatsapp || null, address: address || null, logo_data_url: logoValue || null, whatsapp_qr_data_url: waQrValue || null })
        .eq('id', fid);
      btn.disabled = false; btn.textContent = 'Save settings';
      if (upErr) { alert('rejected: ' + upErr.message); return; }
      window.__masna3iFactory = { ...(window.__masna3iFactory || {}), id: fid, name, phones, whatsapp, address, logo_data_url: logoValue || null, whatsapp_qr_data_url: waQrValue || null };
      if (state.factory) state.factory = { ...state.factory, name };
      const chip = document.querySelector('.factory-chip b');
      if (chip) chip.textContent = name;
      if (typeof setStatus === 'function') setStatus('Factory settings saved.');
    };
  }

  window.factorySettingsView = factorySettingsView;
})();
