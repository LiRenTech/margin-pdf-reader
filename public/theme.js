// Apply the preference before styles load so a dark page never flashes light.
(() => {
  const key = 'margin:theme';
  const readingKey = 'margin:dark-reading';
  const root = document.documentElement;
  const defaults = { background: 32, text: 255 };
  function normalizeReading(value) {
    const number = (v, fallback, min, max) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.round(Math.min(max, Math.max(min, v)))
        : fallback;
    return {
      background: number(value?.background, defaults.background, 0, 80),
      text: number(value?.text, defaults.text, 160, 255),
    };
  }
  function readReading() {
    try {
      return normalizeReading(JSON.parse(localStorage.getItem(readingKey)));
    } catch {
      return { ...defaults };
    }
  }
  let reading = readReading();
  function applyReading() {
    const { background, text } = reading;
    root.style.setProperty(
      '--pdf-dark-background',
      `rgb(${background}, ${background}, ${background})`,
    );
    // Map inverted pixels linearly from background to text brightness.
    root.style.setProperty('--pdf-dark-contrast', (text - background) / (text + background));
    root.style.setProperty('--pdf-dark-brightness', (text + background) / 255);
    root.dataset.pdfBackground = background;
    root.dataset.pdfText = text;
    document.dispatchEvent(new CustomEvent('reader:readingchange'));
  }
  document.addEventListener('reader:reading-select', (event) => {
    reading = normalizeReading(event.detail);
    try {
      localStorage.setItem(readingKey, JSON.stringify(reading));
    } catch {
      /* Keep the session setting. */
    }
    applyReading();
  });
  const system = matchMedia('(prefers-color-scheme: dark)');
  const valid = (value) => ['light', 'dark', 'system'].includes(value);
  const readPreference = () => {
    try {
      const value = localStorage.getItem(key);
      return valid(value) ? value : 'system';
    } catch {
      return 'system';
    }
  };
  let preference = readPreference();
  function apply() {
    const resolved = preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    root.dataset.theme = resolved;
    root.dataset.themePreference = preference;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', resolved === 'dark' ? '#171717' : '#fafafa');
    document.dispatchEvent(new CustomEvent('reader:themechange'));
  }
  document.addEventListener('reader:theme-select', (event) => {
    if (!valid(event.detail)) return;
    preference = event.detail;
    try {
      localStorage.setItem(key, preference);
    } catch {
      /* Keep this session usable without storage. */
    }
    apply();
  });
  system.addEventListener('change', () => {
    if (preference === 'system') apply();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) {
      preference = readPreference();
      apply();
    }
    if (event.key === readingKey || event.key === null) {
      reading = readReading();
      applyReading();
    }
  });
  applyReading();
  apply();
})();
