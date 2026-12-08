import { useCallback, useEffect, useState } from 'react';
export type Theme = 'light' | 'dark';
export function useKokoTheme() {
  const [theme, setTheme] = useState<Theme>('light');
  useEffect(() => {
    const apply = (value: string) => {
      const next: Theme = value === 'dark' ? 'dark' : 'light';
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
      setTheme(next);
    };
    const off = window.koko?.onThemeChanged(apply);
    void window.koko?.getTheme().then(apply).catch(() => apply('light'));
    return () => off?.();
  }, []);
  const toggleTheme = useCallback(async () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    try {const saved = await window.koko.setTheme(next);setTheme(saved === 'dark' ? 'dark' : 'light');}
    catch (error) {console.error('[KOKO] 테마 저장 실패', error);}
  }, [theme]);
  return { theme, toggleTheme };
}
