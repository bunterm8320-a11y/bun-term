// Plain config object (no `drizzle-kit` import) so it loads with whichever drizzle-kit binary runs it.
export default {
  dialect: 'postgresql',
  schema: './db/schema.ts',
  out: 'netlify/database/migrations'
};
