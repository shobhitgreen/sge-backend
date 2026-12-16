CREATE INDEX "customers_created_at_index" ON "customers" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "order_status_history_changed_at_index" ON "order_status_history" USING btree ("changed_at");--> statement-breakpoint
CREATE INDEX "order_status_history_status_changed_at_index" ON "order_status_history" USING btree ("status","changed_at");--> statement-breakpoint
CREATE INDEX "orders_placed_at_index" ON "orders" USING btree ("placed_at");--> statement-breakpoint
CREATE INDEX "orders_status_placed_at_index" ON "orders" USING btree ("status","placed_at");