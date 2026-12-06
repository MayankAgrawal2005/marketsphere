import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProductCard } from "../src/components/ui/ProductCard";
import { Badge } from "../src/components/ui/Badge";
import { Button } from "../src/components/ui/Button";
import { Pagination } from "../src/components/ui/Pagination";
import { EmptyState } from "../src/components/ui/EmptyState";
import { Package } from "lucide-react";

describe("Storefront UI Components", () => {
  it("renders ProductCard with INR price, seller name, and out-of-stock badge", () => {
    render(
      <ProductCard
        product={{
          id: "p1",
          name: "AeroPulse Headphones",
          slug: "aeropulse-headphones",
          avgRating: 4.8,
          reviewCount: 12,
          minPricePaise: 549900,
          compareAtPaise: 699900,
          totalAvailableQty: 0,
          category: { name: "Audio", slug: "audio" },
          seller: { storeName: "TechCraft India", slug: "techcraft-india" },
          images: [],
        }}
      />
    );

    expect(screen.getByText("AeroPulse Headphones")).toBeInTheDocument();
    expect(screen.getByText(/TechCraft India/)).toBeInTheDocument();
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
    expect(screen.getByText(/5,499/)).toBeInTheDocument();
  });

  it("renders low stock badge when available quantity <= 5", () => {
    render(
      <ProductCard
        product={{
          id: "p2",
          name: "Mini Speaker",
          slug: "mini-speaker",
          avgRating: 0,
          reviewCount: 0,
          minPricePaise: 199900,
          totalAvailableQty: 3,
          category: { name: "Audio", slug: "audio" },
          seller: { storeName: "TechCraft", slug: "techcraft" },
          images: [],
        }}
      />
    );
    expect(screen.getByText("Only 3 left")).toBeInTheDocument();
  });

  it("renders Button loading state and disables click", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>
    );
    const btn = screen.getByRole("button", { name: /save/i });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("handles Pagination clicks", () => {
    const onPageChange = vi.fn();
    render(<Pagination page={2} totalPages={4} onPageChange={onPageChange} />);
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(onPageChange).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: /previous/i }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it("renders EmptyState and Badge", () => {
    render(
      <>
        <Badge status="CONFIRMED">Confirmed</Badge>
        <EmptyState icon={Package} title="Nothing here" description="Try again later" />
      </>
    );
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
  });
});
