/**
 * UI Bileşenleri: Native Dialog, Drawer, Responsive Tablo, Toast, Formatlama
 */
window.CinarUI = (() => {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const money = (n) => new Intl.NumberFormat('tr-TR', {
    style: 'currency', currency: 'TRY', maximumFractionDigits: 0
  }).format(Number(n || 0));

  function toast(msg, duration = 2600) {
    if (window.CinarComponents && typeof window.CinarComponents.showRichToast === 'function') {
      window.CinarComponents.showRichToast(msg, 'success', duration);
      return;
    }
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), duration);
  }

  // Modern Web Guidance: closedby="any" fallback
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    document.addEventListener('DOMContentLoaded', () => {
      const outside = (e, d) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach(d => {
        let pressedOut = false;
        d.addEventListener('pointerdown', e => { pressedOut = outside(e, d); });
        d.addEventListener('pointerup', e => { if (pressedOut && outside(e, d)) d.close(); });
      });
    });
  }

  function openFormDialog({ kicker = 'KAYIT', title, fieldsHtml, submitLabel = 'Kaydet', onSubmit, onMount }) {
    const dialog = document.getElementById('appDialog');
    const form = document.getElementById('recordForm');
    document.getElementById('modalKicker').textContent = kicker;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('submitModalBtn').textContent = submitLabel;
    document.getElementById('formFields').innerHTML = fieldsHtml;

    form.onsubmit = async (e) => {
      e.preventDefault();
      const btn = document.getElementById('submitModalBtn');
      btn.disabled = true;
      try {
        await onSubmit(new FormData(form), form);
        dialog.close();
      } catch (err) {
        toast(err.message || 'İşlem başarısız');
      } finally {
        btn.disabled = false;
      }
    };

    document.getElementById('closeModal').onclick = () => dialog.close();
    document.getElementById('cancelModal').onclick = () => dialog.close();

    dialog.showModal();
    window.CinarIcons.refresh(dialog);
    if (onMount) onMount(form, dialog);
  }

  function confirmAction({ title = 'Onaylıyor musunuz?', message, okLabel = 'Onayla', onConfirm }) {
    const dialog = document.getElementById('confirmDialog');
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmBody').innerHTML = message;
    const okBtn = document.getElementById('confirmOkBtn');
    okBtn.textContent = okLabel;

    const close = () => dialog.close();
    document.getElementById('confirmCancelBtn').onclick = close;
    document.getElementById('confirmCloseX').onclick = close;
    okBtn.onclick = async () => {
      okBtn.disabled = true;
      try {
        await onConfirm();
        dialog.close();
      } catch (err) {
        toast(err.message || 'Hata oluştu');
      } finally {
        okBtn.disabled = false;
      }
    };
    dialog.showModal();
    window.CinarIcons.refresh(dialog);
  }

  function openDrawer({ kicker = 'DETAY', title, bodyHtml, onMount }) {
    const drawer = document.getElementById('detailDrawer');
    document.getElementById('drawerKicker').textContent = kicker;
    document.getElementById('drawerTitle').textContent = title;
    document.getElementById('drawerBody').innerHTML = bodyHtml;
    drawer.classList.remove('hidden');
    document.getElementById('closeDrawerBtn').onclick = () => drawer.classList.add('hidden');
    window.CinarIcons.refresh(drawer);
    if (onMount) onMount(drawer);
  }

  function closeDrawer() {
    document.getElementById('detailDrawer').classList.add('hidden');
  }

  function renderField({ name, label, type = 'text', value = '', options = [], required = false, placeholder = '', full = false }) {
    const req = required ? 'required' : '';
    let inputHtml = '';
    if (type === 'select') {
      inputHtml = `<select name="${name}" ${req}>${options.map(o => {
        const val = typeof o === 'object' ? o.value : o;
        const lbl = typeof o === 'object' ? o.label : o;
        const sel = String(val) === String(value) ? 'selected' : '';
        return `<option value="${esc(val)}" ${sel}>${esc(lbl)}</option>`;
      }).join('')}</select>`;
    } else if (type === 'textarea') {
      inputHtml = `<textarea name="${name}" placeholder="${esc(placeholder)}" ${req}>${esc(value)}</textarea>`;
    } else {
      const step = type === 'number' ? 'step="any"' : '';
      inputHtml = `<input name="${name}" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${step} ${req}>`;
    }
    return `<div class="field" ${full ? 'style="grid-column:1/-1"' : ''}><label>${esc(label)}</label>${inputHtml}</div>`;
  }

  function renderTable({ columns, rows, emptyTitle = 'Henüz kayıt bulunmuyor', emptyDesc = 'Yeni kayıt ekleyerek başlayabilirsiniz.', caption = 'Veri tablosu' }) {
    if (!rows.length) {
      return `<div class="empty-state"><div class="empty-icon"><i data-lucide="inbox"></i></div><b>${esc(emptyTitle)}</b><p>${esc(emptyDesc)}</p></div>`;
    }
    return `
      <div class="table-wrapper" tabindex="0" role="region" aria-label="${esc(caption)}">
        <table>
          <caption class="sr-only">${esc(caption)}</caption>
          <thead><tr>${columns.map(c => `<th scope="col">${esc(c.label)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map(r => `<tr>${columns.map(c => `<td data-label="${esc(c.label)}">${c.render ? c.render(r) : esc(r[c.key] ?? '—')}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function initTabs(container) {
    const tabs = [...container.querySelectorAll('[role="tab"]')];
    const panels = [...container.querySelectorAll('[role="tabpanel"]')];
    const activate = (tab) => {
      tabs.forEach(t => {
        const sel = t === tab;
        t.setAttribute('aria-selected', sel ? 'true' : 'false');
        t.toggleAttribute('focusgroupstart', sel);
      });
      panels.forEach(p => {
        const show = p.getAttribute('aria-labelledby') === tab.id;
        if (show) {
          p.removeAttribute('hidden');
          p.setAttribute('tabindex', '0');
        } else {
          p.setAttribute('hidden', 'until-found');
          p.removeAttribute('tabindex');
        }
      });
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    tabs.forEach(t => t.addEventListener('click', () => activate(t)));
  }

  return { esc, money, toast, openFormDialog, confirmAction, openDrawer, closeDrawer, renderField, renderTable, initTabs };
})();
