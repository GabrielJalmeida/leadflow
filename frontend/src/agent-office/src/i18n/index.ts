/**
 * Tiny i18n layer (no dependency). Dictionaries are split by owner to avoid
 * edit conflicts: common.ts (states/shared), app.ts (app shell), landing.ts (site).
 * Usage: const t = useT(); t('state.working') / t('activity.tool.start', { tool: 'Read' })
 * Missing keys fall back to English, then to the key itself.
 */
import { useCallback } from 'react';
import { useOfficeStore, type Locale } from '../state/store.ts';
import { commonMessages } from './common.ts';

export type Dict = Record<string, string>;
export type Messages = Record<Locale, Dict>;

const sources: Messages[] = [commonMessages];

export const messages: Messages = {
  en: Object.assign({}, ...sources.map((s) => s.en)),
  'pt-BR': Object.assign({}, ...sources.map((s) => s['pt-BR'])),
};

export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'pt-BR', label: 'Português (BR)' },
];

export function translate(locale: Locale, key: string, params?: Record<string, string | number>): string {
  const raw = messages[locale]?.[key] ?? messages.en[key] ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, name: string) => (params[name] !== undefined ? String(params[name]) : `{${name}}`));
}

export function useT() {
  const locale = useOfficeStore((s) => s.settings.locale);
  return useCallback((key: string, params?: Record<string, string | number>) => translate(locale, key, params), [locale]);
}

export function useLocale(): Locale {
  return useOfficeStore((s) => s.settings.locale);
}
