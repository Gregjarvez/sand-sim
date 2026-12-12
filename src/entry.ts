if (new URLSearchParams(location.search).has('lightbox')) {
  void import('./lightbox/editor.ts')
} else {
  void import('./main.ts')
}
