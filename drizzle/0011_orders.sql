CREATE TYPE "public"."order_status" AS ENUM('placed', 'confirmed', 'shipped', 'delivered', 'cancelled');--> statement-breakpoint
CREATE SEQUENCE "public"."order_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"order_number" text DEFAULT 'SGE-' || nextval('order_number_seq'::regclass)::text NOT NULL,
	"checkout_request_id" uuid NOT NULL,
	"checkout_request_hash" text NOT NULL,
	"status" "order_status" DEFAULT 'placed' NOT NULL,
	"payment_method" text NOT NULL,
	"lines" jsonb NOT NULL,
	"delivery_address" jsonb NOT NULL,
	"total_paise" bigint NOT NULL,
	"cancellation_reason" text,
	"cancelled_at" timestamp with time zone,
	"placed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_positive_total" CHECK ("orders"."total_paise" > 0)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_number_unique" ON "orders" USING btree ("order_number");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_customer_checkout_request_unique" ON "orders" USING btree ("customer_id","checkout_request_id");--> statement-breakpoint
CREATE INDEX "orders_customer_placed_at_index" ON "orders" USING btree ("customer_id","placed_at");