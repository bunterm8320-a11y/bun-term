import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MousePointerClick, X, Save, Check, Languages, RotateCcw } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { Language, TRANSLATIONS, TranslationKey, TranslationOverrides, getTranslation } from '../../utils/translations';
import { SiteSettings, StudioProfile } from '../../types';

// Direct (on-page) editing for the owner. While active, hovering any text the CMS controls outlines it, and clicking
// opens a small editor. Elements are matched by their rendered text, so page components need no extra markup.

type EditTarget =
  | { kind: 'translation'; key: TranslationKey; label: string }
  | { kind: 'single'; label: string; value: string; multiline: boolean; save: (value: string) => Promise<void> };

const normalize = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[“"']+|[”"']+$/g, '')
    .replace(/[.]+$/, '')
    .trim();

const PROFILE_FIELDS: [keyof StudioProfile, string][] = [
  ['designerName', 'Designer name'],
  ['brandTitle', 'Brand title'],
  ['headlinePrefix', 'Hero headline'],
  ['headlineHighlight', 'Hero headline highlight'],
  ['subtitle', 'Hero subtitle'],
  ['experienceBadge', 'Experience badge'],
  ['location', 'Location'],
  ['workingHours', 'Working hours'],
  ['metricYears', 'Years metric'],
  ['metricProjects', 'Projects metric'],
  ['metricClients', 'Clients metric'],
  ['metricCountries', 'Countries metric']
];

const SETTINGS_FIELDS: [keyof SiteSettings, string][] = [
  ['siteName', 'Site name'],
  ['logoText', 'Logo text'],
  ['siteDescription', 'Site description'],
  ['contactEmail', 'Contact email'],
  ['contactPhone', 'Contact phone'],
  ['contactTelegram', 'Telegram'],
  ['address', 'Studio address'],
  ['workingHours', 'Working hours'],
  ['footerText', 'Footer text'],
  ['copyrightText', 'Copyright text']
];

export const InlineEditLayer: React.FC = () => {
  const {
    isOwnerMode,
    isInlineEditMode,
    setIsInlineEditMode,
    currentView,
    language,
    translationOverrides,
    updateTranslations,
    resetTranslation,
    studioProfile,
    updateStudioProfile,
    siteSettings,
    updateSiteSettings,
    projects,
    updateProject,
    services,
    updateService,
    brands,
    updateBrand,
    testimonials,
    updateTestimonial
  } = usePortfolio();

  const active = isOwnerMode && isInlineEditMode && currentView === 'portfolio';
  const [target, setTarget] = useState<EditTarget | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef<HTMLElement | null>(null);

  // Text → editable source, for the language currently shown. Record and profile content wins over UI copy.
  const lookup = useMemo(() => {
    const map = new Map<string, EditTarget>();
    const add = (value: string | undefined, entry: EditTarget) => {
      const k = value ? normalize(value) : '';
      if (k.length > 1 && !map.has(k)) map.set(k, entry);
    };
    const single = (label: string, value: string, save: (v: string) => Promise<void>): EditTarget => ({
      kind: 'single',
      label,
      value,
      multiline: value.length > 60,
      save
    });

    projects.forEach((p) => {
      add(p.title, single(`Project title · ${p.title}`, p.title, (v) => updateProject(p.id, { title: v })));
      add(p.summary, single(`Project summary · ${p.title}`, p.summary, (v) => updateProject(p.id, { summary: v })));
      add(p.description, single(`Project description · ${p.title}`, p.description, (v) => updateProject(p.id, { description: v })));
      add(p.client, single(`Project client · ${p.title}`, p.client, (v) => updateProject(p.id, { client: v })));
    });
    services.forEach((s) => {
      add(s.title, single(`Service title · ${s.title}`, s.title, (v) => updateService(s.id, { title: v })));
      add(s.description, single(`Service description · ${s.title}`, s.description, (v) => updateService(s.id, { description: v })));
    });
    brands.forEach((b) => {
      add(b.name, single('Client / brand name', b.name, (v) => updateBrand(b.id, { name: v })));
      if (b.industry) add(b.industry, single(`Industry · ${b.name}`, b.industry, (v) => updateBrand(b.id, { industry: v })));
    });
    testimonials.forEach((tm) => {
      add(tm.quote, single(`Testimonial · ${tm.author}`, tm.quote, (v) => updateTestimonial(tm.id, { quote: v })));
      add(tm.author, single('Testimonial author', tm.author, (v) => updateTestimonial(tm.id, { author: v })));
      add(tm.role, single(`Role · ${tm.author}`, tm.role, (v) => updateTestimonial(tm.id, { role: v })));
    });
    PROFILE_FIELDS.forEach(([field, label]) => {
      const value = studioProfile[field];
      add(value, single(label, value, (v) => updateStudioProfile({ [field]: v } as Partial<StudioProfile>)));
    });
    SETTINGS_FIELDS.forEach(([field, label]) => {
      const value = siteSettings[field];
      add(value, single(label, value, async (v) => {
        await updateSiteSettings({ [field]: v } as Partial<SiteSettings>);
        // Email and phone are mirrored on the studio profile, as in the Contact & Socials manager.
        if (field === 'contactEmail') await updateStudioProfile({ email: v });
        if (field === 'contactPhone') await updateStudioProfile({ phone: v });
      }));
    });
    (Object.keys(TRANSLATIONS.en) as TranslationKey[]).forEach((key) => {
      add(getTranslation(key, language, translationOverrides), { kind: 'translation', key, label: key });
    });
    return map;
  }, [projects, services, brands, testimonials, studioProfile, siteSettings, language, translationOverrides]);

  // Read through a ref so the document listeners stay attached across re-renders.
  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;

  const findTarget = useCallback(
    (start: EventTarget | null): { el: HTMLElement; entry: EditTarget } | null => {
      let el = start instanceof HTMLElement ? start : start instanceof SVGElement ? start.parentElement : null;
      for (let depth = 0; el && depth < 4; depth++, el = el.parentElement) {
        if (el.closest('[data-inline-edit-ui], input, textarea, select, [contenteditable="true"]')) return null;
        const text = el.textContent;
        if (!text || text.length > 600) continue;
        const entry = lookupRef.current.get(normalize(text));
        if (entry) return { el, entry };
      }
      return null;
    },
    []
  );

  useEffect(() => {
    if (!active) return;
    document.body.classList.add('inline-edit-active');

    const clearHover = () => {
      hoveredRef.current?.classList.remove('inline-edit-target');
      hoveredRef.current = null;
    };
    const onOver = (e: MouseEvent) => {
      const found = findTarget(e.target);
      if (found?.el === hoveredRef.current) return;
      clearHover();
      if (found) {
        found.el.classList.add('inline-edit-target');
        hoveredRef.current = found.el;
      }
    };
    const onClick = (e: MouseEvent) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      const found = findTarget(e.target);
      if (!found) return;
      e.preventDefault();
      e.stopPropagation();
      setTarget(found.entry);
    };

    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('mouseover', onOver, true);
      document.removeEventListener('click', onClick, true);
      clearHover();
      document.body.classList.remove('inline-edit-active');
    };
  }, [active, findTarget]);

  useEffect(() => {
    if (!active) setTarget(null);
  }, [active]);

  if (!isOwnerMode || currentView !== 'portfolio') return null;

  return (
    <div data-inline-edit-ui>
      {/* Toggle / status pill */}
      <div className="fixed bottom-4 sm:bottom-6 right-4 sm:right-6 z-[45]">
        {active ? (
          <div className="flex items-center gap-2 pl-4 pr-1.5 py-1.5 rounded-full bg-zinc-950 text-white shadow-2xl border border-white/10">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500" />
            </span>
            <span className="text-xs font-semibold hidden sm:inline">Click any outlined text to edit</span>
            <button
              type="button"
              onClick={() => setIsInlineEditMode(false)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold text-white"
              style={{ backgroundColor: 'var(--theme-primary, #EA580C)' }}
            >
              <Check className="w-3.5 h-3.5" />
              Done
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsInlineEditMode(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-zinc-950/90 hover:bg-zinc-950 text-white text-xs font-bold shadow-2xl border border-white/10 backdrop-blur-md transition-transform hover:scale-105"
          >
            <MousePointerClick className="w-4 h-4 text-orange-400" />
            Edit Directly
          </button>
        )}
      </div>

      <AnimatePresence>
        {active && target && (
          <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 sm:p-6 bg-black/40 backdrop-blur-[2px]">
            <div className="fixed inset-0" onClick={() => setTarget(null)} />
            <motion.div
              ref={panelRef}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.18 }}
              className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-zinc-200 overflow-hidden"
            >
              <InlineEditorForm
                key={target.kind === 'translation' ? target.key : target.label}
                target={target}
                overrides={translationOverrides}
                onClose={() => setTarget(null)}
                onSaveTranslation={async (key, en, km) => {
                  await updateTranslations({ en: { [key]: en.trim() }, km: { [key]: km.trim() } });
                }}
                onResetTranslation={resetTranslation}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface InlineEditorFormProps {
  target: EditTarget;
  overrides: TranslationOverrides;
  onClose: () => void;
  onSaveTranslation: (key: TranslationKey, en: string, km: string) => Promise<void>;
  onResetTranslation: (key: TranslationKey) => Promise<void>;
}

const InlineEditorForm: React.FC<InlineEditorFormProps> = ({
  target,
  overrides,
  onClose,
  onSaveTranslation,
  onResetTranslation
}) => {
  const [values, setValues] = useState<Record<Language, string>>(() =>
    target.kind === 'translation'
      ? { en: getTranslation(target.key, 'en', overrides), km: getTranslation(target.key, 'km', overrides) }
      : { en: target.value, km: '' }
  );
  const [saving, setSaving] = useState(false);

  const isTranslation = target.kind === 'translation';
  const multiline = isTranslation ? TRANSLATIONS.en[target.key].length > 60 : target.multiline;
  const customized = isTranslation && Boolean(overrides.en?.[target.key] || overrides.km?.[target.key]);

  const save = async () => {
    setSaving(true);
    try {
      if (target.kind === 'translation') await onSaveTranslation(target.key, values.en, values.km);
      else await target.save(values.en.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const field = (lang: Language, label: string) => (
    <label key={lang} className="block">
      <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-1">{label}</span>
      {multiline ? (
        <textarea
          rows={4}
          lang={lang}
          autoFocus={lang === 'en'}
          value={values[lang]}
          onChange={(e) => setValues((v) => ({ ...v, [lang]: e.target.value }))}
          className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm outline-none focus:border-[#EA580C] resize-y leading-relaxed"
        />
      ) : (
        <input
          type="text"
          lang={lang}
          autoFocus={lang === 'en'}
          value={values[lang]}
          onChange={(e) => setValues((v) => ({ ...v, [lang]: e.target.value }))}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
          className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm outline-none focus:border-[#EA580C]"
        />
      )}
    </label>
  );

  return (
    <>
      <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between gap-3 bg-zinc-50/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--theme-light, #FFF7ED)', color: 'var(--theme-primary, #EA580C)' }}
          >
            <Languages className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-950">{isTranslation ? 'Edit website text' : 'Edit information'}</h3>
            <p className="text-xs text-zinc-500 truncate font-mono">{target.label}</p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="p-2 rounded-xl text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200" aria-label="Close editor">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-6 space-y-4">
        {isTranslation ? (
          <>
            {field('en', 'English')}
            {field('km', 'ខ្មែរ (Khmer)')}
            <p className="text-[11px] text-zinc-400">Leave a language empty to use the default wording.</p>
          </>
        ) : (
          field('en', 'Text')
        )}
      </div>

      <div className="px-6 py-4 border-t border-zinc-100 flex items-center justify-between gap-2">
        {customized && target.kind === 'translation' ? (
          <button
            type="button"
            onClick={async () => {
              await onResetTranslation(target.key);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-500 hover:text-zinc-900"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore default
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-600 hover:bg-zinc-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold shadow-md disabled:opacity-60"
            style={{ backgroundColor: 'var(--theme-primary, #EA580C)' }}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </>
  );
};
