(() => {
  const factoryMoneyLabel = (kind) => kind === 'cash' ? 'Cash' : kind === 'bank' ? 'Bank' : (kind || '—');

  window.expensesView = async function expensesViewV1() {
    const [expenses, categories, accounts, moneyBalances] = await Promise.all([
      fetchOne('expenses', 'id,expense_number,category_id,expense_date,amount,cost_type,account_id,description,notes,created_at,reversal_of_id'),
      fetchOne('expense_categories', 'id,name,default_cost_type,active,created_at'),
      fetchOne('money_accounts', 'id,name,kind,active,created_at'),
      fetchOne('v_money_balances', 'account_id,name,kind,active,balance'),
    ]);

    const activeCategories = categories.filter((c) => c.active);
    const activeAccounts = accounts.filter((a) => a.active);
    const balanceByAccount = new Map(moneyBalances.map((a) => [a.account_id, a]));
    const total = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const fixedTotal = expenses.filter((e) => e.cost_type === 'fixed').reduce((s, e) => s + Number(e.amount || 0), 0);
    const variableTotal = expenses.filter((e) => e.cost_type === 'variable').reduce((s, e) => s + Number(e.amount || 0), 0);

    const rows = expenses
      .slice()
      .sort((a, b) => String(b.expense_date || b.created_at || '').localeCompare(String(a.expense_date || a.created_at || '')))
      .map((e) => {
        const category = categories.find((c) => c.id === e.category_id);
        const account = accounts.find((a) => a.id === e.account_id);
        return `<tr>
          <td><b>${escapeHtml(e.expense_number)}</b></td>
          <td>${escapeHtml(e.expense_date || '—')}</td>
          <td>${escapeHtml(category?.name || '—')}</td>
          <td>${e.cost_type === 'fixed' ? 'Fixed' : e.cost_type === 'variable' ? 'Variable' : escapeHtml(e.cost_type || '—')}</td>
          <td><b>${money(e.amount)}</b></td>
          <td>${escapeHtml(account?.name || '—')}</td>
          <td>${escapeHtml(e.description || '—')}</td>
          <td>${e.reversal_of_id
            ? '<span class="status-pill neutral">مستند Cancel</span>'
            : `<button type="button" class="table-button" data-cancel-expense="${escapeHtml(e.id)}" data-cancel-label="${escapeHtml(e.expense_number)}">Cancel</button>`}</td>
        </tr>`;
      });

    const categoryRows = categories
      .slice()
      .sort((a, b) => Number(b.active) - Number(a.active) || String(a.name || '').localeCompare(String(b.name || '')))
      .map((c) => `<tr>
        <td><b>${escapeHtml(c.name)}</b></td>
        <td>${c.default_cost_type === 'variable' ? 'Variable' : 'Fixed'}</td>
        <td>${c.active ? '<span class="status-pill ok">Active</span>' : '<span class="status-pill neutral">موقوف</span>'}</td>
      </tr>`);

    const accountRows = activeAccounts.map((a) => {
      const balance = balanceByAccount.get(a.id);
      return `<tr>
        <td><b>${escapeHtml(a.name)}</b></td>
        <td>${factoryMoneyLabel(a.kind)}</td>
        <td><b>${money(balance?.balance || 0)}</b></td>
      </tr>`;
    });

    document.getElementById('view').innerHTML = `
      <div class="hero">
        <div>
          <h2>Expenses</h2>
          <p>An expense is a standalone cash movement that debits the selected cash/bank account.</p>
        </div>
        <div class="hero-actions">
          <button class="button secondary" id="openExpenseCategoryForm">＋ Expense category</button>
          <button class="button" id="openExpenseForm">＋ Record expense</button>
        </div>
      </div>

      <div class="stats-grid">
        ${statCard('▥','Total expenses',money(total),`${qty(expenses.length)} transactions`)}
        ${statCard('●','Fixed expenses',money(fixedTotal),'Not included in style cost')}
        ${statCard('↗','Variable expenses',money(variableTotal),'Separate from style cost')}
        ${statCard('▣','Payment accounts',qty(activeAccounts.length),'Active cash / bank')}
      </div>

      ${!activeCategories.length ? `
        <div class="panel note-panel">
          <h3>ابدأ بإعداد تصنيف مصروف</h3>
          <p>لا توجد تصنيفات Activeة حاليًا. أضف تصنيفًا مثل Electricity، Rent، Maintenance أو خامات تشغيلية ثم سجّل الحركة.</p>
          <button class="button secondary" id="openExpenseCategoryEmpty">＋ إضافة أول تصنيف</button>
        </div>` : ''}

      ${!activeAccounts.length ? `
        <div class="panel note-panel">
          <h3>لا يوجد حساب Cash/Bank</h3>
          <p>لا يمكن ترحيل مصروف بدون حساب دفع. أنشئ Account من شاشة Accountات ثم أضف الرصيد الافتتاحي من مسار الإعداد.</p>
          <button class="button secondary" data-add-money-account>＋ إنشاء حساب Cash / Bank</button>
        </div>` : ''}

      <div class="two-col">
        <div class="panel">
          <div class="panel-head">
            <div><h3>Payment accounts</h3><span>The balance here is derived from the original cash/bank movements.</span></div>
          </div>
          ${table(['Account','Type','Current balance'], accountRows, 'لا توجد حسابات Cash أو Bankية Activeة.')}
        </div>
        <div class="panel">
          <div class="panel-head">
            <div><h3>Expense categories</h3><span>The category sets the suggested cost type; you can change it when recording the expense.</span></div>
          </div>
          ${table(['Category','Default type','Status'], categoryRows, 'لا توجد تصنيفات.')}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div><h3>Expense transactions</h3><span>Every transaction is linked to a category, a cost type and a cash/bank account.</span></div>
        </div>
        ${table(['Expense no.','Date','Category','Cost type','Amount','Account','Description','Action'], rows, 'لا توجد مصروفات مسجلة حتى الآن.')}
      </div>
    `;

    const openCategoryForm = () => {
      document.body.insertAdjacentHTML('beforeend', `
        <div class="modal-backdrop" id="expenseCategoryModal">
          <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="expenseCategoryTitle">
            <div class="modal-head">
              <div><h3 id="expenseCategoryTitle">إضافة تصنيف مصروف</h3><span>سيظهر Category فورًا في نموذج تسجيل المصروف.</span></div>
              <button class="modal-close" id="closeExpenseCategory">×</button>
            </div>
            <form id="expenseCategoryForm" class="stack-form">
              <label>اسم Category
                <input id="expenseCategoryName" required maxlength="120" placeholder="مثال: Electricity المصنع" />
              </label>
              <label>Default type
                <select id="expenseCategoryDefaultType" required>
                  <option value="fixed">Fixed</option>
                  <option value="variable">Variable</option>
                </select>
              </label>
              <small class="field-help">هذا اختيار افتراضي فقط؛ يمكن تغييره عند تسجيل المصروف نفسه.</small>
              <div class="modal-actions">
                <button type="button" class="button secondary" id="cancelExpenseCategory">Cancel</button>
                <button type="submit" class="button" id="saveExpenseCategory">حفظ Category</button>
              </div>
              <div class="modal-status" id="expenseCategoryStatus"></div>
            </form>
          </div>
        </div>
      `);

      const modal = document.getElementById('expenseCategoryModal');
      const status = document.getElementById('expenseCategoryStatus');
      const button = document.getElementById('saveExpenseCategory');
      const close = () => modal?.remove();
      document.getElementById('closeExpenseCategory').onclick = close;
      document.getElementById('cancelExpenseCategory').onclick = close;
      modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

      document.getElementById('expenseCategoryForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const name = document.getElementById('expenseCategoryName').value.trim();
        const defaultType = document.getElementById('expenseCategoryDefaultType').value;
        if (!name) return;
        button.disabled = true;
        button.textContent = 'جارٍ الحفظ…';

        const { error } = await client.from('expense_categories').insert({
          name,
          default_cost_type: defaultType,
          active: true,
        });

        if (error) {
          const dup = /duplicate key|already exists|unique/i.test(error.message || '');
          status.className = 'modal-status error';
          status.textContent = dup
            ? 'فيه تصنيف مصروفات بنفس الاسم في المصنع ده — اختار اسم تاني.'
            : `تعذر إضافة Category: ${error.message}`;
          button.disabled = false;
          button.textContent = 'حفظ Category';
          return;
        }

        close();
        setStatus('تمت إضافة تصنيف المصروف.', 'info');
        await renderRoute(true);
      });
    };

    document.getElementById('openExpenseCategoryForm').onclick = openCategoryForm;
    document.getElementById('openExpenseCategoryEmpty')?.addEventListener('click', openCategoryForm);

    document.getElementById('openExpenseForm').onclick = () => {
      const today = new Date().toISOString().slice(0, 10);
      const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
      const categoryOptions = activeCategories.map((cat) =>
        `<option value="${escapeHtml(cat.id)}" data-cost-type="${escapeHtml(cat.default_cost_type || 'fixed')}">${escapeHtml(cat.name)}</option>`
      ).join('');
      const accountOptions = activeAccounts.map((a) => {
        const bal = balanceByAccount.get(a.id)?.balance;
        return `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)} — ${escapeHtml(factoryMoneyLabel(a.kind))} — الرصيد ${escapeHtml(money(bal))}</option>`;
      }).join('');

      document.body.insertAdjacentHTML('beforeend', `
        <div class="modal-backdrop" id="expenseModal">
          <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="expenseTitle">
            <div class="modal-head">
              <div><h3 id="expenseTitle">تسجيل مصروف</h3><span>تسجيل المصروف ينشئ transactions خروج من Account المختار.</span></div>
              <button class="modal-close" id="closeExpense">×</button>
            </div>
            <form id="expenseForm" class="stack-form">
              <label>Expense no.
                <input id="expenseNumber" required maxlength="120" value="EXP-${stamp}" />
              </label>
              <label>Category
                <select id="expenseCategory" required ${activeCategories.length ? '' : 'disabled'}>
                  <option value="">${activeCategories.length ? 'Select Category' : 'لا توجد تصنيفات Activeة'}</option>
                  ${categoryOptions}
                </select>
              </label>
              <label>Cost type
                <select id="expenseCostType" required>
                  <option value="fixed">Fixed</option>
                  <option value="variable">Variable</option>
                </select>
                <small class="field-help">يُقترح Default type من Category ويمكن تغييره قبل التسجيل.</small>
              </label>
              <label>المبلغ
                <input id="expenseAmount" type="number" min="0.01" step="0.01" required placeholder="مثال: 500" />
              </label>
              <label>حساب الدفع
                <select id="expenseAccount" required ${activeAccounts.length ? '' : 'disabled'}>
                  <option value="">${activeAccounts.length ? 'Select الCash / الBank' : 'لا يوجد حساب Active'}</option>
                  ${accountOptions}
                </select>
              </label>
              <label>Date
                <input id="expenseDate" type="date" value="${today}" required />
              </label>
              <label>Description
                <input id="expenseDescription" maxlength="300" placeholder="مثال: Electricity المصنع" />
              </label>
              <label>Notes
                <input id="expenseNotes" maxlength="300" placeholder="Notes (اختياري)" />
              </label>
              <div class="balance-warning" id="expenseBalanceWarning" hidden></div>
              <div class="modal-actions">
                <button type="button" class="button secondary" id="cancelExpense">Cancel</button>
                <button type="submit" class="button" id="saveExpense" ${activeCategories.length && activeAccounts.length ? '' : 'disabled'}>حفظ المصروف</button>
              </div>
              <div class="global-status" id="expenseStatus"></div>
            </form>
          </div>
        </div>
      `);

      const modal = document.getElementById('expenseModal');
      const categorySelect = document.getElementById('expenseCategory');
      const costTypeSelect = document.getElementById('expenseCostType');
      const accountSelect = document.getElementById('expenseAccount');
      const amountInput = document.getElementById('expenseAmount');
      const balanceWarning = document.getElementById('expenseBalanceWarning');
      const status = document.getElementById('expenseStatus');

      const refreshBalanceWarning = () => {
        const accountBalance = Number(balanceByAccount.get(accountSelect.value)?.balance || 0);
        const amount = Number(amountInput.value || 0);
        if (!accountSelect.value || !(amount > 0)) { balanceWarning.hidden = true; return; }
        const after = accountBalance - amount;
        if (!isNegativeMoney(after)) { balanceWarning.hidden = true; return; }
        const accountName = activeAccounts.find((a) => a.id === accountSelect.value)?.name || '';
        balanceWarning.hidden = false;
        balanceWarning.innerHTML = `تنبيه: رصيد «${escapeHtml(accountName)}» الآن ${money(accountBalance)}، وبعد هذا المصروف يصبح <b>${money(after)}</b> — رصيد سالب. الحفظ مسموح، والرصيد السالب يظهر في شاشة Accountات والتقارير.`;
      };
      accountSelect.addEventListener('change', refreshBalanceWarning);
      amountInput.addEventListener('input', refreshBalanceWarning);
      const saveButton = document.getElementById('saveExpense');
      const close = () => modal?.remove();

      categorySelect.addEventListener('change', () => {
        const option = categorySelect.options[categorySelect.selectedIndex];
        const suggested = option?.dataset?.costType;
        if (suggested === 'fixed' || suggested === 'variable') costTypeSelect.value = suggested;
      });

      document.getElementById('closeExpense').onclick = close;
      document.getElementById('cancelExpense').onclick = close;
      modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

      document.getElementById('expenseForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const expenseNumber = document.getElementById('expenseNumber').value.trim();
        const categoryId = categorySelect.value;
        const costType = costTypeSelect.value;
        const amount = Number(document.getElementById('expenseAmount').value || 0);
        const accountId = document.getElementById('expenseAccount').value;
        if (!expenseNumber) return status.textContent = 'Expense no. مطلوب.';
        if (!categoryId) return status.textContent = 'Select تصنيف المصروف.';
        if (amount <= 0) return status.textContent = 'مبلغ المصروف يجب أن يكون أكبر من صفر.';
        if (!accountId) return status.textContent = 'Select حساب الCash/الBank.';
        if (!['fixed','variable'].includes(costType)) return status.textContent = 'Select Cost type.';

        saveButton.disabled = true;
        saveButton.textContent = 'جارٍ الحفظ…';

        const { error } = await client.rpc('post_expense', {
          p_expense_number: expenseNumber,
          p_category_id: categoryId,
          p_expense_date: document.getElementById('expenseDate').value,
          p_amount: amount,
          p_cost_type: costType,
          p_account_id: accountId,
          p_description: document.getElementById('expenseDescription').value.trim() || null,
          p_notes: document.getElementById('expenseNotes').value.trim() || null,
        });

        if (error) {
          status.textContent = `تعذر تسجيل المصروف: ${error.message}`;
          saveButton.disabled = false;
          saveButton.textContent = 'حفظ المصروف';
          return;
        }

        close();
        setStatus('تم تسجيل المصروف وتحديث رصيد Account.', 'info');
        await renderRoute(true);
      });
    };
    bindInnerNav();
  };
})();
