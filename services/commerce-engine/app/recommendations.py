from __future__ import annotations

import math
from typing import Literal, Optional
from pydantic import BaseModel, Field

SIGNAL_WEIGHTS = {
    "PURCHASE": 5.0,
    "ADD_TO_CART": 3.0,
    "CATEGORY_VIEW": 1.5,
    "VIEW": 1.0,
}


class CandidateProduct(BaseModel):
    productId: str
    categoryId: str
    sellerId: str
    avgRating: float = 0.0
    reviewCount: int = 0
    totalViews: int = 0
    totalPurchases: int = 0
    inStock: bool = True


class UserSignalInput(BaseModel):
    productId: str
    categoryId: str
    signalType: Literal["VIEW", "CATEGORY_VIEW", "ADD_TO_CART", "PURCHASE"]
    ageHours: float = Field(ge=0, default=0.0)


class RecommendationRequest(BaseModel):
    candidates: list[CandidateProduct]
    userSignals: list[UserSignalInput] = Field(default_factory=list)
    anchorProductId: Optional[str] = None
    anchorCategoryId: Optional[str] = None
    limit: int = Field(ge=1, le=24, default=8)


class ScoredRecommendation(BaseModel):
    productId: str
    score: float
    reason: str


class RecommendationResponse(BaseModel):
    items: list[ScoredRecommendation]
    mode: Literal["personalized", "similar", "popular"]


def score_recommendations(req: RecommendationRequest) -> RecommendationResponse:
    category_affinity: dict[str, float] = {}
    interacted_products: dict[str, float] = {}

    for sig in req.userSignals:
        base_w = SIGNAL_WEIGHTS.get(sig.signalType, 1.0)
        decay = math.exp(-sig.ageHours / 168.0)  # 7-day half-life decay
        weighted = base_w * decay
        category_affinity[sig.categoryId] = category_affinity.get(sig.categoryId, 0.0) + weighted
        interacted_products[sig.productId] = interacted_products.get(sig.productId, 0.0) + weighted

    if req.anchorProductId:
        mode: Literal["personalized", "similar", "popular"] = "similar"
    elif category_affinity:
        mode = "personalized"
    else:
        mode = "popular"

    scored: list[ScoredRecommendation] = []
    seen: set[str] = set()

    for c in req.candidates:
        if c.productId in seen:
            continue
        if req.anchorProductId and c.productId == req.anchorProductId:
            continue
        if not c.inStock:
            continue
        seen.add(c.productId)

        popularity_score = (
            math.log1p(c.totalPurchases) * 2.5
            + math.log1p(c.totalViews) * 0.6
            + c.avgRating * 0.8
            + math.log1p(c.reviewCount) * 0.5
        )
        affinity_boost = category_affinity.get(c.categoryId, 0.0) * 1.8
        similar_boost = 6.0 if (req.anchorCategoryId and c.categoryId == req.anchorCategoryId) else 0.0
        # Slight penalty on already-purchased items so discovery stays fresh
        repeat_penalty = 0.5 if c.productId in interacted_products else 0.0

        total_score = round(popularity_score + affinity_boost + similar_boost - repeat_penalty, 4)

        if similar_boost > 0:
            reason = "Similar to what you are viewing"
        elif affinity_boost > 0:
            reason = "Recommended based on your browsing"
        else:
            reason = "Popular on MarketSphere"

        scored.append(ScoredRecommendation(productId=c.productId, score=total_score, reason=reason))

    scored.sort(key=lambda x: (-x.score, x.productId))
    return RecommendationResponse(items=scored[: req.limit], mode=mode)
