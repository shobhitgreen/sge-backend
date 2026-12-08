CREATE TABLE "faqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position" integer NOT NULL,
	"draft" jsonb NOT NULL,
	"published" jsonb,
	"published_at" timestamp with time zone,
	"import_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"place" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "faqs_import_key_unique" ON "faqs" USING btree ("import_key");--> statement-breakpoint
CREATE INDEX "faqs_place_position_index" ON "faqs" USING btree ("place","position");