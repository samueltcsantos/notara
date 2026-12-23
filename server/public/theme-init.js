// Aplica o tema e o tamanho da letra salvos antes do primeiro paint (evita flash). Sem preferência: segue o sistema.
(function () {
  try {
    var t = localStorage.getItem('notara-theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    var z = localStorage.getItem('notara-letra');
    if (/^[0-4]$/.test(z || '')) document.documentElement.setAttribute('data-letra', z);
  } catch (e) { /* armazenamento bloqueado: usa o padrão do sistema */ }
})();
