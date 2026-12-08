CREATE TABLE "team_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position" integer NOT NULL,
	"draft" jsonb NOT NULL,
	"published" jsonb,
	"published_at" timestamp with time zone,
	"import_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "images" ADD COLUMN "import_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_import_key_unique" ON "team_members" USING btree ("import_key");--> statement-breakpoint
CREATE INDEX "team_members_position_index" ON "team_members" USING btree ("position");--> statement-breakpoint
CREATE UNIQUE INDEX "images_import_key_unique" ON "images" USING btree ("import_key");