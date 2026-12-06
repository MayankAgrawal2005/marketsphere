from __future__ import annotations

import csv
import io
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Literal, Optional
from pydantic import BaseModel, Field

MAX_ROWS = 500
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_cell(value: str) -> str:
    """Prevents CSV formula injection when exported to Excel/Sheets."""
    if value and value[0] in FORMULA_PREFIXES:
        return f"'{value}"
    return value


class CsvParseRequest(BaseModel):
    csvContent: str = Field(min_length=1, max_length=2_000_000)
    allowedCategories: list[str]
    existingSkus: list[str] = Field(default_factory=list)


class NormalizedImportRow(BaseModel):
    rowNumber: int
    action: Literal["CREATE_PRODUCT", "UPDATE_PRICE"]
    productName: str
    categorySlug: str
    description: str
    sku: str
    variantTitle: str
    size: Optional[str] = None
    color: Optional[str] = None
    pricePaise: int
    compareAtPaise: Optional[int] = None


class ImportRowError(BaseModel):
    rowNumber: int
    sku: str
    message: str


class CsvParseResponse(BaseModel):
    totalRows: int
    validRows: int
    errorRows: int
    normalizedRows: list[NormalizedImportRow]
    errors: list[ImportRowError]
    errorReportCsv: str


def parse_inr_to_paise(raw: str) -> int:
    dec = Decimal(raw.strip())
    if dec <= 0:
        raise ValueError("Price must be greater than zero.")
    paise = int((dec * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    if paise <= 0:
        raise ValueError("Price must be at least 1 paise.")
    return paise


def parse_and_validate_csv(req: CsvParseRequest) -> CsvParseResponse:
    reader = csv.DictReader(io.StringIO(req.csvContent.lstrip("\ufeff")))
    if not reader.fieldnames:
        raise ValueError("CSV file is missing a header row.")

    required_cols = {"action", "product_name", "category_slug", "description", "sku", "variant_title", "price_inr"}
    header_set = {h.strip().lower() for h in reader.fieldnames if h}
    missing = required_cols - header_set
    if missing:
        raise ValueError(f"Missing required CSV columns: {', '.join(sorted(missing))}")

    allowed_cats = {c.strip().lower() for c in req.allowedCategories}
    existing_skus = {s.strip().upper() for s in req.existingSkus}
    seen_skus: set[str] = set()

    normalized: list[NormalizedImportRow] = []
    errors: list[ImportRowError] = []
    total_rows = 0

    for idx, raw_row in enumerate(reader, start=2):
        total_rows += 1
        if total_rows > MAX_ROWS:
            errors.append(ImportRowError(rowNumber=idx, sku="", message=f"Maximum {MAX_ROWS} rows per import exceeded."))
            break

        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw_row.items()}
        action_raw = row.get("action", "CREATE_PRODUCT").upper()
        sku = row.get("sku", "").upper()
        product_name = row.get("product_name", "")
        category_slug = row.get("category_slug", "").lower()
        description = row.get("description", "")
        variant_title = row.get("variant_title", "") or "Standard"
        price_raw = row.get("price_inr", "")
        compare_raw = row.get("compare_at_inr", "")

        if action_raw not in ("CREATE_PRODUCT", "UPDATE_PRICE"):
            errors.append(ImportRowError(rowNumber=idx, sku=sku, message="action must be CREATE_PRODUCT or UPDATE_PRICE."))
            continue
        if not sku or len(sku) < 2:
            errors.append(ImportRowError(rowNumber=idx, sku=sku, message="Valid SKU is required."))
            continue
        if sku in seen_skus:
            errors.append(ImportRowError(rowNumber=idx, sku=sku, message="Duplicate SKU within CSV file."))
            continue
        seen_skus.add(sku)

        if action_raw == "CREATE_PRODUCT":
            if sku in existing_skus:
                errors.append(ImportRowError(rowNumber=idx, sku=sku, message="SKU already exists; use UPDATE_PRICE to update price."))
                continue
            if len(product_name) < 2:
                errors.append(ImportRowError(rowNumber=idx, sku=sku, message="Product name must be at least 2 characters."))
                continue
            if len(description) < 10:
                errors.append(ImportRowError(rowNumber=idx, sku=sku, message="Description must be at least 10 characters."))
                continue
            if category_slug not in allowed_cats:
                errors.append(ImportRowError(rowNumber=idx, sku=sku, message=f"Unknown category slug '{category_slug}'."))
                continue

        try:
            price_paise = parse_inr_to_paise(price_raw)
        except (InvalidOperation, ValueError):
            errors.append(ImportRowError(rowNumber=idx, sku=sku, message="price_inr must be a positive number."))
            continue

        compare_paise: Optional[int] = None
        if compare_raw:
            try:
                compare_paise = parse_inr_to_paise(compare_raw)
            except (InvalidOperation, ValueError):
                errors.append(ImportRowError(rowNumber=idx, sku=sku, message="compare_at_inr must be a positive number."))
                continue

        normalized.append(
            NormalizedImportRow(
                rowNumber=idx,
                action=action_raw,  # type: ignore[arg-type]
                productName=product_name,
                categorySlug=category_slug,
                description=description,
                sku=sku,
                variantTitle=variant_title,
                size=row.get("size") or None,
                color=row.get("color") or None,
                pricePaise=price_paise,
                compareAtPaise=compare_paise,
            )
        )

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["row_number", "sku", "error"])
    for err in errors:
        writer.writerow([err.rowNumber, sanitize_csv_cell(err.sku), sanitize_csv_cell(err.message)])

    return CsvParseResponse(
        totalRows=total_rows,
        validRows=len(normalized),
        errorRows=len(errors),
        normalizedRows=normalized,
        errors=errors,
        errorReportCsv=out.getvalue(),
    )
