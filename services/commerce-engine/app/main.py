from __future__ import annotations

import hmac
import os
from fastapi import FastAPI, Header, HTTPException
from .pricing import (
    CommissionRequest,
    CommissionResult,
    PricingCalculateRequest,
    PricingCalculationResult,
    calculate_commission,
    calculate_pricing,
)
from .importer import CsvParseRequest, CsvParseResponse, parse_and_validate_csv
from .recommendations import RecommendationRequest, RecommendationResponse, score_recommendations

app = FastAPI(title="MarketSphere Commerce Engine", version="1.0.0")


def verify_internal_secret(x_internal_secret: str | None) -> None:
    expected = os.getenv("INTERNAL_SERVICE_SECRET", "dev-internal-service-secret")
    if not x_internal_secret or not hmac.compare_digest(x_internal_secret, expected):
        raise HTTPException(status_code=401, detail="Unauthorized internal service request")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "commerce-engine"}


@app.post("/v1/pricing/calculate", response_model=PricingCalculationResult)
def pricing_calculate(
    req: PricingCalculateRequest,
    x_internal_secret: str | None = Header(default=None),
) -> PricingCalculationResult:
    verify_internal_secret(x_internal_secret)
    try:
        return calculate_pricing(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/pricing/commission", response_model=CommissionResult)
def pricing_commission(
    req: CommissionRequest,
    x_internal_secret: str | None = Header(default=None),
) -> CommissionResult:
    verify_internal_secret(x_internal_secret)
    return calculate_commission(req)


@app.post("/v1/imports/parse-csv", response_model=CsvParseResponse)
def imports_parse_csv(
    req: CsvParseRequest,
    x_internal_secret: str | None = Header(default=None),
) -> CsvParseResponse:
    verify_internal_secret(x_internal_secret)
    try:
        return parse_and_validate_csv(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/recommendations/score", response_model=RecommendationResponse)
def recommendations_score(
    req: RecommendationRequest,
    x_internal_secret: str | None = Header(default=None),
) -> RecommendationResponse:
    verify_internal_secret(x_internal_secret)
    return score_recommendations(req)
