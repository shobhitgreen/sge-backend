CREATE TABLE "cart_items" (
	"customer_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"pack_size_id" uuid NOT NULL,
	"product_name" text NOT NULL,
	"pack_size_label" text NOT NULL,
	"unit_price_paise" integer NOT NULL,
	"quantity" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_items_customer_id_product_id_pack_size_id_pk" PRIMARY KEY("customer_id","product_id","pack_size_id"),
	CONSTRAINT "cart_items_positive_quantity" CHECK ("cart_items"."quantity" > 0),
	CONSTRAINT "cart_items_positive_price" CHECK ("cart_items"."unit_price_paise" > 0)
);
--> statement-breakpoint
CREATE TABLE "cart_merges" (
	"customer_id" uuid NOT NULL,
	"merge_id" uuid NOT NULL,
	"item_hash" text NOT NULL,
	"rejected" jsonb NOT NULL,
	CONSTRAINT "cart_merges_customer_id_merge_id_pk" PRIMARY KEY("customer_id","merge_id")
);
--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_merges" ADD CONSTRAINT "cart_merges_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;