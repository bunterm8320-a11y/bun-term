import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  Project,
  ProjectCategoryItem,
  ServiceItem,
  BrandClient,
  Testimonial,
  Inquiry,
  InquiryStatus,
  HeroConfig,
  HeroSlideImage,
  NavigationMenuItem,
  WebsiteSection,
  SiteSettings,
  StudioProfile,
  MediaAsset,
  CmsToast,
  CvResumeConfig
} from '../types';
import {
  INITIAL_PROJECTS,
  INITIAL_CATEGORIES,
  INITIAL_HERO_CONFIG,
  SERVICES_LIST,
  INITIAL_BRANDS,
  INITIAL_TESTIMONIALS,
  INITIAL_STUDIO_PROFILE,
  INITIAL_NAVIGATION,
  INITIAL_SECTIONS,
  INITIAL_SITE_SETTINGS,
  INITIAL_CV_CONFIG
} from '../data/initialData';

import {
  CmsApiError,
  CmsPayload,
  fetchContent,
  fetchSession,
  loginSession,
  logoutSession,
  requestPasswordReset,
  updateSessionEmail,
  putRecord,
  putRecords,
  deleteRecord,
  putContent,
  submitInquiry,
  recordProjectLike,
  recordProjectView,
  uploadFile,
  optimizeAndStoreMedia,
  exportDatabaseBackup,
  importDatabaseBackup,
  MAX_UPLOAD_BYTES
} from '../db/cmsApi';
import { ThemeId, applyThemeToDocument, COLOR_THEMES } from '../utils/themes';
import { Language, TranslationKey, TranslationOverrides, getTranslation } from '../utils/translations';

declare global {
  interface Window {
    __INITIAL_CMS_DATA__?: CmsPayload;
    __INITIAL_CMS_SESSION__?: { isAdmin: boolean; email: string | null };
  }
}

export type AuthCallbackState = { type: 'invite'; token: string } | { type: 'recovery' };

const isValidLanguage = (val: unknown): val is Language => val === 'en' || val === 'km';
const isValidTheme = (val: unknown): val is ThemeId => typeof val === 'string' && val in COLOR_THEMES;

const normalizeMediaUrl = (url?: string): string => {
  if (!url) return '';
  return url.startsWith('/public/assets/') ? url.replace(/^\/public/, '') : url;
};

const byOrder = <T extends { order: number }>(items: T[]) => [...items].sort((a, b) => a.order - b.order);

const normalizePayload = (payload: CmsPayload): CmsPayload => {
  const records = payload.records ?? {};
  const content = payload.content ?? {};
  return {
    records: {
      ...records,
      projects: records.projects
        ? byOrder(
            (records.projects as Project[]).map((p) => ({
              ...p,
              image: normalizeMediaUrl(p.image),
              galleryImages: p.galleryImages?.map((img) => normalizeMediaUrl(img))
            }))
          )
        : undefined,
      categories: records.categories ? byOrder(records.categories as ProjectCategoryItem[]) : undefined,
      services: records.services
        ? byOrder(
            (records.services as ServiceItem[]).map((s) => ({
              ...s,
              image: s.image ? normalizeMediaUrl(s.image) : s.image
            }))
          )
        : undefined,
      brands: records.brands
        ? byOrder(
            (records.brands as BrandClient[]).map((b) => ({
              ...b,
              logo: normalizeMediaUrl(b.logo)
            }))
          )
        : undefined,
      testimonials: records.testimonials ? byOrder(records.testimonials as Testimonial[]) : undefined,
      media_library: records.media_library
        ? (records.media_library as MediaAsset[]).map((m) => ({
            ...m,
            dataUrl: normalizeMediaUrl(m.dataUrl)
          }))
        : undefined
    },
    content: {
      ...content,
      hero_config: content.hero_config
        ? {
            ...content.hero_config,
            images: (content.hero_config.images || []).map((img: HeroSlideImage) => ({
              ...img,
              url: normalizeMediaUrl(img.url)
            }))
          }
        : undefined,
      navigation: content.navigation ? byOrder(content.navigation as NavigationMenuItem[]) : undefined,
      sections: content.sections ? byOrder(content.sections as WebsiteSection[]) : undefined,
      site_settings: content.site_settings
        ? {
            ...content.site_settings,
            logoUrl: normalizeMediaUrl(content.site_settings.logoUrl),
            faviconUrl: normalizeMediaUrl(content.site_settings.faviconUrl)
          }
        : undefined
    }
  };
};

const getHydratedPayload = (): CmsPayload | null => {
  if (typeof window === 'undefined' || !window.__INITIAL_CMS_DATA__) return null;
  return normalizePayload(window.__INITIAL_CMS_DATA__);
};

const isSameData = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};

interface PortfolioContextType {
  // Language & Color Theme
  language: Language;
  setLanguage: (lang: Language) => void;
  activeTheme: ThemeId;
  setActiveTheme: (theme: ThemeId) => void;
  t: (key: TranslationKey) => string;
  translationOverrides: TranslationOverrides;
  updateTranslations: (changes: Partial<Record<Language, Partial<Record<TranslationKey, string>>>>) => Promise<void>;
  resetTranslation: (key: TranslationKey) => Promise<void>;

  // Inline (on-page) editing for the owner
  isInlineEditMode: boolean;
  setIsInlineEditMode: (val: boolean) => void;

  // Navigation & View Mode
  currentView: 'portfolio' | 'dashboard';
  setCurrentView: (view: 'portfolio' | 'dashboard') => void;
  activeCmsTab: string;
  setActiveCmsTab: (tab: string) => void;
  jumpToCmsSection: (tab: string) => void;

  // Save / Draft / Publish
  isPreviewMode: boolean;
  setIsPreviewMode: (val: boolean) => void;
  hasDraftChanges: boolean;
  saveDraft: (message?: string) => Promise<void>;
  publishAll: () => Promise<void>;
  discardDraft: () => Promise<void>;

  // Site Settings & Profile
  siteSettings: SiteSettings;
  updateSiteSettings: (settings: Partial<SiteSettings>) => Promise<void>;
  studioProfile: StudioProfile;
  updateStudioProfile: (profile: Partial<StudioProfile>) => Promise<void>;

  // Hero Configuration & Slideshow
  heroConfig: HeroConfig;
  updateHeroConfig: (config: Partial<HeroConfig>) => Promise<void>;
  addHeroImage: (image: Omit<HeroSlideImage, 'id' | 'order'>) => Promise<void>;
  removeHeroImage: (id: string) => Promise<void>;
  reorderHeroImages: (newImages: HeroSlideImage[]) => Promise<void>;

  // Projects & Categories
  projects: Project[];
  categories: ProjectCategoryItem[];
  selectedProject: Project | null;
  setSelectedProject: (project: Project | null) => void;
  likeProject: (id: string) => Promise<void>;
  incrementProjectViews: (id: string) => Promise<void>;
  addProject: (newProject: Omit<Project, 'id' | 'views' | 'likes'>) => Promise<void>;
  updateProject: (id: string, updated: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  reorderProjects: (orderedProjects: Project[]) => Promise<void>;
  addCategory: (name: string) => Promise<void>;
  updateCategory: (id: string, name: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;

  // Services
  services: ServiceItem[];
  addService: (newService: Omit<ServiceItem, 'id' | 'order'>) => Promise<void>;
  updateService: (id: string, updated: Partial<ServiceItem>) => Promise<void>;
  deleteService: (id: string) => Promise<void>;
  reorderServices: (ordered: ServiceItem[]) => Promise<void>;

  // Brands / Clients
  brands: BrandClient[];
  addBrand: (newBrand: Omit<BrandClient, 'id' | 'order'>) => Promise<void>;
  updateBrand: (id: string, updated: Partial<BrandClient>) => Promise<void>;
  deleteBrand: (id: string) => Promise<void>;
  reorderBrands: (ordered: BrandClient[]) => Promise<void>;

  // Testimonials
  testimonials: Testimonial[];
  addTestimonial: (newTestimonial: Omit<Testimonial, 'id' | 'order'>) => Promise<void>;
  updateTestimonial: (id: string, updated: Partial<Testimonial>) => Promise<void>;
  deleteTestimonial: (id: string) => Promise<void>;

  // Navigation Menu & Sections
  navigationMenu: NavigationMenuItem[];
  updateNavigationMenu: (items: NavigationMenuItem[]) => Promise<void>;
  websiteSections: WebsiteSection[];
  updateWebsiteSections: (sections: WebsiteSection[]) => Promise<void>;

  // Media Assets Library
  mediaLibrary: MediaAsset[];
  uploadMedia: (file: File, onProgress?: (p: number) => void) => Promise<MediaAsset>;
  deleteMedia: (id: string) => Promise<{ success: boolean; warnings?: string[] }>;
  checkMediaUsage: (mediaUrl: string, mediaName?: string) => Promise<string[]>;

  // Inquiries
  inquiries: Inquiry[];
  addInquiry: (data: Omit<Inquiry, 'id' | 'date' | 'status'>) => Promise<void>;
  updateInquiryStatus: (id: string, status: InquiryStatus) => Promise<void>;
  deleteInquiry: (id: string) => Promise<void>;
  unreadInquiriesCount: number;
  openContactWithService: (serviceName?: string) => void;
  isContactModalOpen: boolean;
  setIsContactModalOpen: (open: boolean) => void;
  selectedServiceForInquiry: string;
  openForWork: boolean;
  setOpenForWork: (open: boolean) => void;

  // Admin Auth & Security (Netlify Identity, `admin` role)
  isOwnerMode: boolean;
  adminEmail: string | null;
  isPinModalOpen: boolean;
  setIsPinModalOpen: (open: boolean) => void;
  authCallback: AuthCallbackState | null;
  loginAdmin: (email: string, password: string) => Promise<void>;
  logoutAdmin: () => Promise<void>;
  requestAdminPasswordReset: (email: string) => Promise<void>;
  changeAdminEmail: (newEmail: string) => Promise<void>;
  completeAuthCallback: (password: string) => Promise<void>;
  isContentLoading: boolean;

  // Modals for editing
  editingProject: Project | null;
  setEditingProject: (project: Project | null) => void;
  isProjectEditorOpen: boolean;
  setIsProjectEditorOpen: (open: boolean) => void;
  isStudioProfileEditorOpen: boolean;
  setIsStudioProfileEditorOpen: (open: boolean) => void;

  // Toasts
  toasts: CmsToast[];
  showToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  removeToast: (id: string) => void;

  // CV / Resume PDF
  cvConfig: CvResumeConfig;
  updateCvConfig: (config: Partial<CvResumeConfig>) => Promise<void>;
  uploadCvPdf: (file: File) => Promise<void>;
  deleteCvPdf: () => Promise<void>;
  isCvModalOpen: boolean;
  setIsCvModalOpen: (open: boolean) => void;

  // DB Backup & Stats
  exportBackup: () => Promise<string>;
  importBackup: (json: string) => Promise<void>;

  getStats: () => Promise<{
    projectsCount: number;
    categoriesCount: number;
    servicesCount: number;
    brandsCount: number;
    mediaCount: number;
    inquiriesCount: number;
    totalSizeApprox: string;
  }>;
}


const PortfolioContext = createContext<PortfolioContextType | undefined>(undefined);

export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Synchronously read server-injected CMS state & session so frame 0 matches API state cleanly
  const [initialHydration] = useState<{
    payload: CmsPayload | null;
    session: { isAdmin: boolean; email: string | null } | null;
  }>(() => {
    const payload = getHydratedPayload();
    const session = typeof window !== 'undefined' ? window.__INITIAL_CMS_SESSION__ ?? null : null;
    return { payload, session };
  });

  // Language & Color Theme
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('talmeez_language');
      return isValidLanguage(saved) ? saved : 'km';
    } catch {
      return 'km';
    }
  });

  const [activeTheme, setActiveThemeState] = useState<ThemeId>(() => {
    let initial: ThemeId = 'cyan';
    try {
      const saved = localStorage.getItem('talmeez_theme');
      if (isValidTheme(saved)) initial = saved;
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      applyThemeToDocument(initial);
    }
    return initial;
  });

  const setLanguage = useCallback((lang: Language) => {
    if (!isValidLanguage(lang)) return;
    setLanguageState(lang);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    try {
      localStorage.setItem('talmeez_language', lang);
    } catch {
      // ignore
    }
  }, []);

  const setActiveTheme = useCallback((theme: ThemeId) => {
    if (!isValidTheme(theme)) return;
    setActiveThemeState(theme);
    applyThemeToDocument(theme);
    try {
      localStorage.setItem('talmeez_theme', theme);
    } catch {
      // ignore
    }
  }, []);

  const [translationOverrides, setTranslationOverrides] = useState<TranslationOverrides>(() => ({
    en: {},
    km: {},
    ...(initialHydration.payload?.content.translation_overrides ?? {})
  }));
  const [isInlineEditMode, setIsInlineEditMode] = useState<boolean>(false);

  const t = useCallback((key: TranslationKey) => {
    return getTranslation(key, language, translationOverrides);
  }, [language, translationOverrides]);

  // Apply theme, document lang, and cross-tab storage synchronization
  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'talmeez_language' && isValidLanguage(e.newValue)) {
        setLanguageState(e.newValue);
      } else if (e.key === 'talmeez_theme' && isValidTheme(e.newValue)) {
        setActiveThemeState(e.newValue);
        applyThemeToDocument(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const [currentView, setCurrentView] = useState<'portfolio' | 'dashboard'>('portfolio');
  const [activeCmsTab, setActiveCmsTab] = useState<string>('overview');
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);
  const [hasDraftChanges, setHasDraftChanges] = useState<boolean>(() => {
    try {
      return localStorage.getItem('talmeez_has_draft') === 'true';
    } catch {
      return false;
    }
  });

  // Data state hydrated synchronously from server payload when available
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(
    () => initialHydration.payload?.content.site_settings ?? INITIAL_SITE_SETTINGS
  );
  const [studioProfile, setStudioProfile] = useState<StudioProfile>(
    () => initialHydration.payload?.content.studio_profile ?? INITIAL_STUDIO_PROFILE
  );
  const [heroConfig, setHeroConfig] = useState<HeroConfig>(
    () => initialHydration.payload?.content.hero_config ?? INITIAL_HERO_CONFIG
  );
  const [projects, setProjects] = useState<Project[]>(
    () => (initialHydration.payload?.records.projects as Project[] | undefined) ?? INITIAL_PROJECTS
  );
  const [categories, setCategories] = useState<ProjectCategoryItem[]>(
    () => (initialHydration.payload?.records.categories as ProjectCategoryItem[] | undefined) ?? INITIAL_CATEGORIES
  );
  const [services, setServices] = useState<ServiceItem[]>(
    () => (initialHydration.payload?.records.services as ServiceItem[] | undefined) ?? SERVICES_LIST
  );
  const [brands, setBrands] = useState<BrandClient[]>(
    () => (initialHydration.payload?.records.brands as BrandClient[] | undefined) ?? INITIAL_BRANDS
  );
  const [testimonials, setTestimonials] = useState<Testimonial[]>(
    () => (initialHydration.payload?.records.testimonials as Testimonial[] | undefined) ?? INITIAL_TESTIMONIALS
  );
  const [navigationMenu, setNavigationMenu] = useState<NavigationMenuItem[]>(
    () => (initialHydration.payload?.content.navigation as NavigationMenuItem[] | undefined) ?? INITIAL_NAVIGATION
  );
  const [websiteSections, setWebsiteSections] = useState<WebsiteSection[]>(
    () => (initialHydration.payload?.content.sections as WebsiteSection[] | undefined) ?? INITIAL_SECTIONS
  );
  const [mediaLibrary, setMediaLibrary] = useState<MediaAsset[]>(
    () => (initialHydration.payload?.records.media_library as MediaAsset[] | undefined) ?? []
  );
  const [inquiries, setInquiries] = useState<Inquiry[]>(
    () => (initialHydration.payload?.records.inquiries as Inquiry[] | undefined) ?? []
  );
  const [cvConfig, setCvConfig] = useState<CvResumeConfig>(
    () => initialHydration.payload?.content.cv_resume_config ?? INITIAL_CV_CONFIG
  );
  const [isCvModalOpen, setIsCvModalOpen] = useState<boolean>(false);
  const [isContentLoading, setIsContentLoading] = useState<boolean>(() => !initialHydration.payload);

  // Modals & UI

  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [isProjectEditorOpen, setIsProjectEditorOpen] = useState(false);
  const [isStudioProfileEditorOpen, setIsStudioProfileEditorOpen] = useState(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [selectedServiceForInquiry, setSelectedServiceForInquiry] = useState('Brand Identity');
  const [openForWork, setOpenForWork] = useState(true);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);

  // Admin auth: the server decides based on the server session cookie.
  const [isOwnerMode, setIsOwnerMode] = useState<boolean>(() => Boolean(initialHydration.session?.isAdmin));
  const [adminEmail, setAdminEmail] = useState<string | null>(() => initialHydration.session?.email ?? null);
  const [authCallback, setAuthCallback] = useState<AuthCallbackState | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<CmsToast[]>([]);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'warning' | 'error' = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Jump from front-end "Edit" button straight to dashboard tab
  const jumpToCmsSection = useCallback((tab: string) => {
    if (!isOwnerMode) {
      setIsPinModalOpen(true);
      return;
    }
    setActiveCmsTab(tab);
    setCurrentView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [isOwnerMode]);

  const applyPayload = useCallback((rawPayload: CmsPayload) => {
    const { records, content } = normalizePayload(rawPayload);
    if (records.projects) {
      const next = records.projects as Project[];
      setProjects((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (records.categories) {
      const next = records.categories as ProjectCategoryItem[];
      setCategories((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (records.services) {
      const next = records.services as ServiceItem[];
      setServices((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (records.brands) {
      const next = records.brands as BrandClient[];
      setBrands((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (records.testimonials) {
      const next = records.testimonials as Testimonial[];
      setTestimonials((prev) => (isSameData(prev, next) ? prev : next));
    }
    const nextInquiries = (records.inquiries as Inquiry[]) ?? [];
    setInquiries((prev) => (isSameData(prev, nextInquiries) ? prev : nextInquiries));
    const nextMedia = (records.media_library as MediaAsset[]) ?? [];
    setMediaLibrary((prev) => (isSameData(prev, nextMedia) ? prev : nextMedia));

    if (content.hero_config) {
      const next = content.hero_config;
      setHeroConfig((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (content.studio_profile) {
      const next = content.studio_profile;
      setStudioProfile((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (content.navigation) {
      const next = content.navigation as NavigationMenuItem[];
      setNavigationMenu((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (content.sections) {
      const next = content.sections as WebsiteSection[];
      setWebsiteSections((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (content.site_settings) {
      const next = content.site_settings;
      setSiteSettings((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (content.cv_resume_config) {
      const next = content.cv_resume_config;
      setCvConfig((prev) => (isSameData(prev, next) ? prev : next));
    }
    if (content.translation_overrides) {
      const next: TranslationOverrides = { en: {}, km: {}, ...content.translation_overrides };
      setTranslationOverrides((prev) => (isSameData(prev, next) ? prev : next));
    }
  }, []);

  // Reload everything from the shared database (also used to roll back after a failed save)
  const refreshContent = useCallback(async () => {
    try {
      applyPayload(await fetchContent());
    } catch (err) {
      console.error('Failed to load Studio CMS content:', err);
    } finally {
      setIsContentLoading(false);
    }
  }, [applyPayload]);

  const refreshSession = useCallback(async () => {
    try {
      const session = await fetchSession();
      setIsOwnerMode((prev) => (prev === session.isAdmin ? prev : session.isAdmin));
      setAdminEmail((prev) => (prev === session.email ? prev : session.email));
      return session.isAdmin;
    } catch {
      setIsOwnerMode(false);
      setAdminEmail(null);
      return false;
    }
  }, []);

  // Verify session and latest CMS data in parallel without clobbering hydrated initial paint
  useEffect(() => {
    let isMounted = true;
    async function boot() {
      const [sessionRes, contentRes] = await Promise.allSettled([fetchSession(), fetchContent()]);
      if (!isMounted) return;
      if (sessionRes.status === 'fulfilled') {
        setIsOwnerMode((prev) => (prev === sessionRes.value.isAdmin ? prev : sessionRes.value.isAdmin));
        setAdminEmail((prev) => (prev === sessionRes.value.email ? prev : sessionRes.value.email));
      }
      if (contentRes.status === 'fulfilled') {
        applyPayload(contentRes.value);
      }
      setIsContentLoading(false);
    }
    void boot();
    return () => {
      isMounted = false;
    };
  }, [applyPayload]);

  // Sync title and meta description when siteSettings change
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (siteSettings.siteName && document.title !== siteSettings.siteName) {
      document.title = siteSettings.siteName;
    }
    if (siteSettings.siteDescription) {
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc && metaDesc.getAttribute('content') !== siteSettings.siteDescription) {
        metaDesc.setAttribute('content', siteSettings.siteDescription);
      }
    }
  }, [siteSettings.siteName, siteSettings.siteDescription]);

  // Mark draft changes
  const markDraft = useCallback(() => {
    setHasDraftChanges(true);
    try {
      localStorage.setItem('talmeez_has_draft', 'true');
    } catch {}
  }, []);

  // Runs an owner save against the API. On failure, shows the error and reloads server state
  // so the screen never shows changes that weren't actually saved.
  const persist = async (op: () => Promise<unknown>, successMessage?: string, draft = true): Promise<boolean> => {
    try {
      await op();
      if (draft) markDraft();
      if (successMessage) showToast(successMessage);
      return true;
    } catch (err) {
      console.error('Save failed:', err);
      if (err instanceof CmsApiError && (err.status === 401 || err.status === 403)) {
        setIsOwnerMode(false);
        setIsPinModalOpen(true);
      }
      showToast(err instanceof Error ? err.message : 'Could not save changes', 'error');
      void refreshContent();
      return false;
    }
  };

  // Save draft
  const saveDraft = async (msg = 'Changes saved to draft') => {
    markDraft();
    showToast(msg, 'info');
  };

  // Publish all live
  const publishAll = async () => {
    try {
      setHasDraftChanges(false);
      setIsPreviewMode(false);
      localStorage.removeItem('talmeez_has_draft');
      showToast('All website changes published live successfully!', 'success');
    } catch (err) {
      showToast('Error publishing changes', 'error');
    }
  };

  // Discard draft
  const discardDraft = async () => {
    try {
      await refreshContent();
      setHasDraftChanges(false);
      setIsPreviewMode(false);
      localStorage.removeItem('talmeez_has_draft');
      showToast('Draft changes discarded. Reverted to live content.', 'info');
    } catch {
      showToast('Error discarding draft', 'error');
    }
  };

  // Site Settings
  const updateSiteSettings = async (settings: Partial<SiteSettings>) => {
    const updated = { ...siteSettings, ...settings };
    setSiteSettings(updated);
    await persist(() => putContent('site_settings', updated), 'Website settings updated successfully');
  };

  // Studio Profile
  const updateStudioProfile = async (profile: Partial<StudioProfile>) => {
    const updated = { ...studioProfile, ...profile };
    setStudioProfile(updated);
    await persist(() => putContent('studio_profile', updated), 'Studio profile copy updated successfully');
  };

  // Bilingual UI text (English / Khmer overrides of the built-in copy)
  const updateTranslations = async (changes: Partial<Record<Language, Partial<Record<TranslationKey, string>>>>) => {
    const updated: TranslationOverrides = {
      en: { ...translationOverrides.en, ...changes.en },
      km: { ...translationOverrides.km, ...changes.km }
    };
    setTranslationOverrides(updated);
    await persist(() => putContent('translation_overrides', updated), 'Website text updated in English & Khmer');
  };

  const resetTranslation = async (key: TranslationKey) => {
    const en = { ...translationOverrides.en };
    const km = { ...translationOverrides.km };
    delete en[key];
    delete km[key];
    const updated: TranslationOverrides = { en, km };
    setTranslationOverrides(updated);
    await persist(() => putContent('translation_overrides', updated), 'Text restored to the default wording');
  };

  // CV / Resume PDF Management
  const updateCvConfig = async (config: Partial<CvResumeConfig>) => {
    const updated: CvResumeConfig = {
      ...cvConfig,
      ...config,
      lastUpdated: new Date().toISOString().split('T')[0]
    };
    setCvConfig(updated);
    await persist(() => putContent('cv_resume_config', updated), 'CV / Resume settings updated successfully');
  };

  const uploadCvPdf = async (file: File): Promise<void> => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Only valid PDF files (.pdf) can be uploaded', 'error');
      throw new Error('Invalid file type');
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      showToast('PDF file size exceeds the 5.5 MB upload limit', 'error');
      throw new Error('File too large');
    }

    const pdf = file.type === 'application/pdf' ? file : new Blob([file], { type: 'application/pdf' });
    let uploadedUrl = '';
    const ok = await persist(async () => {
      const asset = await uploadFile(pdf, file.name, { library: false });
      uploadedUrl = asset.dataUrl;
      const today = new Date().toISOString().split('T')[0];
      const updated: CvResumeConfig = {
        ...cvConfig,
        pdfUrl: uploadedUrl,
        fileName: file.name,
        fileSize: file.size,
        uploadDate: today,
        lastUpdated: today
      };
      await putContent('cv_resume_config', updated);
      setCvConfig(updated);
    }, `CV PDF "${file.name}" uploaded successfully!`);
    if (!ok) throw new Error('Failed to save CV PDF');
  };

  const deleteCvPdf = async (): Promise<void> => {
    const updated: CvResumeConfig = {
      ...cvConfig,
      pdfUrl: '',
      fileName: INITIAL_CV_CONFIG.fileName,
      fileSize: INITIAL_CV_CONFIG.fileSize,
      uploadDate: new Date().toISOString().split('T')[0],
      lastUpdated: new Date().toISOString().split('T')[0]
    };
    setCvConfig(updated);
    if (await persist(() => putContent('cv_resume_config', updated))) {
      showToast('Custom CV PDF removed. Default CV restored.', 'info');
    }
  };


  // Hero Configuration
  const updateHeroConfig = async (config: Partial<HeroConfig>) => {
    const updated = { ...heroConfig, ...config };
    setHeroConfig(updated);
    await persist(() => putContent('hero_config', updated), 'Hero slideshow configuration updated successfully');
  };

  const addHeroImage = async (img: Omit<HeroSlideImage, 'id' | 'order'>) => {
    const newImage: HeroSlideImage = {
      ...img,
      id: `slide-${Date.now()}`,
      order: heroConfig.images.length + 1
    };
    const updatedImages = [...heroConfig.images, newImage];
    await updateHeroConfig({ images: updatedImages });
  };

  const removeHeroImage = async (id: string) => {
    const updatedImages = heroConfig.images
      .filter((i) => i.id !== id)
      .map((item, idx) => ({ ...item, order: idx + 1 }));
    await updateHeroConfig({ images: updatedImages });
  };

  const reorderHeroImages = async (newImages: HeroSlideImage[]) => {
    const normalized = newImages.map((img, idx) => ({ ...img, order: idx + 1 }));
    await updateHeroConfig({ images: normalized });
  };

  // Projects CRUD
  const addProject = async (newProj: Omit<Project, 'id' | 'views' | 'likes'>) => {
    const p: Project = {
      ...newProj,
      id: `proj-${Date.now()}`,
      views: 0,
      likes: 0,
      visible: newProj.visible !== undefined ? newProj.visible : true,
      order: projects.length + 1
    };
    if (await persist(() => putRecord('projects', p), `Project "${p.title}" created successfully`)) {
      setProjects((prev) => [...prev, p]);
    }
  };

  const updateProject = async (id: string, updated: Partial<Project>) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    const merged = { ...target, ...updated };
    setProjects((prev) => prev.map((p) => (p.id === id ? merged : p)));
    await persist(() => putRecord('projects', merged), `Project "${merged.title}" updated successfully`);
  };

  const deleteProject = async (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (await persist(() => deleteRecord('projects', id), `Project "${target?.title || 'Selected'}" deleted`)) {
      setProjects((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const reorderProjects = async (ordered: Project[]) => {
    const indexed = ordered.map((p, idx) => ({ ...p, order: idx + 1 }));
    setProjects(indexed);
    await persist(() => putRecords('projects', indexed), 'Projects order saved successfully');
  };

  // Public counters: anyone can like or view a project.
  const likeProject = async (id: string) => {
    setProjects((prev) => prev.map((x) => (x.id === id ? { ...x, likes: x.likes + 1 } : x)));
    try {
      const { likes } = await recordProjectLike(id);
      setProjects((prev) => prev.map((x) => (x.id === id ? { ...x, likes } : x)));
    } catch (err) {
      console.warn('Could not record like:', err);
    }
  };

  const incrementProjectViews = async (id: string) => {
    setProjects((prev) => prev.map((x) => (x.id === id ? { ...x, views: x.views + 1 } : x)));
    try {
      const { views } = await recordProjectView(id);
      setProjects((prev) => prev.map((x) => (x.id === id ? { ...x, views } : x)));
    } catch (err) {
      console.warn('Could not record view:', err);
    }
  };

  // Categories CRUD
  const addCategory = async (name: string) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const newCat: ProjectCategoryItem = {
      id: `cat-${Date.now()}`,
      name,
      slug,
      order: categories.length + 1
    };
    if (await persist(() => putRecord('categories', newCat), `Category "${name}" added successfully`)) {
      setCategories((prev) => [...prev, newCat]);
    }
  };

  const updateCategory = async (id: string, name: string) => {
    const target = categories.find((c) => c.id === id);
    if (!target) return;
    const oldName = target.name;
    const updated: ProjectCategoryItem = { ...target, name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-') };
    setCategories((prev) => prev.map((c) => (c.id === id ? updated : c)));

    // Re-assign projects under old name to new name
    const movedProjects = projects.filter((p) => p.category === oldName).map((p) => ({ ...p, category: name }));
    setProjects((prev) => prev.map((p) => (p.category === oldName ? { ...p, category: name } : p)));

    await persist(async () => {
      await putRecord('categories', updated);
      if (movedProjects.length > 0) await putRecords('projects', movedProjects);
    }, `Category renamed to "${name}"`);
  };

  const deleteCategory = async (id: string) => {
    const target = categories.find((c) => c.id === id);
    if (!target) return;
    if (await persist(() => deleteRecord('categories', id), `Category "${target.name}" removed`)) {
      setCategories((prev) => prev.filter((c) => c.id !== id));
    }
  };

  // Services CRUD
  const addService = async (newService: Omit<ServiceItem, 'id' | 'order'>) => {
    const s: ServiceItem = {
      ...newService,
      id: `srv-${Date.now()}`,
      order: services.length + 1
    };
    if (await persist(() => putRecord('services', s), `Service "${s.title}" added successfully`)) {
      setServices((prev) => [...prev, s]);
    }
  };

  const updateService = async (id: string, updated: Partial<ServiceItem>) => {
    const target = services.find((s) => s.id === id);
    if (!target) return;
    const merged = { ...target, ...updated };
    setServices((prev) => prev.map((s) => (s.id === id ? merged : s)));
    await persist(() => putRecord('services', merged), `Service "${merged.title}" updated`);
  };

  const deleteService = async (id: string) => {
    const target = services.find((s) => s.id === id);
    if (await persist(() => deleteRecord('services', id), `Service "${target?.title || 'Selected'}" deleted`)) {
      setServices((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const reorderServices = async (ordered: ServiceItem[]) => {
    const indexed = ordered.map((s, idx) => ({ ...s, order: idx + 1 }));
    setServices(indexed);
    await persist(() => putRecords('services', indexed));
  };

  // Brands / Clients CRUD
  const addBrand = async (newBrand: Omit<BrandClient, 'id' | 'order'>) => {
    const b: BrandClient = {
      ...newBrand,
      id: `brand-${Date.now()}`,
      order: brands.length + 1
    };
    if (await persist(() => putRecord('brands', b), `Client "${b.name}" added successfully`)) {
      setBrands((prev) => [...prev, b]);
    }
  };

  const updateBrand = async (id: string, updated: Partial<BrandClient>) => {
    const target = brands.find((b) => b.id === id);
    if (!target) return;
    const merged = { ...target, ...updated };
    setBrands((prev) => prev.map((b) => (b.id === id ? merged : b)));
    await persist(() => putRecord('brands', merged), `Client "${merged.name}" updated`);
  };

  const deleteBrand = async (id: string) => {
    const target = brands.find((b) => b.id === id);
    if (await persist(() => deleteRecord('brands', id), `Client "${target?.name || 'Selected'}" deleted`)) {
      setBrands((prev) => prev.filter((b) => b.id !== id));
    }
  };

  const reorderBrands = async (ordered: BrandClient[]) => {
    const indexed = ordered.map((b, idx) => ({ ...b, order: idx + 1 }));
    setBrands(indexed);
    await persist(() => putRecords('brands', indexed));
  };

  // Testimonials CRUD
  const addTestimonial = async (newTestimonial: Omit<Testimonial, 'id' | 'order'>) => {
    const t: Testimonial = {
      ...newTestimonial,
      id: `test-${Date.now()}`,
      order: testimonials.length + 1
    };
    if (await persist(() => putRecord('testimonials', t), 'Testimonial added successfully')) {
      setTestimonials((prev) => [...prev, t]);
    }
  };

  const updateTestimonial = async (id: string, updated: Partial<Testimonial>) => {
    const target = testimonials.find((t) => t.id === id);
    if (!target) return;
    const merged = { ...target, ...updated };
    setTestimonials((prev) => prev.map((t) => (t.id === id ? merged : t)));
    await persist(() => putRecord('testimonials', merged), 'Testimonial updated');
  };

  const deleteTestimonial = async (id: string) => {
    if (await persist(() => deleteRecord('testimonials', id), 'Testimonial deleted')) {
      setTestimonials((prev) => prev.filter((t) => t.id !== id));
    }
  };

  // Navigation Menu & Sections
  const updateNavigationMenu = async (items: NavigationMenuItem[]) => {
    const indexed = items.map((it, idx) => ({ ...it, order: idx + 1 }));
    setNavigationMenu(indexed);
    await persist(() => putContent('navigation', indexed), 'Navigation menu updated successfully');
  };

  const updateWebsiteSections = async (sections: WebsiteSection[]) => {
    const indexed = sections.map((sec, idx) => ({ ...sec, order: idx + 1 }));
    setWebsiteSections(indexed);
    await persist(() => putContent('sections', indexed), 'Section order & visibility updated successfully');
  };

  // Media Library (files live in Netlify Blobs, served from /api/media/:id)
  const uploadMedia = async (file: File, onProgress?: (p: number) => void): Promise<MediaAsset> => {
    try {
      const asset = await optimizeAndStoreMedia(file, onProgress);
      setMediaLibrary((prev) => [asset, ...prev]);
      showToast(`"${file.name}" uploaded & optimized`, 'success');
      return asset;
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Could not upload "${file.name}"`, 'error');
      throw err;
    }
  };

  const checkMediaUsage = async (mediaUrl: string, mediaName?: string): Promise<string[]> => {
    const matches = (url?: string) => !!url && (url === mediaUrl || (!!mediaName && url.includes(mediaName)));
    const usages: string[] = [];

    heroConfig.images.forEach((slide, idx) => {
      if (matches(slide.url)) usages.push(`Hero Banner (Slide #${idx + 1}: ${slide.title || 'Untitled'})`);
    });
    projects.forEach((p) => {
      if (matches(p.image)) usages.push(`Project Main Image: "${p.title}"`);
      p.galleryImages?.forEach((galUrl, gIdx) => {
        if (matches(galUrl)) usages.push(`Project Gallery #${gIdx + 1}: "${p.title}"`);
      });
    });
    services.forEach((s) => {
      if (s.image === mediaUrl) usages.push(`Service Graphic: "${s.title}"`);
    });
    brands.forEach((b) => {
      if (matches(b.logo)) usages.push(`Client Logo: "${b.name}"`);
    });
    if (siteSettings.logoUrl === mediaUrl) usages.push('Website Navbar Logo');
    if (siteSettings.faviconUrl === mediaUrl) usages.push('Website Favicon');

    return usages;
  };

  const deleteMedia = async (id: string): Promise<{ success: boolean; warnings?: string[] }> => {
    const target = mediaLibrary.find((m) => m.id === id);
    if (!target) return { success: false };

    // Check usage
    const usages = await checkMediaUsage(target.dataUrl, target.name);
    if (usages.length > 0) {
      return { success: false, warnings: usages };
    }

    const ok = await persist(() => deleteRecord('media_library', id), `Media "${target.name}" deleted from library`, false);
    if (ok) setMediaLibrary((prev) => prev.filter((m) => m.id !== id));
    return { success: ok };
  };

  // Inquiries: visitors submit through the public endpoint; only the owner can read them.
  const addInquiry = async (data: Omit<Inquiry, 'id' | 'date' | 'status'>) => {
    await submitInquiry(data);
    if (isOwnerMode) void refreshContent();
  };

  const updateInquiryStatus = async (id: string, status: InquiryStatus) => {
    const target = inquiries.find((i) => i.id === id);
    if (!target) return;
    const merged = { ...target, status };
    setInquiries((prev) => prev.map((i) => (i.id === id ? merged : i)));
    await persist(() => putRecord('inquiries', merged), `Inquiry status set to "${status}"`, false);
  };

  const deleteInquiry = async (id: string) => {
    if (await persist(() => deleteRecord('inquiries', id), 'Inquiry removed', false)) {
      setInquiries((prev) => prev.filter((i) => i.id !== id));
    }
  };

  const openContactWithService = (serviceName?: string) => {
    if (serviceName) setSelectedServiceForInquiry(serviceName);
    setIsContactModalOpen(true);
  };

  const unreadInquiriesCount = inquiries.filter((i) => i.status === 'New').length;

  // Admin Auth (Server session cookie)
  const finishSignIn = async () => {
    const isAdmin = await refreshSession();
    if (!isAdmin) {
      throw new Error('Could not verify admin session.');
    }
    await refreshContent();
    showToast('Admin Mode verified and unlocked', 'success');
  };

  const describeAuthError = (err: unknown) => {
    if (err instanceof CmsApiError) return err.message;
    return err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
  };

  const loginAdmin = async (email: string, password: string): Promise<void> => {
    try {
      await loginSession(email.trim(), password);
    } catch (err) {
      throw new Error(describeAuthError(err));
    }
    await finishSignIn();
  };

  const completeAuthCallback = async (_password: string): Promise<void> => {
    if (!authCallback) return;
    setAuthCallback(null);
    await finishSignIn();
  };

  const requestAdminPasswordReset = async (email: string): Promise<void> => {
    try {
      await requestPasswordReset(email.trim());
    } catch (err) {
      throw new Error(describeAuthError(err));
    }
  };

  const changeAdminEmail = async (newEmail: string): Promise<void> => {
    try {
      const res = await updateSessionEmail(newEmail.trim());
      setAdminEmail(res.email);
    } catch (err) {
      throw new Error(describeAuthError(err));
    }
  };

  const logoutAdmin = async () => {
    try {
      await logoutSession();
    } catch (err) {
      console.warn('Logout failed:', err);
    }
    setIsOwnerMode(false);
    setAdminEmail(null);
    setCurrentView('portfolio');
    await refreshContent();
    showToast('Logged out of Admin Mode', 'info');
  };

  // DB Backup & Stats
  const exportBackup = async () => {
    return exportDatabaseBackup();
  };

  const importBackup = async (json: string) => {
    await importDatabaseBackup(json);
    await refreshContent();
  };

  const getStats = async () => {
    const totalBytes = mediaLibrary.reduce((acc, m) => acc + (m.size || 0), 0);
    return {
      projectsCount: projects.length,
      categoriesCount: categories.length,
      servicesCount: services.length,
      brandsCount: brands.length,
      mediaCount: mediaLibrary.length,
      inquiriesCount: inquiries.length,
      totalSizeApprox: `${(totalBytes / (1024 * 1024)).toFixed(2)} MB`
    };
  };

  return (
    <PortfolioContext.Provider
      value={{
        language,
        setLanguage,
        activeTheme,
        setActiveTheme,
        t,
        translationOverrides,
        updateTranslations,
        resetTranslation,
        isInlineEditMode,
        setIsInlineEditMode,
        currentView,
        setCurrentView,
        activeCmsTab,
        setActiveCmsTab,
        jumpToCmsSection,
        isPreviewMode,
        setIsPreviewMode,
        hasDraftChanges,
        saveDraft,
        publishAll,
        discardDraft,
        siteSettings,
        updateSiteSettings,
        studioProfile,
        updateStudioProfile,
        heroConfig,
        updateHeroConfig,
        addHeroImage,
        removeHeroImage,
        reorderHeroImages,
        projects,
        categories,
        selectedProject,
        setSelectedProject,
        likeProject,
        incrementProjectViews,
        addProject,
        updateProject,
        deleteProject,
        reorderProjects,
        addCategory,
        updateCategory,
        deleteCategory,
        services,
        addService,
        updateService,
        deleteService,
        reorderServices,
        brands,
        addBrand,
        updateBrand,
        deleteBrand,
        reorderBrands,
        testimonials,
        addTestimonial,
        updateTestimonial,
        deleteTestimonial,
        navigationMenu,
        updateNavigationMenu,
        websiteSections,
        updateWebsiteSections,
        mediaLibrary,
        uploadMedia,
        deleteMedia,
        checkMediaUsage,
        inquiries,
        addInquiry,
        updateInquiryStatus,
        deleteInquiry,
        unreadInquiriesCount,
        openContactWithService,
        isContactModalOpen,
        setIsContactModalOpen,
        selectedServiceForInquiry,
        openForWork,
        setOpenForWork,
        isOwnerMode,
        adminEmail,
        isPinModalOpen,
        setIsPinModalOpen,
        authCallback,
        loginAdmin,
        logoutAdmin,
        requestAdminPasswordReset,
        changeAdminEmail,
        completeAuthCallback,
        isContentLoading,
        editingProject,
        setEditingProject,
        isProjectEditorOpen,
        setIsProjectEditorOpen,
        isStudioProfileEditorOpen,
        setIsStudioProfileEditorOpen,
        toasts,
        showToast,
        removeToast,
        cvConfig,
        updateCvConfig,
        uploadCvPdf,
        deleteCvPdf,
        isCvModalOpen,
        setIsCvModalOpen,
        exportBackup,
        importBackup,
        getStats
      }}

    >
      {children}
    </PortfolioContext.Provider>
  );
};

export const usePortfolio = (): PortfolioContextType => {
  const context = useContext(PortfolioContext);
  if (!context) {
    throw new Error('usePortfolio must be used within a PortfolioProvider');
  }
  return context;
};
