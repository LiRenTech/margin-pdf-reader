// Apply the preference before styles load so a dark page never flashes light.
(() => {
  const key = 'margin:theme';
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const valid = value => ['light', 'dark', 'system'].includes(value);
  const readPreference = () => {
    try { const value = localStorage.getItem(key); return valid(value) ? value : 'system'; }
    catch { return 'system'; }
  };
  let preference = readPreference();
  function apply() {
    const resolved = preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    root.dataset.theme = resolved;
    root.dataset.themePreference = preference;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#171717' : '#fafafa');
    document.dispatchEvent(new CustomEvent('reader:themechange'));
  }
  document.addEventListener('reader:theme-select', event => {
    if (!valid(event.detail)) return;
    preference = event.detail;
    try { localStorage.setItem(key, preference); } catch { /* Keep this session usable without storage. */ }
    apply();
  });
  system.addEventListener('change', () => { if (preference === 'system') apply(); });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { preference = readPreference(); apply(); }
  });
  apply();
})();
