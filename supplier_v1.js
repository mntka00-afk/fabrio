(() => {
  const URL = 'https://owddpwsfnmrdjqcnrhyr.supabase.co';
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im93ZGRwd3Nmbm1yZGpxY25yaHlyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg3MzEzNjcsImV4cCI6MjExNDMwNzM2N30.qXx5i2kVN1Ind-GLdU094HH2h7MWYe5RmVNrX1_5t-4';

  function getClient() {
    if (window.__masna3iClient) return window.__masna3iClient;
    const createClient = window.supabase?.createClient;
    if (!createClient) return null;
    window.__masna3iClient = createClient(URL, KEY);
    return window.__masna3iClient;
  }

  async function factoryId(c) {
    const { data: sessionData, error: sessionError } = await c.auth.getSession();
    if (sessionError) throw sessionError;
    const user = sessionData?.session?.user;
    if (!user) throw new Error('انتهت الجلسة، سجل الدخول مرة أخرى.');
    const { data, error } = await c.from('factory_memberships')
      .select('factory_id')
      .eq('user_id', user.id)
      .eq('active', true)
      .limit(1);
    if (error) throw error;
    if (!data?.[0]?.factory_id) throw new Error('لا يوجد مصنع مرتبط بAccount.');
    return data[0].factory_id;
  }

  function openSupplierModal() {
    if (document.getElementById('supplierCreateModal')) return;
    const el = document.createElement('div');
    el.id = 'supplierCreateModal';
    el.className = 'modal-backdrop';
    el.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="supplierCreateTitle">
      <div class="modal-head"><div><span class="eyebrow">بيانات Suppliers</span><h3 id="supplierCreateTitle">إضافة suppliers</h3></div><button type="button" class="modal-close" data-close-supplier>×</button></div>
      <form id="supplierCreateForm" class="modal-form">
        <label>Supplier name*<input name="name" required maxlength="160" placeholder="Supplier name" /></label>
        <label>Phone<input name="phone" maxlength="50" placeholder="01xxxxxxxxx" /></label>
        <label>Notes<textarea name="notes" rows="3" placeholder="Notes اختيارية"></textarea></label>
        <div id="supplierCreateStatus" class="modal-status"></div>
        <div class="modal-actions"><button type="button" class="button secondary" data-close-supplier>Cancel</button><button type="submit" class="button">حفظ Supplier</button></div>
      </form>
    </div>`;
    document.body.appendChild(el);
    const close = () => el.remove();
    el.querySelectorAll('[data-close-supplier]').forEach((b) => b.onclick = close);
    el.addEventListener('click', (e) => { if (e.target === el) close(); });

    el.querySelector('#supplierCreateForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const status = el.querySelector('#supplierCreateStatus');
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      status.className = 'modal-status info';
      status.textContent = 'جارٍ حفظ Supplier…';
      try {
        const c = getClient();
        if (!c) throw new Error('جلسة النظام غير جاهزة.');
        const fid = await factoryId(c);
        const fd = new FormData(form);
        const payload = {
          factory_id: fid,
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim() || null,
          notes: String(fd.get('notes') || '').trim() || null,
        };
        const { error } = await c.from('suppliers').insert(payload);
        if (error) throw error;
        status.className = 'modal-status success';
        status.textContent = 'تم حفظ Supplier بنجاح.';
        setTimeout(() => { close(); location.hash = 'accounts'; clearReadCache(); renderRoute(true); }, 400);
      } catch (err) {
        status.className = 'modal-status error';
        status.textContent = `تعذر حفظ Supplier: ${err.message}`;
        submit.disabled = false;
      }
    });
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-pay-supplier]');
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (typeof window.__openSupplierPaymentModal !== 'function') return;
    window.__openSupplierPaymentModal(button.dataset.paySupplier);
  }, true);

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-add-supplier]');
    if (!button) return;
    event.preventDefault();
    openSupplierModal();
  }, true);

  window.__openSupplierModal = openSupplierModal;

  async function suppliersView() {
    const suppliers = await fetchOne('suppliers', 'id,name,phone,notes');
    const rows = suppliers.map(s => `<tr><td><b>${escapeHtml(s.name)}</b></td><td>${escapeHtml(s.phone || '—')}</td><td>${escapeHtml(s.notes || '—')}</td><td><button class="table-button" data-basic-edit="supplier" data-edit-id="${escapeHtml(s.id)}">Edit</button> <button class="table-button" data-account-statement="${escapeHtml(s.id)}" data-account-type="supplier">Statement</button> <button class="table-button" data-pay-supplier="${escapeHtml(s.id)}">Pay supplier</button></td></tr>`);
    document.getElementById('view').innerHTML = `<div class="hero"><div><h2>Suppliers</h2><p>Manage the supplier records used in purchases and their payments.</p></div><div class="hero-actions"><button class="button" data-add-supplier>＋ Add supplier</button></div></div><div class="panel">${table(['Supplier name','Phone','Notes','Account'], rows, 'لا يوجد suppliersون مسجلون حتى الآن.')}`;
  }
  window.suppliersView = suppliersView;
})();
