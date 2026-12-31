(() => {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const today = () => new Date().toISOString().slice(0, 10);

  function rowTemplate(fabric, rowIndex) {
    const options = fabric.map((m) => `<option value="${m.material_id}">${escapeHtml(m.code)} — ${escapeHtml(m.name)} (available ${qty(m.current_quantity)} ${escapeHtml(unitLabel(m.unit))})</option>`).join('');
    return `<div class="cut-input-row" data-cut-row="${rowIndex}">
      <label>Fabric
        <select data-cut-material required>
          <option value="">Select fabric</option>${options}
        </select>
      </label>
      <label>Actual quantity
        <input data-cut-quantity type="number" min="0.001" step="0.001" required placeholder="e.g. 150" />
      </label>
      <button type="button" class="button secondary cut-remove" data-remove-cut-row title="Remove material" ${rowIndex === 0 ? 'disabled' : ''}>Remove</button>
    </div>`;
  }

  function cutDocumentNumber() {
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    return `CUT-${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  }

  // A retried request carries the same document number, so the database rejects
  // the duplicate. For the operator that is a success, not a failure.
  function isDuplicateDocument(error) {
    return error?.code === '23505' || /already exists/i.test(error?.message || '');
  }

  async function cuttingView() {
    const [models, inventory] = await Promise.all([
      fetchOne('models', 'id,code,name'),
      fetchOne('v_inventory_balances', 'material_id,name,code,unit,current_quantity,kind'),
    ]);

    const fabric = inventory.filter((x) => x.kind === 'fabric');
    const modelOptions = models.map((m) => `<option value="${m.id}">${escapeHtml(m.code)} — ${escapeHtml(m.name)}</option>`).join('');

    document.getElementById('view').innerHTML = `
      <div class="hero">
        <div><h2>Cutting & Production</h2><p>Record one cutting run: one style, the fabric actually used, and the pieces actually cut — the output moves to WIP automatically.</p></div>
      </div>
      <div class="steps">
        <span class="done">1 Select style</span>
        <span class="done">2 Actual fabric</span>
        <span class="done">3 Actual pieces</span>
        <span class="done">4 Move to WIP</span>
      </div>
      <form id="cuttingForm" class="two-col">
        <div class="panel form-panel">
          <h3>Record a cutting run</h3>
          <div class="rule-box">A cutting run belongs to one style and can use more than one material. The actual metres and actual pieces are recorded in one atomic transaction.</div>

          <label>Cutting date
            <input id="cutDate" type="date" value="${today()}" required />
          </label>

          <label>Cutting run no. (document number)
            <input id="cutDocumentNumber" type="text" value="${cutDocumentNumber()}" required maxlength="60" />
          </label>

          <label>Style
            <select id="cutModel" required>
              <option value="">Select style</option>${modelOptions}
            </select>
          </label>

          <div class="panel-subhead"><div><h4>Actual fabric</h4><span>Deducted from stock only when the run is saved</span></div><button type="button" class="button secondary" id="addCutFabric">＋ Add fabric</button></div>
          <div id="cutInputs">${fabric.length ? rowTemplate(fabric, 0) : '<div class="empty-state compact"><b>No fabric in stock</b><span>Record a fabric purchase before running a cut.</span></div>'}</div>

          <label>Actual pieces
            <input id="cutPieces" type="number" min="1" step="1" required placeholder="e.g. 200" />
          </label>

          <div class="rule-box cut-accessory-note" id="cutAccessoryNote" hidden></div>

          <label>Notes
            <textarea id="cutNotes" rows="3" placeholder="Optional notes about this run"></textarea>
          </label>

          <div id="cutStatus" class="modal-status"></div>
          <div class="modal-actions"><button type="submit" class="button" id="cutSubmit" ${fabric.length ? '' : 'disabled'}>Record cutting run</button></div>
        </div>

        <div class="panel note-panel">
          <h3>How it works</h3>
          <p>• One cutting run belongs to one style.</p>
          <p>• More than one material can be used in the same run.</p>
          <p>• Every fabric quantity is the actual amount used, not an estimate.</p>
          <p>• The piece count is recorded as actually cut in the same transaction.</p>
          <p>• On success, fabric is deducted from inventory layers (FIFO) and a WIP lot is created with the actual pieces.</p>
          <p>• If any material is short, the whole run is rejected — no partial deduction.</p>
        </div>
      </form>`;

    const form = document.getElementById('cuttingForm');
    const inputs = document.getElementById('cutInputs');
    const add = document.getElementById('addCutFabric');
    const submit = document.getElementById('cutSubmit');
    const status = document.getElementById('cutStatus');

    let rowCount = 1;

    function bindRows() {
      inputs.querySelectorAll('[data-remove-cut-row]').forEach((button) => {
        button.onclick = () => {
          const row = button.closest('[data-cut-row]');
          if (!row || inputs.querySelectorAll('[data-cut-row]').length <= 1) return;
          row.remove();
        };
      });
    }

    add.onclick = () => {
      if (!fabric.length) return;
      inputs.insertAdjacentHTML('beforeend', rowTemplate(fabric, rowCount++));
      bindRows();
    };

    bindRows();

    // The database consumes the model's accessories from stock on every posted
    // cutting (model_materials x pieces, FIFO). Show the operator that number
    // before saving so nothing leaves the store room silently.
    const accessoryNote = document.getElementById('cutAccessoryNote');
    const modelSelect = document.getElementById('cutModel');
    const piecesInput = document.getElementById('cutPieces');
    let modelAccessories = [];
    let accessoryToken = 0;
    const round3 = (n) => Math.round(n * 1000) / 1000;

    function renderAccessoryNote() {
      if (!modelAccessories.length) { accessoryNote.hidden = true; accessoryNote.innerHTML = ''; return; }
      accessoryNote.hidden = false;
      const pieces = Number(piecesInput.value);
      if (!Number.isInteger(pieces) || pieces <= 0) {
        const recipe = modelAccessories.map((a) => `${escapeHtml(a.name)} × ${qty(a.perPiece)} ${escapeHtml(unitLabel(a.unit))} per piece`).join(' · ');
        accessoryNote.innerHTML = `<b>Trims issued with this run:</b> ${recipe} — enter the piece count to see the total quantity.`;
        return;
      }
      let short = false;
      const lines = modelAccessories.map((a) => {
        const need = round3(a.perPiece * pieces);
        const isShort = a.available < need;
        if (isShort) short = true;
        return `${escapeHtml(a.name)} <b>${qty(need)}</b> ${escapeHtml(unitLabel(a.unit))}${isShort ? ` <span class="status-pill warning">only ${qty(a.available)} available</span>` : ''}`;
      });
      accessoryNote.innerHTML = `<b>Issued from stock with this run:</b> ${lines.join(' · ')}`
        + (short ? '<div style="margin-top:7px;font-weight:700">⚠ Not enough trim in stock — the run will be rejected until you record a purchase.</div>' : '');
    }

    async function loadModelAccessories(modelId) {
      const token = ++accessoryToken;
      if (!modelId) { modelAccessories = []; renderAccessoryNote(); return; }
      const { data, error } = await client
        .from('model_materials')
        .select('quantity_per_piece, material_id, materials(name, code, unit, kind)')
        .eq('model_id', modelId);
      if (token !== accessoryToken) return;
      if (error) { modelAccessories = []; accessoryNote.hidden = true; return; }
      modelAccessories = (data || [])
        .filter((row) => row.materials && row.materials.kind === 'accessory' && Number(row.quantity_per_piece) > 0)
        .map((row) => ({
          name: row.materials.name,
          code: row.materials.code,
          unit: row.materials.unit,
          perPiece: Number(row.quantity_per_piece),
          available: Number((inventory.find((x) => x.material_id === row.material_id) || {}).current_quantity || 0),
        }));
      renderAccessoryNote();
    }

    modelSelect.onchange = () => { loadModelAccessories(modelSelect.value); };
    piecesInput.oninput = renderAccessoryNote;
    renderAccessoryNote();
    // A restored draft fills the model select without firing change, so pick the
    // accessories up again once the form has settled.
    setTimeout(() => { if (modelSelect.value) loadModelAccessories(modelSelect.value); }, 400);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      status.textContent = '';
      status.className = 'modal-status';
      submit.disabled = true;

      try {
        const documentNumber = document.getElementById('cutDocumentNumber').value.trim();
        const modelId = document.getElementById('cutModel').value;
        const cuttingDate = document.getElementById('cutDate').value;
        const pieces = Number(document.getElementById('cutPieces').value);
        const notes = document.getElementById('cutNotes').value.trim();
        const rows = [...inputs.querySelectorAll('[data-cut-row]')];
        const pInputs = rows.map((row) => ({
          material_id: row.querySelector('[data-cut-material]').value,
          quantity: Number(row.querySelector('[data-cut-quantity]').value),
        }));

        if (!documentNumber) throw new Error('Cutting run number is required.');
        if (!modelId) throw new Error('Select a style first.');
        if (!cuttingDate) throw new Error('Select the cutting date.');
        if (!Number.isInteger(pieces) || pieces <= 0) throw new Error('Actual pieces must be a whole number greater than zero.');
        if (!pInputs.length || pInputs.some((x) => !x.material_id || !Number.isFinite(x.quantity) || x.quantity <= 0)) throw new Error('Enter a fabric and a valid actual quantity on every line.');

        setStatus('Recording the cutting run…');
        const { error } = await client.rpc('post_cutting', {
          p_model_id: modelId,
          p_cutting_date: cuttingDate,
          p_actual_pieces: pieces,
          p_inputs: pInputs,
          p_document_number: documentNumber,
          p_notes: notes || null,
        });
        if (error) throw error;

        setStatus('Cutting run recorded — output moved to WIP.', 'success');
        status.textContent = 'Cutting run recorded.';
        status.className = 'modal-status success';
        setTimeout(() => renderRoute(true), 500);
      } catch (error) {
        if (isDuplicateDocument(error)) {
          status.textContent = 'This cutting run was already recorded — nothing was duplicated.';
          status.className = 'modal-status success';
          setStatus('This cutting run was already recorded. The screen is refreshed.', 'info');
          clearReadCache();
          setTimeout(() => renderRoute(true), 900);
          return;
        }
        status.textContent = `Could not record the run: ${error.message}`;
        status.className = 'modal-status error';
        submit.disabled = false;
        setStatus('Could not record the cutting run.', 'error');
      }
    });
  }

  window.cuttingView = cuttingView;

  if (location.hash.replace('#', '') === 'cutting' && document.getElementById('view')) cuttingView();
})();
