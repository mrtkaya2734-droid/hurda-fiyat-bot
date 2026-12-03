// Sayfa çizilmeden önce temayı uygular (yanıp sönmeyi önler).
(function () {
  var secim = localStorage.getItem('defter-tema') || 'sistem';
  var koyu = secim === 'koyu' ||
    (secim === 'sistem' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = koyu ? 'dark' : 'light';
})();
