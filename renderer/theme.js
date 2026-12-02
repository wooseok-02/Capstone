/* App-wide UI theme: main process persists the choice and sends it to every window. */
'use strict';
(() => {
  const api = window.koko;
  const root = document.documentElement;
  function apply(next) {
    const theme = next === 'dark' ? 'dark' : 'light';
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    const toggle = document.getElementById('theme-dark-toggle');
    if (toggle) toggle.checked = theme === 'dark';
    const state = document.getElementById('theme-current-state');
    if (state) state.textContent = theme === 'dark' ? '다크모드 사용 중' : '라이트모드 사용 중';
    const quick = document.getElementById('theme-quick-toggle');
    if (quick) {
      quick.textContent = theme === 'dark' ? '☀ 라이트모드' : '☾ 다크모드';
      quick.setAttribute('aria-label', theme === 'dark' ? '라이트모드로 변경' : '다크모드로 변경');
      quick.setAttribute('aria-pressed', String(theme === 'dark'));
    }
    const authButton = document.getElementById('auth-theme-toggle');
    if (authButton) {
      authButton.textContent = theme === 'dark' ? '☀ 라이트모드' : '☾ 다크모드';
      authButton.setAttribute('aria-pressed', String(theme === 'dark'));
    }
    return theme;
  }
  async function setTheme(theme) {
    const previous = root.dataset.theme || 'light';
    apply(theme); // immediate feedback, rolled back if the main process refuses
    try {
      if (!api?.setTheme) throw new Error('테마 저장 기능을 이용할 수 없습니다.');
      apply(await api.setTheme(theme));
    } catch (error) {
      apply(previous);
      const state = document.getElementById('theme-current-state');
      if (state) state.textContent = '설정 저장 실패: ' + (error.message || '알 수 없는 오류');
    }
  }
  window.kokoTheme = Object.freeze({ apply, setTheme });
  // Listen before reading; a change sent during load cannot be missed.
  api?.onThemeChanged?.(apply);
  const bindThemeControls = () => {
    document.getElementById('theme-dark-toggle')?.addEventListener('change', (event) =>
      void setTheme(event.target.checked ? 'dark' : 'light'));
    document.getElementById('theme-quick-toggle')?.addEventListener('click', () =>
      void setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));
    document.getElementById('auth-theme-toggle')?.addEventListener('click', () =>
      void setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));
    apply(root.dataset.theme);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindThemeControls, { once: true });
  else bindThemeControls();
  api?.getTheme?.().then(apply).catch(() => apply('light'));
})();
