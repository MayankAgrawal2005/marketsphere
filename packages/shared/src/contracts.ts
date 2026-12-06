export interface ApiMeta {
  requestId: string;
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorDetail;
  meta: ApiMeta;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

/**
 * Pricing engine contract designed for Phase 2 Python pricing service swap.
 * In Phase 1, TypeScriptPricingEngine implements this contract deterministically.
 */
export interface PricingLineInput {
  variantId: string;
  productId: string;
  sellerId: string;
  categoryId: string;
  unitPricePaise: number;
  quantity: number;
}

export interface PricingPromotionInput {
  id: string;
  code: string;
  type: "FIXED_AMOUNT" | "PERCENTAGE";
  value: number; // paise for FIXED_AMOUNT, basis points (e.g. 1000 = 10%) for PERCENTAGE
  minOrderPaise: number;
  maxDiscountPaise: number | null;
  sellerId: string | null;
  categoryId: string | null;
}

export interface PricedLineOutput {
  variantId: string;
  sellerId: string;
  unitPricePaise: number;
  quantity: number;
  lineSubtotalPaise: number;
  allocatedDiscountPaise: number;
  lineTotalPaise: number;
}

export interface PricingCalculationResult {
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  totalPaise: number;
  lines: PricedLineOutput[];
  appliedPromotionId: string | null;
  appliedPromotionCode: string | null;
}
