// Interações da Notara: tema, menus, abas, tamanho da letra e copiar. Sem dependências.
(function () {
  'use strict';

  // Textos traduzidos vêm do servidor em <body data-i18n="{...}">; o português é o fallback.
  var MSG = {
    'lyrics.unavailable': 'Letra ainda não disponível.', 'lyrics.nothingToCopy': 'Nada para copiar.',
    'lyrics.copied': 'Copiado!', 'lyrics.copyFailed': 'Não foi possível copiar',
    'lyrics.copiedStatus': 'Letra copiada.', 'lyrics.copyManual': 'Copie manualmente.',
    'dev.copied': 'Copiado', 'dev.copyFail': 'Selecione e copie'
  };
  try {
    var fromServer = JSON.parse(document.body.getAttribute('data-i18n') || '{}');
    for (var k in fromServer) { if (Object.prototype.hasOwnProperty.call(fromServer, k)) MSG[k] = fromServer[k]; }
  } catch (e) { /* mantém o padrão */ }

  // ---- Menus (idioma, baixar): fecham ao clicar fora ou com Esc ----
  document.addEventListener('click', function (ev) {
    document.querySelectorAll('details[data-menu][open]').forEach(function (d) {
      if (!d.contains(ev.target)) d.removeAttribute('open');
    });
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    document.querySelectorAll('details[data-menu][open]').forEach(function (d) {
      d.removeAttribute('open');
      var s = d.querySelector('summary'); if (s) s.focus();
    });
  });

  // ---- Tema ----
  var root = document.documentElement;
  document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var dark = root.getAttribute('data-theme')
        ? root.getAttribute('data-theme') === 'dark'
        : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      var next = dark ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('notara-theme', next); } catch (e) { /* ignora */ }
    });
  });

  // ---- Abas ----
  function selectTab(panel, tab) {
    panel.querySelectorAll('[role="tab"]').forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    panel.querySelectorAll('[role="tabpanel"]').forEach(function (p) {
      p.hidden = p.getAttribute('data-pane') !== tab.getAttribute('data-tab');
    });
  }
  document.addEventListener('click', function (ev) {
    var target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    var tab = target.closest('[role="tab"]');
    if (tab) { selectTab(tab.closest('.panel'), tab); return; }

    var copy = target.closest('[data-action="copy"]');
    if (copy) copyLyrics(copy.closest('.panel'), copy);

    var copyValue = target.closest('[data-action="copy-value"]');
    if (copyValue) copyFrom(copyValue);

    if (target.closest('[data-action="smaller"]')) setSize(size - 1);
    if (target.closest('[data-action="larger"]')) setSize(size + 1);
  });

  // Setas entre as abas (padrão de teclado para role="tab").
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    var tab = ev.target instanceof Element ? ev.target.closest('[role="tab"]') : null;
    if (!tab) return;
    var tabs = Array.prototype.slice.call(tab.parentNode.querySelectorAll('[role="tab"]'));
    var next = tabs[(tabs.indexOf(tab) + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(next.closest('.panel'), next);
    next.focus();
  });

  // ---- Tamanho da letra (0 a 4; 1 é o padrão). O theme-init.js aplica o valor salvo antes do primeiro paint. ----
  var saved = root.getAttribute('data-letra');
  var size = saved === null ? 1 : Number(saved);
  function setSize(n) {
    size = Math.min(4, Math.max(0, n));
    root.setAttribute('data-letra', String(size));
    try { localStorage.setItem('notara-letra', String(size)); } catch (e) { /* ignora */ }
    syncSize();
  }
  function syncSize() {
    document.querySelectorAll('[data-action="smaller"]').forEach(function (b) { b.disabled = size === 0; });
    document.querySelectorAll('[data-action="larger"]').forEach(function (b) { b.disabled = size === 4; });
  }
  syncSize();

  function setStatus(panel, msg) {
    var s = panel.querySelector('[data-status]');
    if (s) s.textContent = msg || '';
  }

  // ---- Copiar ----
  var timer = null, oldLabel = '';
  function copyLyrics(panel, btn) {
    if (!panel) return;
    var visible = panel.querySelector('[data-pane]:not([hidden])');
    var text = visible ? visible.textContent.trim() : '';
    if (!text || text === MSG['lyrics.unavailable']) {
      setStatus(panel, MSG['lyrics.nothingToCopy']);
      return;
    }
    var done = function (ok) {
      var label = btn.querySelector('[data-label]') || btn;
      if (timer) { clearTimeout(timer); } else { oldLabel = label.textContent; }
      label.textContent = ok ? MSG['lyrics.copied'] : MSG['lyrics.copyFailed'];
      setStatus(panel, ok ? MSG['lyrics.copiedStatus'] : MSG['lyrics.copyManual']);
      timer = setTimeout(function () { label.textContent = oldLabel; timer = null; setStatus(panel, ''); }, 2500);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
    } else {
      done(fallbackCopy(text));
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // ---- Copiar o valor de um campo (chave de API, código Pix) ----
  function copyFrom(btn) {
    var field = document.getElementById(btn.getAttribute('data-target'));
    if (!field) return;
    var original = btn.textContent;
    var done = function (ok) { btn.textContent = ok ? MSG['dev.copied'] : MSG['dev.copyFail']; setTimeout(function () { btn.textContent = original; }, 2000); };
    field.focus(); field.select();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(field.value).then(function () { done(true); }, function () { done(false); });
    } else {
      done(document.execCommand && document.execCommand('copy'));
    }
  }
})();
