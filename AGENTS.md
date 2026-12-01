# AGENTS.md

## What this is
Single-page React (Vite) portfolio + owner CMS for a graphic designer, deployed on Netlify. No router: `App.tsx`
switches between the public portfolio and `DashboardView` via `currentView` in `PortfolioContext`.

## Key directories
- `src/context/PortfolioContext.tsx` — all app state and every content mutation. Components only call context methods.
- `src/db/cmsApi.ts` — browser client for the API (fetch + XHR uploads with progress, client-side image compression).
- `src/data/initialData.ts` — starter content. Used as first-paint defaults and as the server's seed data.
- `src/components/cms/*` — dashboard managers (one per content area).
- `netlify/functions/cms.mts` — `/api/cms/*`: seeding, public reads, inquiries, like/view counters, owner-only writes,
  uploads, backup export/import.
- `netlify/functions/media.mts` — `/api/media/:id`: streams files from the `media` Blobs store.
- `db/schema.ts` — Drizzle schema; migrations in `netlify/database/migrations/` (generated, never hand-edited).
- `public/assets/images/` — bundled starter images (referenced as `/assets/images/...`).

## Data model
Two tables storing items as JSONB so `src/types.ts` stays the source of truth:
- `cms_records (collection, id, data, sort_order)` — collections: projects, categories, services, brands,
  testimonials, inquiries, media_library.
- `cms_content (key, data)` — single blocks: hero_config, studio_profile, navigation, sections, site_settings,
  cv_resume_config, translation_overrides, plus the internal `is_db_seeded` flag.
New content keys or collections must be added to the allowlists in `cms.mts` and the types in `cmsApi.ts`.

## Auth rules
- Owner = Netlify Identity user whose `app_metadata.roles` includes `admin`. The server checks this with
  `getUser()` from `@netlify/identity` (reads the `nf_jwt` cookie). The client never decides on its own;
  `isOwnerMode` comes from `GET /api/cms/session`.
- Public: `GET content` (hidden items filtered out, no inquiries/media list), `POST inquiries`,
  `POST projects/:id/like|view`.
- Everything else requires the admin role; non-GET admin requests must be same-origin.
- Invite and password-recovery links are handled on page load in the provider and finished in `OwnerAuthModal`.

## Conventions / non-obvious decisions
- Saves go through `persist()` in the context: on failure it toasts and reloads server state (no silent drift).
- Uploads are capped at 5.5 MB (function request limit). Images are resized/re-encoded to WebP in the browser first.
- Uploaded file URLs are stored as `/api/media/<id>` in the existing `MediaAsset.dataUrl` field.
- The CV PDF is stored in Blobs but not listed in the media library (`?library=0`).
- "Draft / Publish" in the UI is cosmetic: every save is live immediately (matches original behavior).
- Demo inquiries in `initialData.ts` are intentionally not seeded; the inbox starts empty.

## Editing features
- **Bilingual UI text**: built-in English/Khmer copy lives in `src/utils/translations.ts`. Owner edits are stored as
  `translation_overrides` (`{ en: {key: text}, km: {key: text} }`) and layered on top by `getTranslation()`; an empty
  override falls back to the default. Edited in the "Website Text (EN / ខ្មែរ)" dashboard tab (`TranslationsManager`).
  New translation keys automatically appear there; add a prefix to `TRANSLATION_GROUPS` to give them a group label.
- **Direct (on-page) editing**: `src/components/cms/InlineEditLayer.tsx`. When the owner turns on "Edit Directly",
  clicks are captured and matched against the *rendered text* of the clicked element (and up to 3 ancestors) to find
  its source: project/service/brand/testimonial fields, studio profile, site settings, then translation keys.
  Components need no extra markup, but text must be rendered as-is (wrapping punctuation like a trailing "." or
  quotes is ignored by `normalize()`).
- **CV document viewer** (`CvModal.tsx`): owners get a toolbar to upload/replace (button or drag-and-drop) and remove
  the PDF, and to edit the built-in resume in place (`CvDocumentEditor.tsx`). Any non-empty `pdfUrl` counts as an
  uploaded PDF (uploads are `/api/media/<id>` URLs).
- **Contact dock** (`FloatingContactDock.tsx`): fixed bottom-left, vertical, items stacked bottom→top via
  `flex-col-reverse` (Let's Talk at the bottom, availability dot on top). Toasts sit at `bottom-20 right-6` to clear
  the owner's "Edit Directly" button at bottom-right.
