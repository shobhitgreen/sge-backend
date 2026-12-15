CREATE TABLE "product_identifiers" (
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"product_id" uuid NOT NULL,
	CONSTRAINT "product_identifiers_unique" PRIMARY KEY("kind","value")
);
--> statement-breakpoint
ALTER TABLE "product_identifiers" ADD CONSTRAINT "product_identifiers_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_identifiers_owner_index" ON "product_identifiers" USING btree ("product_id");
--> statement-breakpoint
CREATE FUNCTION product_claims(draft jsonb, published jsonb)
RETURNS TABLE(kind text, value text)
LANGUAGE sql IMMUTABLE AS $$
  SELECT 'slug', copy->>'slug'
  FROM (VALUES (draft), (published)) AS copies(copy)
  WHERE nullif(copy->>'slug', '') IS NOT NULL
  UNION
  SELECT 'sku', lower(copy->>'sku')
  FROM (VALUES (draft), (published)) AS copies(copy)
  WHERE nullif(copy->>'sku', '') IS NOT NULL
  UNION
  SELECT 'sku', lower(pack->>'sku')
  FROM (VALUES (draft), (published)) AS copies(copy)
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(copy->'packSizes', '[]'::jsonb)) AS pack
  WHERE nullif(pack->>'sku', '') IS NOT NULL;
$$;
--> statement-breakpoint
INSERT INTO product_identifiers (kind, value, product_id)
SELECT claim.kind, claim.value, product.id
FROM products AS product
CROSS JOIN LATERAL product_claims(product.draft, product.published) AS claim
ORDER BY claim.kind, claim.value;
--> statement-breakpoint
CREATE FUNCTION sync_product_identifiers() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM product_identifiers AS entry
  WHERE entry.product_id = NEW.id
    AND NOT EXISTS (
      SELECT 1 FROM product_claims(NEW.draft, NEW.published) AS claim
      WHERE claim.kind = entry.kind AND claim.value = entry.value
    );
  INSERT INTO product_identifiers (kind, value, product_id)
  SELECT claim.kind, claim.value, NEW.id
  FROM product_claims(NEW.draft, NEW.published) AS claim
  WHERE NOT EXISTS (
    SELECT 1 FROM product_identifiers AS entry
    WHERE entry.product_id = NEW.id AND entry.kind = claim.kind AND entry.value = claim.value
  )
  ORDER BY claim.kind, claim.value;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER sync_product_identifiers_after_write
AFTER INSERT OR UPDATE OF draft, published ON products
FOR EACH ROW EXECUTE FUNCTION sync_product_identifiers();
