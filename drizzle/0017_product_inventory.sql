CREATE TABLE "product_pack_inventory" (
	"product_id" uuid NOT NULL,
	"pack_size_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"low_stock_threshold" integer DEFAULT 0 NOT NULL,
	"backorder" boolean DEFAULT false NOT NULL,
	CONSTRAINT "product_pack_inventory_product_id_pack_size_id_pk" PRIMARY KEY("product_id","pack_size_id"),
	CONSTRAINT "product_pack_inventory_threshold_valid" CHECK ("product_pack_inventory"."low_stock_threshold" >= 0)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "stock_debits" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "product_pack_inventory" ADD CONSTRAINT "product_pack_inventory_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_published_slug_index" ON "products" USING btree (("published"->>'slug'));--> statement-breakpoint
CREATE INDEX "products_draft_sku_index" ON "products" USING btree ((lower("draft"->>'sku')));--> statement-breakpoint
CREATE INDEX "products_published_category_index" ON "products" USING btree (("published"->>'category'));--> statement-breakpoint
CREATE INDEX "products_archived_at_index" ON "products" USING btree ("archived_at");