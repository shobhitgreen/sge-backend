CREATE TABLE "blog_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blog_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position" integer NOT NULL,
	"draft" jsonb NOT NULL,
	"published" jsonb,
	"published_at" timestamp with time zone,
	"import_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"draft_category_id" uuid GENERATED ALWAYS AS (("draft"->>'categoryId')::uuid) STORED,
	"published_category_id" uuid GENERATED ALWAYS AS (("published"->>'categoryId')::uuid) STORED
);
--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_draft_category_id_blog_categories_id_fk" FOREIGN KEY ("draft_category_id") REFERENCES "public"."blog_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_published_category_id_blog_categories_id_fk" FOREIGN KEY ("published_category_id") REFERENCES "public"."blog_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "blog_categories_slug_unique" ON "blog_categories" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_categories_name_unique" ON "blog_categories" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "blog_posts_import_key_unique" ON "blog_posts" USING btree ("import_key");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_posts_draft_slug_unique" ON "blog_posts" USING btree (("draft"->>'slug'));--> statement-breakpoint
CREATE UNIQUE INDEX "blog_posts_published_slug_unique" ON "blog_posts" USING btree (("published"->>'slug'));--> statement-breakpoint
CREATE INDEX "blog_posts_draft_category_index" ON "blog_posts" USING btree ("draft_category_id");--> statement-breakpoint
CREATE INDEX "blog_posts_published_category_index" ON "blog_posts" USING btree ("published_category_id");
--> statement-breakpoint
CREATE FUNCTION "reserve_blog_post_slugs"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- A Draft may reserve its own Published slug, but no other Blog Post may use either one.
  PERFORM pg_advisory_xact_lock(72103613);
  IF EXISTS (
    SELECT 1 FROM "blog_posts" p
    WHERE p."id" <> NEW."id"
      AND (p."draft"->>'slug' IN (NEW."draft"->>'slug', NEW."published"->>'slug')
        OR p."published"->>'slug' IN (NEW."draft"->>'slug', NEW."published"->>'slug'))
  ) THEN
    RAISE EXCEPTION 'Another Blog Post already reserves this slug' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "reserve_blog_post_slugs" BEFORE INSERT OR UPDATE OF "draft", "published" ON "blog_posts"
FOR EACH ROW EXECUTE FUNCTION "reserve_blog_post_slugs"();
