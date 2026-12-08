CREATE TABLE "imported_content" (
	"key" text PRIMARY KEY NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "imported_content" ("key")
	SELECT "import_key" FROM "team_members" WHERE "import_key" IS NOT NULL
	UNION SELECT "import_key" FROM "faqs" WHERE "import_key" IS NOT NULL;
