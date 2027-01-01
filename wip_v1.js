(() => {
  const SUPABASE_URL = 'https://owddpwsfnmrdjqcnrhyr.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im93ZGRwd3Nmbm1yZGpxY25yaHlyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg3MzEzNjcsImV4cCI6MjExNDMwNzM2N30.qXx5i2kVN1Ind-GLdU094HH2h7MWYe5RmVNrX1_5t-4';
  const client = window.__masna3iClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  window.__masna3iClient = client;

  // One document number per transfer intent. A retry of the same transfer reuses
  // it, so the database rejects the duplicate instead of moving stock twice.
  const pendingDocuments = new Map();

  function readyDocumentNumber() {
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    return `READY-${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  }

  function isDuplicateDocument(error) {
    return error?.code === '23505' || /already exists/i.test(error?.message || '');
  }

  function getRowContext(button) {
    const row = button.closest('tr');
    if (!row) return null;
    const code = row.querySelector('td:first-child b')?.textContent?.trim();
    const input = row.querySelector('input.inline-input');
    const pieces = Number(input?.value || 0);
    return { code, pieces };
  }

  async function moveToReady(button) {
    const context = getRowContext(button);
    if (!context?.code) return alert('Could not identify the style. Refresh and try again.');
    if (!Number.isInteger(context.pieces) || context.pieces <= 0) {
      return alert('Enter how many pieces to move to READY first.');
    }

    button.disabled = true;
    button.textContent = 'Moving…';

    try {
      const { data: models, error: modelError } = await client
        .from('models')
        .select('id,code')
        .eq('code', context.code)
        .limit(1);
      if (modelError) throw modelError;
      if (!models?.length) throw new Error('Style not found.');

      const { data: lots, error: lotError } = await client
        .from('wip_lots')
        .select('id,remaining_pieces,created_at')
        .eq('model_id', models[0].id)
        .gt('remaining_pieces', 0)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1);
      if (lotError) throw lotError;
      if (!lots?.length) throw new Error('No WIP quantity available for this style.');
      if (context.pieces > Number(lots[0].remaining_pieces)) {
        throw new Error(`Cannot move ${context.pieces} pieces; only ${lots[0].remaining_pieces} are in WIP.`);
      }

      let documentNumber = pendingDocuments.get(context.code);
      if (!documentNumber) {
        documentNumber = readyDocumentNumber();
        pendingDocuments.set(context.code, documentNumber);
      }

      const { error: rpcError } = await client.rpc('post_wip_to_ready', {
        p_wip_lot_id: lots[0].id,
        p_pieces: context.pieces,
        p_document_number: documentNumber,
      });
      if (rpcError) {
        if (isDuplicateDocument(rpcError)) {
          pendingDocuments.delete(context.code);
          alert('This move was already recorded — nothing was duplicated.');
          location.hash = 'wip';
          clearReadCache(); renderRoute(true);
          return;
        }
        throw rpcError;
      }
      pendingDocuments.delete(context.code);

      alert(`${context.pieces} pieces moved to READY.`);
      location.hash = 'wip';
      clearReadCache(); renderRoute(true);
    } catch (error) {
      button.disabled = false;
      button.textContent = 'Move to READY';
      alert(`Could not move: ${error.message || 'unknown error'}`);
    }
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('button.table-button');
    if (!button) return;
    if (!button.textContent.includes('Move to READY')) return;
    event.preventDefault();
    event.stopPropagation();
    moveToReady(button);
  }, true);


  async function wipView() {
    const rows = await fetchOne('v_wip_balances', 'model_id,model_code,model_name,wip_pieces');
    const tr = rows.map((r) => `<tr><td><b>${escapeHtml(r.model_code)}</b><br><span class="subtext">${escapeHtml(r.model_name)}</span></td><td>${qty(r.wip_pieces)}</td><td><input class="inline-input" value="0" min="0" type="number" /></td><td><button class="table-button">Move to READY</button></td></tr>`);
    document.getElementById('view').innerHTML = `<div class="hero"><div><h2>WIP</h2><p>Pieces in progress and their move to READY.</p></div><span class="read-rule">Partial moves are allowed and cannot exceed what is in WIP.</span></div><div class="stats-grid">${statCard('▤','Total WIP',qty(rows.reduce((s,r)=>s+Number(r.wip_pieces||0),0)),'pieces in progress')}${statCard('◈','Styles',qty(rows.length),'with WIP')}</div><div class="panel">${table(['Style','WIP','Suggested move','Action'], tr, 'Nothing in progress yet.')}</div>`;
  }
  window.wipView = wipView;
})();
