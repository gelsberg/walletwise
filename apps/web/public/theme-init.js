// Applies the light/dark theme before first paint (kept external to satisfy the CSP's script-src 'self').
// A theme the user chose wins everywhere. Without one, the landing and sign-in pages open dark and the
// app opens light. Keep this list in step with DARK_BY_DEFAULT in src/lib/theme.ts.
(function () {
  try {
    var darkByDefault = ['/welcome', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email'];
    var saved = localStorage.getItem('sw-theme');
    var dark = saved === 'dark' || (saved !== 'light' && darkByDefault.indexOf(window.location.pathname) !== -1);
    if (dark) document.documentElement.classList.add('dark');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#160a14' : '#faf3ef');
  } catch (e) {}
})();
