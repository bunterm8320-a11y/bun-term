-- Point the public contact email (site settings + studio profile) at the owner's address.
UPDATE "cms_content" SET "data" = jsonb_set("data", '{contactEmail}', '"limbunterm213@gmail.com"'), "updated_at" = now() WHERE "key" = 'site_settings';
--> statement-breakpoint
UPDATE "cms_content" SET "data" = jsonb_set("data", '{email}', '"limbunterm213@gmail.com"'), "updated_at" = now() WHERE "key" = 'studio_profile';
