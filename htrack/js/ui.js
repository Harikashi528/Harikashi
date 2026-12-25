/* ============================================================
   H-Track — ui.js
   Toasts, modal dialogs, confirm dialog, small render helpers
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils;

  function toast(message, kind) {
    var host = document.getElementById('toasts');
    if (!host) return;
    kind = kind || 'info';
    var icons = { ok: '#i-check', err: '#i-flag', info: '#i-flag' };
    var el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.innerHTML = '<svg class="ic"><use href="' + (icons[kind] || icons.info) + '"/></svg><span>' + U.esc(message) + '</span>';
    host.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, 3000);
  }

  /* Generic modal. body: HTML string. actions: [{label,kind,onClick(close)}] */
  function modal(opts) {
    var root = document.getElementById('modalRoot');
    if (!root) return null;

    var wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';

    var actions = (opts.actions || []).map(function (a) {
      return '<button type="button" class="btn ' + (a.kind === 'primary' ? 'btn-primary' : a.kind === 'danger' ? 'btn-danger-soft' : 'btn-ghost') + '" data-act="' + U.esc(a.key) + '">' + U.esc(a.label) + '</button>';
    }).join('');

    wrap.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-label="' + U.esc(opts.title || '') + '">' +
        '<div class="modal-head">' +
          '<h3>' + U.esc(opts.title || '') + '</h3>' +
          '<button type="button" class="modal-close" data-act="__close" aria-label="إغلاق"><svg class="ic"><use href="#i-x"/></svg></button>' +
        '</div>' +
        '<div class="modal-body">' + (opts.body || '') + '</div>' +
        (actions ? '<div class="modal-foot">' + actions + '</div>' : '') +
      '</div>';

    function close() {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) {
      if (e.key === 'Escape') { close(); if (opts.onClose) opts.onClose(); }
    }

    wrap.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) {
        if (e.target === wrap) { close(); if (opts.onClose) opts.onClose(); }
        return;
      }
      var act = btn.getAttribute('data-act');
      if (act === '__close') { close(); if (opts.onClose) opts.onClose(); return; }
      var def = (opts.actions || []).find(function (a) { return a.key === act; });
      if (def && def.onClick) {
        var res = def.onClick(close, wrap);
        if (res && typeof res.then === 'function') {
          var actionButtons = U.$$('[data-act]', wrap);
          actionButtons.forEach(function (actionButton) { actionButton.disabled = true; });
          Promise.resolve(res).then(function (outcome) {
            if (outcome !== false) close();
            else actionButtons.forEach(function (actionButton) { actionButton.disabled = false; });
          }).catch(function (err) {
            actionButtons.forEach(function (actionButton) { actionButton.disabled = false; });
            toast('تعذّر حفظ التغيير: ' + (err && err.message ? err.message : 'خطأ غير معروف'), 'err');
          });
          return;
        }
        if (res !== false) close();
      } else {
        close();
      }
    });

    document.addEventListener('keydown', onKey);
    root.appendChild(wrap);

    var focusable = wrap.querySelector('input, select, textarea, button:not(.modal-close)');
    if (focusable) setTimeout(function () { focusable.focus(); }, 60);

    return { close: close, root: wrap };
  }

  /* Promise-based confirm */
  function confirm(opts) {
    return new Promise(function (resolve) {
      var m = modal({
        title: opts.title || 'تأكيد',
        body: '<p style="color:var(--txt-2);font-size:14px;line-height:1.8">' + U.esc(opts.message || '') + '</p>',
        actions: [
          { key: 'cancel', label: opts.cancelLabel || 'إلغاء', kind: 'ghost', onClick: function () { resolve(false); } },
          { key: 'ok', label: opts.okLabel || 'تأكيد', kind: opts.danger ? 'danger' : 'primary', onClick: function () { resolve(true); } }
        ],
        onClose: function () { resolve(false); }
      });
      if (!m) resolve(false);
    });
  }

  function emptyState(icon, title, text) {
    return '<div class="empty"><div class="empty-mark"><svg class="ic"><use href="' + icon + '"/></svg></div>' +
      '<strong>' + U.esc(title) + '</strong>' +
      (text ? '<p>' + U.esc(text) + '</p>' : '') + '</div>';
  }

  function statCard(o) {
    return '<div class="stat-card' + (o.accent ? ' ' + o.accent : '') + '">' +
      (o.icon ? '<svg class="ic"><use href="' + o.icon + '"/></svg>' : '') +
      '<span class="stat-label">' + U.esc(o.label) + '</span>' +
      '<span class="stat-value">' + U.esc(o.value) + (o.unit ? '<span class="unit">' + U.esc(o.unit) + '</span>' : '') + '</span>' +
      (o.sub ? '<span class="stat-sub">' + U.esc(o.sub) + '</span>' : '') +
      '</div>';
  }

  global.HT = global.HT || {};
  global.HT.UI = { toast: toast, modal: modal, confirm: confirm, emptyState: emptyState, statCard: statCard };
})(window);
