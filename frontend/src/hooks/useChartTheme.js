import { useEffect, useMemo, useState } from 'react';
import { useTheme } from '../context/ThemeContext';

const DARK_CHART_THEME = {
  allow: '#4ADE80',
  warn: '#F4B854',
  danger: '#F87171',
  info: '#78B3FF',
  neutral: '#9CA5B4',
  critical: '#FF8AA1',
  grid: 'rgba(255, 255, 255, 0.11)',
  axis: '#B4BCC8',
  cursor: 'rgba(120, 179, 255, 0.08)',
  tooltipBg: '#17191C',
  tooltipBorder: 'rgba(255, 255, 255, 0.22)',
  tooltipFg: '#F2F4F7',
};

const LIGHT_CHART_THEME = {
  allow: '#157347',
  warn: '#A65C08',
  danger: '#B42323',
  info: '#15499E',
  neutral: '#5A6373',
  critical: '#7E1028',
  grid: 'rgba(20, 22, 26, 0.12)',
  axis: '#4A5260',
  cursor: 'rgba(21, 73, 158, 0.07)',
  tooltipBg: '#FFFFFF',
  tooltipBorder: 'rgba(20, 22, 26, 0.22)',
  tooltipFg: '#14161A',
};

/**
 * Provides contrast-verified Recharts palette tokens synchronized with Dark/Light themes
 * and honors prefers-reduced-motion preferences.
 */
export function useChartTheme() {
  const { isDark } = useTheme();
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event) => setReducedMotion(event.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return useMemo(
    () => ({
      ...(isDark ? DARK_CHART_THEME : LIGHT_CHART_THEME),
      animate: !reducedMotion,
    }),
    [isDark, reducedMotion]
  );
}
