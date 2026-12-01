import React, { useMemo, useState } from 'react';
import { Languages, Save, Search, RotateCcw, MousePointerClick, Undo2 } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import {
  Language,
  TRANSLATIONS,
  TRANSLATION_GROUPS,
  TranslationKey,
  getTranslation
} from '../../utils/translations';

type Draft = Partial<Record<Language, Partial<Record<TranslationKey, string>>>>;

const ALL_KEYS = Object.keys(TRANSLATIONS.en) as TranslationKey[];

const groupOf = (key: string) => TRANSLATION_GROUPS.find((g) => key.startsWith(g.prefix))?.label ?? 'Other';

export const TranslationsManager: React.FC = () => {
  const {
    translationOverrides,
    updateTranslations,
    resetTranslation,
    setIsInlineEditMode,
    setCurrentView
  } = usePortfolio();

  const [draft, setDraft] = useState<Draft>({});
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<string>('All');
  const [isSaving, setIsSaving] = useState(false);

  const currentValue = (key: TranslationKey, lang: Language) =>
    draft[lang]?.[key] ?? getTranslation(key, lang, translationOverrides);

  const isCustomized = (key: TranslationKey) =>
    Boolean(translationOverrides.en?.[key] || translationOverrides.km?.[key]);

  const pendingCount = (draft.en ? Object.keys(draft.en).length : 0) + (draft.km ? Object.keys(draft.km).length : 0);

  const filteredKeys = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_KEYS.filter((key) => {
      if (activeGroup !== 'All' && groupOf(key) !== activeGroup) return false;
      if (!q) return true;
      return (
        key.toLowerCase().includes(q) ||
        getTranslation(key, 'en', translationOverrides).toLowerCase().includes(q) ||
        getTranslation(key, 'km', translationOverrides).toLowerCase().includes(q)
      );
    });
  }, [query, activeGroup, translationOverrides]);

  const groups = ['All', ...TRANSLATION_GROUPS.map((g) => g.label)];

  const handleChange = (key: TranslationKey, lang: Language, value: string) => {
    setDraft((prev) => ({ ...prev, [lang]: { ...prev[lang], [key]: value } }));
  };

  const handleSave = async () => {
    if (pendingCount === 0) return;
    setIsSaving(true);
    try {
      // An emptied field falls back to the built-in wording.
      const clean = (lang: Language) =>
        Object.fromEntries(Object.entries(draft[lang] ?? {}).map(([k, v]) => [k, (v ?? '').trim()]));
      await updateTranslations({ en: clean('en'), km: clean('km') });
      setDraft({});
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async (key: TranslationKey) => {
    setDraft((prev) => {
      const next: Draft = { en: { ...prev.en }, km: { ...prev.km } };
      delete next.en![key];
      delete next.km![key];
      return next;
    });
    if (isCustomized(key)) await resetTranslation(key);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl p-6 border border-zinc-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#EA580C]">Bilingual Copy</span>
          <h2 className="text-2xl font-extrabold text-zinc-950 flex items-center gap-2">
            <Languages className="w-6 h-6 text-[#EA580C]" />
            Website Text — English &amp; ខ្មែរ
          </h2>
          <p className="text-sm text-zinc-500 mt-0.5">
            Edit every heading, label and button on the site in both languages. Leave a field empty to use the default wording.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsInlineEditMode(true);
              setCurrentView('portfolio');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-zinc-800 text-xs font-bold hover:bg-zinc-50"
          >
            <MousePointerClick className="w-4 h-4 text-[#EA580C]" />
            <span>Edit Directly on Website</span>
          </button>
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setDraft({})}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-zinc-600 text-xs font-bold hover:bg-zinc-50"
            >
              <Undo2 className="w-4 h-4" />
              <span>Discard</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={pendingCount === 0 || isSaving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#D94F04] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md transition-all"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saving…' : pendingCount > 0 ? `Save ${pendingCount} Change${pendingCount > 1 ? 's' : ''}` : 'Saved'}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-3xl p-4 border border-zinc-200/80 shadow-xs space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search English or Khmer text…"
            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm outline-none focus:border-[#EA580C]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setActiveGroup(g)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                activeGroup === g
                  ? 'bg-zinc-900 text-white border-zinc-900'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Rows */}
      <div className="bg-white rounded-3xl border border-zinc-200/80 shadow-xs divide-y divide-zinc-100">
        <div className="hidden md:grid grid-cols-[180px_1fr_1fr_40px] gap-4 px-6 py-3 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
          <span>Location</span>
          <span>English</span>
          <span>ខ្មែរ (Khmer)</span>
          <span />
        </div>
        {filteredKeys.length === 0 && (
          <p className="px-6 py-10 text-center text-sm text-zinc-500">No text matches your search.</p>
        )}
        {filteredKeys.map((key) => {
          const edited = draft.en?.[key] !== undefined || draft.km?.[key] !== undefined;
          return (
            <div key={key} className="grid grid-cols-1 md:grid-cols-[180px_1fr_1fr_40px] gap-3 md:gap-4 px-6 py-4 items-start">
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#EA580C]">{groupOf(key)}</span>
                <p className="text-xs font-mono text-zinc-400 break-all">{key}</p>
                {(edited || isCustomized(key)) && (
                  <span
                    className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      edited ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {edited ? 'Unsaved' : 'Customized'}
                  </span>
                )}
              </div>
              {(['en', 'km'] as Language[]).map((lang) => {
                const value = currentValue(key, lang);
                const long = TRANSLATIONS.en[key].length > 60;
                return (
                  <label key={lang} className="block">
                    <span className="md:hidden block text-[11px] font-bold text-zinc-500 mb-1">
                      {lang === 'en' ? 'English' : 'ខ្មែរ (Khmer)'}
                    </span>
                    {long ? (
                      <textarea
                        rows={3}
                        lang={lang}
                        value={value}
                        onChange={(e) => handleChange(key, lang, e.target.value)}
                        placeholder={TRANSLATIONS[lang][key]}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm outline-none focus:border-[#EA580C] resize-y leading-relaxed"
                      />
                    ) : (
                      <input
                        type="text"
                        lang={lang}
                        value={value}
                        onChange={(e) => handleChange(key, lang, e.target.value)}
                        placeholder={TRANSLATIONS[lang][key]}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm outline-none focus:border-[#EA580C]"
                      />
                    )}
                  </label>
                );
              })}
              <button
                type="button"
                onClick={() => handleReset(key)}
                disabled={!isCustomized(key) && !edited}
                title="Restore default wording"
                className="p-2 rounded-xl text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent justify-self-start"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
