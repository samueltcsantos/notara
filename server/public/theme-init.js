// Aplica o tema salvo antes do primeiro paint (evita flash). Sem preferência: segue o sistema.
(function () {
  try {
    var t = localStorage.getItem('notara-theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* armazenamento bloqueado: usa o padrão do sistema */ }
})();
