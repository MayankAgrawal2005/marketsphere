-- PostgreSQL CHECK constraints for inventory, money, and review integrity.
-- Applied as part of initial migration and idempotently in test setup.

ALTER TABLE "InventoryBalance"
  DROP CONSTRAINT IF EXISTS chk_inventory_non_negative,
  ADD CONSTRAINT chk_inventory_non_negative CHECK (
    "onHandQty" >= 0
    AND "reservedQty" >= 0
    AND "committedQty" >= 0
    AND "quarantinedQty" >= 0
    AND ("reservedQty" + "committedQty") <= "onHandQty"
  );

ALTER TABLE "ProductVariant"
  DROP CONSTRAINT IF EXISTS chk_variant_price_positive,
  ADD CONSTRAINT chk_variant_price_positive CHECK ("pricePaise" > 0);

ALTER TABLE "CartItem"
  DROP CONSTRAINT IF EXISTS chk_cart_item_qty_positive,
  ADD CONSTRAINT chk_cart_item_qty_positive CHECK ("quantity" > 0);

ALTER TABLE "Order"
  DROP CONSTRAINT IF EXISTS chk_order_amounts_non_negative,
  ADD CONSTRAINT chk_order_amounts_non_negative CHECK (
    "subtotalPaise" >= 0
    AND "discountPaise" >= 0
    AND "shippingPaise" >= 0
    AND "totalPaise" >= 0
  );

ALTER TABLE "OrderItem"
  DROP CONSTRAINT IF EXISTS chk_order_item_quantities,
  ADD CONSTRAINT chk_order_item_quantities CHECK (
    "quantity" > 0
    AND "cancelledQuantity" >= 0
    AND "shippedQuantity" >= 0
    AND "deliveredQuantity" >= 0
    AND "returnedQuantity" >= 0
    AND "shippedQuantity" <= "quantity"
    AND "deliveredQuantity" <= "shippedQuantity"
    AND "returnedQuantity" <= "deliveredQuantity"
  );

ALTER TABLE "Review"
  DROP CONSTRAINT IF EXISTS chk_review_rating_range,
  ADD CONSTRAINT chk_review_rating_range CHECK ("rating" >= 1 AND "rating" <= 5);
