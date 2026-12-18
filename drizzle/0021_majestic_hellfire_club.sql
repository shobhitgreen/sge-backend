CREATE TABLE "product_import_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"status" text NOT NULL,
	"payload" jsonb NOT NULL,
	"report" jsonb NOT NULL,
	"created_product_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_import_jobs_status_valid" CHECK ("product_import_jobs"."status" in ('ready', 'invalid', 'processing', 'completed'))
);
--> statement-breakpoint
ALTER TABLE "product_import_jobs" ADD CONSTRAINT "product_import_jobs_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_import_jobs_staff_created_index" ON "product_import_jobs" USING btree ("staff_id","created_at");--> statement-breakpoint
CREATE INDEX "product_import_jobs_expires_index" ON "product_import_jobs" USING btree ("expires_at");