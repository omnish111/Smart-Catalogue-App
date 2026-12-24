"use client";

import Link from "next/link";
import { Edit3, Eye, ImageIcon, Images, Languages, Sparkles, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LOW_STOCK_THRESHOLD } from "@/lib/constants";
import type { Product } from "@/lib/types";
import {
  formatPriceCents,
  formatProductStatus,
  getPrimaryProductImage,
  getProductGalleryImages,
  getProductImageMeta,
} from "@/lib/utils";

interface ProductCardProps {
  product: Product;
  productNumber?: number;
  canManage: boolean;
  fromMine?: boolean;
  showBadges?: boolean;
  showOwner?: boolean;
  onDelete: (product: Product) => void;
}

export function ProductCard({
  product,
  productNumber,
  canManage,
  fromMine = false,
  showBadges,
  showOwner = false,
  onDelete,
}: ProductCardProps) {
  const displayBadges = showBadges ?? fromMine;
  const qs = fromMine ? "?from=mine" : "";
  const galleryImages = getProductGalleryImages(product);
  const primaryImage = getPrimaryProductImage(product);
  const imageMeta = getProductImageMeta(primaryImage ?? product);
  const isOutOfStock = product.stock <= 0;
  const isLowStock = product.stock > 0 && product.stock <= LOW_STOCK_THRESHOLD;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xs transition-colors hover:border-primary/40">
      {/* Image area */}
      <Link
        href={`/products/${product.id}${qs}`}
        className="relative block aspect-[4/3] w-full overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-label={`View ${product.name}`}
      >
        {imageMeta.displayUrl ? (
          <img
            src={imageMeta.displayUrl}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
            <ImageIcon className="h-8 w-8 opacity-60" aria-hidden="true" />
            <span className="text-xs">No image</span>
          </div>
        )}

        {/* Top badges (shown in My products and Admin catalogue view) */}
        {displayBadges ? (
          <div className="absolute left-3 right-3 top-3 flex items-start justify-between gap-2">
            <Badge
              variant={
                product.status === "active"
                  ? "success"
                  : product.status === "non_active"
                    ? "warning"
                    : "secondary"
              }
              className="shadow-xs"
            >
              {formatProductStatus(product.status)}
            </Badge>
            {imageMeta.isEnhanced ? (
              <Badge variant="studio" className="shadow-xs">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                AI enhanced
              </Badge>
            ) : null}
          </div>
        ) : null}

        {/* Natural product sequence number */}
        {typeof productNumber === "number" ? (
          <Badge
            variant="secondary"
            className="absolute bottom-2.5 left-2.5 bg-slate-950/75 text-white tabular-nums shadow-xs backdrop-blur-xs"
          >
            #{productNumber}
          </Badge>
        ) : null}

        {/* Multi-image gallery count badge */}
        {galleryImages.length > 1 ? (
          <Badge
            variant="secondary"
            className="absolute bottom-2.5 right-2.5 bg-slate-950/75 text-white shadow-xs backdrop-blur-xs"
          >
            <Images className="h-3 w-3" aria-hidden="true" />
            1/{galleryImages.length}
          </Badge>
        ) : null}
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs text-muted-foreground">{product.category}</p>
            <Link
              href={`/products/${product.id}${qs}`}
              className="mt-0.5 block truncate font-display text-base font-semibold text-foreground hover:text-primary focus-visible:outline-none focus-visible:underline"
            >
              {product.name}
            </Link>
          </div>
          <p className="shrink-0 font-display text-base font-semibold tabular-nums text-foreground">
            {formatPriceCents(product.priceCents)}
          </p>
        </div>

        {(product.gender || product.material) ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {product.gender ? (
              <Badge variant="outline" className="text-[11px]">
                {product.gender}
              </Badge>
            ) : null}
            {product.material ? (
              <Badge variant="secondary" className="max-w-[140px] truncate text-[11px]">
                {product.material}
              </Badge>
            ) : null}
          </div>
        ) : null}

        <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-xs leading-relaxed text-muted-foreground">
          {product.description || "No description provided yet."}
        </p>

        {/* Meta row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
          <span className="truncate font-medium text-muted-foreground">
            SKU {product.sku || "—"}
          </span>
          <Badge
            variant={isOutOfStock ? "destructive" : isLowStock ? "warning" : "secondary"}
            className="tabular-nums"
          >
            {isOutOfStock
              ? "Out of stock"
              : isLowStock
                ? `${product.stock} left`
                : `${product.stock} in stock`}
          </Badge>
        </div>

        {/* Owner info (shown to Admin on main catalogue) */}
        {showOwner ? (
          <div className="mt-2.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5 text-[11px]">
            <p className="truncate font-medium text-foreground">
              {product.ownerName || "Deleted user"}
            </p>
            {product.ownerEmail ? (
              <p className="truncate text-muted-foreground">{product.ownerEmail}</p>
            ) : null}
          </div>
        ) : null}

        {/* Translation pills */}
        <div className="mt-2.5 flex min-h-[1.5rem] flex-wrap items-center gap-1">
          {product.translations?.length ? (
            <>
              <Languages className="mr-0.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              {product.translations.map((tr) => (
                <Badge
                  key={tr.languageCode}
                  variant="outline"
                  className="px-1.5 py-0 text-[11px] uppercase"
                >
                  {tr.languageCode}
                </Badge>
              ))}
            </>
          ) : (
            <span className="text-[11px] text-muted-foreground">Original language only</span>
          )}
        </div>

        {/* Quick actions */}
        <div className="mt-4 flex items-center gap-2 pt-1">
          <Button variant="outline" size="sm" asChild className="flex-1">
            <Link href={`/products/${product.id}${qs}`}>
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              View
            </Link>
          </Button>
          {canManage ? (
            <>
              <Button variant="secondary" size="sm" asChild className="flex-1">
                <Link href={`/products/${product.id}/edit${qs}`}>
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onDelete(product)}
                aria-label={`Delete ${product.name}`}
                title={`Delete ${product.name}`}
                className="text-muted-foreground hover:bg-red-50 hover:text-destructive dark:hover:bg-red-950/50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}
