(() => {
  const root = document.documentElement;
  // Storage access throws when site data is blocked.
  const load = () => { try { return localStorage.getItem('theme'); } catch { return null; } };
  const save = (theme) => { try { localStorage.setItem('theme', theme); } catch {} };

  root.dataset.theme = load() === 'dark' ? 'dark' : 'light';

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('.theme-toggle');
    const label = () => {
      button.title = root.dataset.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', button.title);
    };
    label();
    button.hidden = false;
    button.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      save(root.dataset.theme);
      label();
    });
  });
})();
