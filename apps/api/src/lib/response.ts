import type { Response, Request } from "express";
import type { ApiMeta } from "@marketsphere/shared";

export function sendSuccess<T>(
  req: Request,
  res: Response,
  data: T,
  statusCode = 200,
  extraMeta?: Partial<ApiMeta>
): void {
  const meta: ApiMeta = {
    requestId: req.requestId ?? "unknown",
    ...extraMeta,
  };
  res.status(statusCode).json({
    success: true,
    data,
    meta,
  });
}

export function sendPaginated<T>(
  req: Request,
  res: Response,
  items: T[],
  page: number,
  limit: number,
  total: number
): void {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  sendSuccess(req, res, items, 200, {
    page,
    limit,
    total,
    totalPages,
  });
}
