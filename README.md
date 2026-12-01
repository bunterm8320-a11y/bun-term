# LIM Bunterm — Graphic Design Portfolio

An animated, bilingual (Khmer / English) portfolio site for a graphic and brand-identity designer, with a built-in
studio CMS. Visitors browse projects, services, clients and testimonials, like projects, download the CV and send
project inquiries. The owner signs in to a dashboard to edit every section, manage media, and read inquiries.

## Owner editing tools

- **Website Text (EN / ខ្មែរ)** tab in the Studio CMS — edit every heading, label and button side by side in English
  and Khmer, with search, section filters and one-click restore to the default wording.
- **Edit Directly** — a button on the live site (owner only). Hover to see outlined, editable text; click to edit it
  in place. Works for UI copy (both languages), profile and contact details, projects, services, clients and
  testimonials.
- **CV viewer** — upload, replace (drag-and-drop supported) or remove the CV PDF, and edit the built-in resume text,
  right inside the document viewer.

## Tech stack

- **React 19 + Vite 8 + Tailwind CSS 4**, animations with `motion`
- **Netlify Database** (managed Postgres) via Drizzle ORM — all site content and inquiries
- **Netlify Blobs** — uploaded images, videos and the CV PDF
- **Netlify Identity** — owner sign-in; only users with the `admin` role can edit
- **Netlify Functions** — `/api/cms/*` (content API) and `/api/media/:id` (file delivery)

## Run locally

```bash
npm install
netlify dev            # serves the site plus functions, database, blobs and Identity
```

`npm run dev` starts Vite only; the API routes need `netlify dev`.

## Owner access

1. In the Netlify dashboard, open **Identity** and invite the owner by email
   (setting registration to **Invite only** is recommended).
2. The invite link opens the site, where the owner chooses a password.
3. In the Identity user list, open the owner and add the `admin` role.

The owner then signs in from the lock icon in the header.

## Database changes

Edit `db/schema.ts`, then generate a migration:

```bash
npx drizzle-kit generate --name <describe_change>
```

Migrations in `netlify/database/migrations/` are applied automatically on deploy.
