from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Literal, Optional
from pydantic import BaseModel, Field

FREE_SHIPPING_THRESHOLD_PAISE = 99900
STANDARD_SHIPPING_PAISE = 7900


class PricingLineInput(BaseModel):
    variantId: str
    productId: str
    sellerId: str
    categoryId: str
    unitPricePaise: int = Field(gt=0)
    quantity: int = Field(gt=0)


class PricingPromotionInput(BaseModel):
    id: str
    code: str
    type: Literal["FIXED_AMOUNT", "PERCENTAGE"]
    value: int = Field(gt=0)
    minOrderPaise: int = Field(ge=0, default=0)
    maxDiscountPaise: Optional[int] = Field(default=None, gt=0)
    sellerId: Optional[str] = None
    categoryId: Optional[str] = None


class PricingCalculateRequest(BaseModel):
    lines: list[PricingLineInput]
    promotion: Optional[PricingPromotionInput] = None


class PricedLineOutput(BaseModel):
    variantId: str
    sellerId: str
    unitPricePaise: int
    quantity: int
    lineSubtotalPaise: int
    allocatedDiscountPaise: int
    lineTotalPaise: int


class PricingCalculationResult(BaseModel):
    subtotalPaise: int
    discountPaise: int
    shippingPaise: int
    totalPaise: int
    lines: list[PricedLineOutput]
    appliedPromotionId: Optional[str]
    appliedPromotionCode: Optional[str]


class CommissionRequest(BaseModel):
    grossPaise: int = Field(ge=0)
    discountPaise: int = Field(ge=0, default=0)
    commissionBps: int = Field(ge=0, le=5000, default=1000)
    refundPaise: int = Field(ge=0, default=0)


class CommissionResult(BaseModel):
    netOrderPaise: int
    commissionPaise: int
    netProceedsPaise: int
    refundAdjustmentPaise: int
    commissionReversalPaise: int
    adjustedNetProceedsPaise: int


def round_half_up_paise(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def calculate_basis_points_amount(amount_paise: int, basis_points: int) -> int:
    if amount_paise <= 0 or basis_points <= 0:
        return 0
    return (amount_paise * basis_points + 5000) // 10000


def allocate_proportionally(total_paise: int, weights: list[int]) -> list[int]:
    if not weights:
        return []
    if total_paise <= 0:
        return [0 for _ in weights]
    total_weight = sum(max(0, w) for w in weights)
    if total_weight <= 0:
        return [0 for _ in weights]

    exact_shares = [Decimal(total_paise * max(0, w)) / Decimal(total_weight) for w in weights]
    floors = [int(s) for s in exact_shares]
    remainder = total_paise - sum(floors)

    ranked = sorted(
        [(i, exact_shares[i] - floors[i]) for i in range(len(weights))],
        key=lambda item: (-item[1], item[0]),
    )
    for idx, _frac in ranked:
        if remainder <= 0:
            break
        floors[idx] += 1
        remainder -= 1
    return floors


def calculate_pricing(req: PricingCalculateRequest) -> PricingCalculationResult:
    line_subtotals = [l.unitPricePaise * l.quantity for l in req.lines]
    subtotal_paise = sum(line_subtotals)

    discount_paise = 0
    allocated_discounts = [0 for _ in req.lines]

    if req.promotion is not None:
        promo = req.promotion
        eligible_indices: list[int] = []
        for i, line in enumerate(req.lines):
            seller_ok = promo.sellerId is None or line.sellerId == promo.sellerId
            cat_ok = promo.categoryId is None or line.categoryId == promo.categoryId
            if seller_ok and cat_ok:
                eligible_indices.append(i)

        eligible_subtotal = sum(line_subtotals[i] for i in eligible_indices)
        if not eligible_indices or eligible_subtotal < promo.minOrderPaise:
            raise ValueError("COUPON_INELIGIBLE: This coupon is not eligible for the selected items.")

        if promo.type == "FIXED_AMOUNT":
            discount_paise = min(promo.value, eligible_subtotal)
        else:
            discount_paise = calculate_basis_points_amount(eligible_subtotal, promo.value)

        if promo.maxDiscountPaise is not None and discount_paise > promo.maxDiscountPaise:
            discount_paise = promo.maxDiscountPaise

        eligible_weights = [line_subtotals[i] for i in eligible_indices]
        eligible_allocs = allocate_proportionally(discount_paise, eligible_weights)
        for j, line_idx in enumerate(eligible_indices):
            allocated_discounts[line_idx] = eligible_allocs[j]

    net_subtotal = max(0, subtotal_paise - discount_paise)
    shipping_paise = (
        0
        if subtotal_paise == 0 or net_subtotal >= FREE_SHIPPING_THRESHOLD_PAISE
        else STANDARD_SHIPPING_PAISE
    )
    total_paise = net_subtotal + shipping_paise

    priced_lines = []
    for i, line in enumerate(req.lines):
        ls = line_subtotals[i]
        ad = allocated_discounts[i]
        priced_lines.append(
            PricedLineOutput(
                variantId=line.variantId,
                sellerId=line.sellerId,
                unitPricePaise=line.unitPricePaise,
                quantity=line.quantity,
                lineSubtotalPaise=ls,
                allocatedDiscountPaise=ad,
                lineTotalPaise=max(0, ls - ad),
            )
        )

    return PricingCalculationResult(
        subtotalPaise=subtotal_paise,
        discountPaise=discount_paise,
        shippingPaise=shipping_paise,
        totalPaise=total_paise,
        lines=priced_lines,
        appliedPromotionId=req.promotion.id if req.promotion else None,
        appliedPromotionCode=req.promotion.code if req.promotion else None,
    )


def calculate_commission(req: CommissionRequest) -> CommissionResult:
    net_order = max(0, req.grossPaise - req.discountPaise)
    commission_paise = calculate_basis_points_amount(net_order, req.commissionBps)
    net_proceeds = max(0, net_order - commission_paise)

    refund_adj = min(req.refundPaise, net_order)
    commission_reversal = calculate_basis_points_amount(refund_adj, req.commissionBps)
    adjusted_net = max(0, net_proceeds - max(0, refund_adj - commission_reversal))

    return CommissionResult(
        netOrderPaise=net_order,
        commissionPaise=commission_paise,
        netProceedsPaise=net_proceeds,
        refundAdjustmentPaise=refund_adj,
        commissionReversalPaise=commission_reversal,
        adjustedNetProceedsPaise=adjusted_net,
    )
