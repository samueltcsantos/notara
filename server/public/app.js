// Interações da Notara: tema, letra sob demanda, abas, copiar. Sem dependências.
(function () {
  'use strict';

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
    texto.textContent = data.plain || 'Letra ainda não disponível.';
    lrc.textContent = data.synced || 'Esta letra não tem versão sincronizada.';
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
    setStatus(panel, 'Carregando letra…');
    fetch('/dados/letra/' + encodeURIComponent(id), { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 404) { fill(panel, {}); setStatus(panel, ''); return null; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) { if (data) { fill(panel, data); setStatus(panel, ''); } })
      .catch(function () { setStatus(panel, 'Não foi possível carregar a letra. Tente de novo.'); })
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
    if (!text || text === 'Letra ainda não disponível.' || text === 'Esta letra não tem versão sincronizada.') {
      setStatus(panel, 'Nada para copiar.');
      return;
    }
    var done = function (ok) {
      var old = btn.textContent;
      btn.textContent = ok ? 'Copiado!' : 'Não foi possível copiar';
      setStatus(panel, ok ? 'Letra copiada.' : 'Copie manualmente.');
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

  // ---- Copiar valor de um campo (chave de API, código Pix) ----
  function copyFrom(btn) {
    var field = document.getElementById(btn.getAttribute('data-target'));
    if (!field) return;
    var original = btn.textContent;
    var done = function (ok) { btn.textContent = ok ? 'Copiado' : 'Selecione e copie'; setTimeout(function () { btn.textContent = original; }, 2000); };
    field.focus(); field.select();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(field.value).then(function () { done(true); }, function () { done(false); });
    } else {
      done(document.execCommand && document.execCommand('copy'));
    }
  }
})();
