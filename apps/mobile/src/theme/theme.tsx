import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { buildColors, type ThemeColors } from './tokens';
import { useStoreSettings } from '@/lib/api';

const ThemeContext = createContext<ThemeColors>(buildColors());

/** ألوان المكتب من لوحة الإدارة تطغى على الافتراضية */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { data } = useStoreSettings();
  const colors = useMemo(() => buildColors(data?.primary_color, data?.accent_color), [data?.primary_color, data?.accent_color]);
  return <ThemeContext.Provider value={colors}>{children}</ThemeContext.Provider>;
}

export function useColors() {
  return useContext(ThemeContext);
}
