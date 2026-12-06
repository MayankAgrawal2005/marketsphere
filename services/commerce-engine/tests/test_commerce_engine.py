from __future__ import annotations

import os
from fastapi.testclient import TestClient
from app.main import app

os.environ["INTERNAL_SERVICE_SECRET"] = "test-secret"
client = TestClient(app)
HEADERS = {"x-internal-secret": "test-secret"}


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_internal_auth_required():
    res = client.post("/v1/pricing/calculate", json={"lines": []})
    assert res.status_code == 401


def test_pricing_parity_and_discount_allocation():
    payload = {
        "lines": [
            {
                "variantId": "v1",
                "productId": "p1",
                "sellerId": "s1",
                "categoryId": "c1",
                "unitPricePaise": 100000,
                "quantity": 1,
            },
            {
                "variantId": "v2",
                "productId": "p2",
                "sellerId": "s2",
                "categoryId": "c2",
                "unitPricePaise": 50000,
                "quantity": 2,
            },
        ],
        "promotion": {
            "id": "promo1",
            "code": "SAVE10",
            "type": "PERCENTAGE",
            "value": 1000,
            "minOrderPaise": 50000,
            "maxDiscountPaise": 15000,
        },
    }
    res = client.post("/v1/pricing/calculate", json=payload, headers=HEADERS)
    assert res.status_code == 200
    data = res.json()
    assert data["subtotalPaise"] == 200000
    assert data["discountPaise"] == 15000
    assert data["shippingPaise"] == 0
    assert data["totalPaise"] == 185000
    assert sum(l["allocatedDiscountPaise"] for l in data["lines"]) == 15000


def test_commission_and_partial_refund_reversal():
    res = client.post(
        "/v1/pricing/commission",
        json={"grossPaise": 100000, "discountPaise": 0, "commissionBps": 1000, "refundPaise": 40000},
        headers=HEADERS,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["commissionPaise"] == 10000
    assert data["netProceedsPaise"] == 90000
    assert data["commissionReversalPaise"] == 4000
    assert data["adjustedNetProceedsPaise"] == 54000


def test_csv_import_validation_and_formula_injection_protection():
    csv_text = (
        "action,product_name,category_slug,description,sku,variant_title,price_inr\n"
        "CREATE_PRODUCT,Wireless Mouse,workspace-peripherals,Ergonomic wireless mouse for office use,MS-NEW-1,Black,1299.50\n"
        "CREATE_PRODUCT,Bad Formula,unknown-cat,Short,=CMD(),Std,-50\n"
    )
    res = client.post(
        "/v1/imports/parse-csv",
        json={"csvContent": csv_text, "allowedCategories": ["workspace-peripherals"], "existingSkus": []},
        headers=HEADERS,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["totalRows"] == 2
    assert data["validRows"] == 1
    assert data["errorRows"] == 1
    assert data["normalizedRows"][0]["pricePaise"] == 129950
    assert "'=CMD()" in data["errorReportCsv"]


def test_recommendations_personalized_similar_and_cold_start():
    candidates = [
        {"productId": "p1", "categoryId": "audio", "sellerId": "s1", "avgRating": 4.8, "reviewCount": 12, "totalViews": 50, "totalPurchases": 10, "inStock": True},
        {"productId": "p2", "categoryId": "kitchen", "sellerId": "s2", "avgRating": 4.9, "reviewCount": 20, "totalViews": 80, "totalPurchases": 20, "inStock": True},
        {"productId": "p3", "categoryId": "audio", "sellerId": "s1", "avgRating": 4.5, "reviewCount": 5, "totalViews": 20, "totalPurchases": 3, "inStock": False},
    ]
    # Personalized toward audio
    res = client.post(
        "/v1/recommendations/score",
        json={
            "candidates": candidates,
            "userSignals": [{"productId": "p99", "categoryId": "audio", "signalType": "PURCHASE", "ageHours": 1}],
            "limit": 4,
        },
        headers=HEADERS,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["mode"] == "personalized"
    # p3 is out of stock so excluded; p1 boosted above p2 due to audio affinity
    ids = [i["productId"] for i in data["items"]]
    assert "p3" not in ids
    assert ids[0] == "p1"
