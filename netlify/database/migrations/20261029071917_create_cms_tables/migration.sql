CREATE TABLE "cms_content" (
	"key" text PRIMARY KEY,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cms_records" (
	"collection" text,
	"id" text,
	"data" jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_records_pkey" PRIMARY KEY("collection","id")
);
--> statement-breakpoint
CREATE INDEX "cms_records_collection_order_idx" ON "cms_records" ("collection","sort_order");