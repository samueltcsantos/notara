// Interações da Notara: tema, letra sob demanda, abas, copiar. Sem dependências.
(function () {
  'use strict';

  // Textos traduzidos vêm do servidor em <body data-i18n="{...}">; o português é o fallback.
  var MSG = {
    'lyrics.loading': 'Carregando letra…', 'lyrics.unavailable': 'Letra ainda não disponível.',
    'lyrics.noSynced': 'Esta letra não tem versão sincronizada.', 'lyrics.loadError': 'Não foi possível carregar a letra. Tente de novo.',
    'lyrics.nothingToCopy': 'Nada para copiar.', 'lyrics.copied': 'Copiado!', 'lyrics.copyFailed': 'Não foi possível copiar',
    'lyrics.copiedStatus': 'Letra copiada.', 'lyrics.copyManual': 'Copie manualmente.',
    'dev.copied': 'Copiado', 'dev.copyFail': 'Selecione e copie'
  };
  try {
    var fromServer = JSON.parse(document.body.getAttribute('data-i18n') || '{}');
    for (var k in fromServer) { if (Object.prototype.hasOwnProperty.call(fromServer, k)) MSG[k] = fromServer[k]; }
  } catch (e) { /* mantém o padrão */ }

  // ---- Menu de idioma: fecha ao clicar fora ou com Esc ----
  document.addEventListener('click', function (ev) {
    document.querySelectorAll('details[data-lang-menu][open]').forEach(function (d) {
      if (!d.contains(ev.target)) d.removeAttribute('open');
    });
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    document.querySelectorAll('details[data-lang-menu][open]').forEach(function (d) {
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
  });

  // ---- Letra sob demanda (ao abrir a música) ----
  function fill(panel, data) {
    var texto = panel.querySelector('[data-pane="texto"]');
    var lrc = panel.querySelector('[data-pane="lrc"]');
    texto.textContent = data.plain || MSG['lyrics.unavailable'];
    lrc.textContent = data.synced || MSG['lyrics.noSynced'];
    panel.setAttribute('data-loaded', '1');
  }
  function setStatus(panel, msg) {
    var s = panel.querySelector('[data-status]');
    if (s) s.textContent = msg || '';
  }
  function loadPanel(panel) {
    if (panel.getAttribute('data-loaded') === '1' || panel.getAttribute('data-loading') === '1') return;
    var id = panel.getAttribute('data-song-id');
    panel.setAttribute('data-loading', '1');
    setStatus(panel, MSG['lyrics.loading']);
    fetch('/dados/letra/' + encodeURIComponent(id), { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 404) { fill(panel, {}); setStatus(panel, ''); return null; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) { if (data) { fill(panel, data); setStatus(panel, ''); } })
      .catch(function () { setStatus(panel, MSG['lyrics.loadError']); })
      .finally(function () { panel.removeAttribute('data-loading'); });
  }
  document.querySelectorAll('details.track').forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (d.open) { var p = d.querySelector('.panel'); if (p) loadPanel(p); }
    });
  });

  // ---- Copiar ----
  function copyLyrics(panel, btn) {
    if (!panel) return;
    var visible = panel.querySelector('[role="tabpanel"]:not([hidden])');
    var text = visible ? visible.textContent.trim() : '';
    if (!text || text === MSG['lyrics.unavailable'] || text === MSG['lyrics.noSynced']) {
      setStatus(panel, MSG['lyrics.nothingToCopy']);
      return;
    }
    var done = function (ok) {
      var old = btn.textContent;
      btn.textContent = ok ? MSG['lyrics.copied'] : MSG['lyrics.copyFailed'];
      setStatus(panel, ok ? MSG['lyrics.copiedStatus'] : MSG['lyrics.copyManual']);
      setTimeout(function () { btn.textContent = old; }, 1800);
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

  // Páginas de música já trazem a letra no HTML (data-loaded="1").
  document.querySelectorAll('.panel:not([data-loaded="1"])').forEach(function (p) {
    if (!p.closest('details')) loadPanel(p);
  });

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
