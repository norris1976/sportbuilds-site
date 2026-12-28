(function () {
  var dest = 'https://sportbuilds.co/court-night' + location.pathname + location.search + location.hash;
  var link = document.querySelector('a');
  if (link) link.href = dest;
  location.replace(dest);
})();
