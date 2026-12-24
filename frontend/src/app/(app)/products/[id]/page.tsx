"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Edit3,
  Globe,
  ImageIcon,
  Languages,
  Loader2,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { FormattedDescription } from "@/components/formatted-description";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TranslateTab } from "@/components/studio/translate-tab";
import { productsApi } from "@/lib/api";
import { LOW_STOCK_THRESHOLD, PRODUCT_STATUSES } from "@/lib/constants";
import { notify } from "@/lib/notify";
import type { Product, ProductStatus, TranslationLanguageCode } from "@/lib/types";
import {
  canManageProduct,
  formatDateTime,
  formatPriceCents,
  formatProductStatus,
  getEntityId,
  getLanguageNativeLabel,
  getPrimaryProductImage,
  getProductGalleryImages,
  getProductImageMeta,
  resolveImageUrl,
} from "@/lib/utils";

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromMine = searchParams.get("from") === "mine";
  const listHref = fromMine ? "/products?mine=true" : "/products";
  const listLabel = fromMine ? "Back to my products" : "Back to catalogue";
  const qs = fromMine ? "?from=mine" : "";
  const { user } = useAuth();
  const id = params?.id ?? "";

  const [product, setProduct] = React.useState<Product | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [activeLang, setActiveLang] = React.useState<"original" | TranslationLanguageCode>(
    "original"
  );
  const [activeImageId, setActiveImageId] = React.useState<string | null>(null);
  const [translateOpen, setTranslateOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = React.useState(false);
  const tabRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const [reloadTick, setReloadTick] = React.useState(0);

  const retryFetch = () => {
    setIsLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  };

  React.useEffect(() => {
    if (!id) return;
    let active = true;
    productsApi
      .get(id, true)
      .then((res) => {
        if (!active) return;
        setProduct(res.product);
        setError(null);
        const primary = getPrimaryProductImage(res.product);
        setActiveImageId(primary?.id ?? null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const apiErr = err as { message?: string };
        setError(apiErr?.message || "Product not found.");
        notify.fromApiError(err, "Could not load product details.");
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, reloadTick]);

  const handleStatusChange = async (nextStatus: ProductStatus) => {
    if (!product || nextStatus === product.status) return;
    setIsUpdatingStatus(true);
    try {
      const res = await productsApi.update(getEntityId(product), { status: nextStatus });
      setProduct(res.product);
      notify.success("Status updated", {
        description:
          nextStatus === "active"
            ? "Product is now visible in the main catalogue."
            : `Product moved to ${formatProductStatus(nextStatus)} and hidden from the main catalogue.`,
      });
    } catch {
      // handled by api.ts toast
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDelete = async () => {
    if (!product) return;
    setIsDeleting(true);
    try {
      await productsApi.remove(getEntityId(product));
      notify.success("Product deleted", {
        description: `"${product.name}" has been removed.`,
      });
      router.replace(listHref);
    } catch {
      // handled by api.ts toast
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-48" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="aspect-[4/3] w-full rounded-xl lg:col-span-6" />
          <div className="space-y-4 lg:col-span-6">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="space-y-4">
        <Link
          href={listHref}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {listLabel}
        </Link>
        <div className="flex justify-start py-2">
          <Button variant="outline" size="sm" onClick={retryFetch}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const productId = getEntityId(product);
  const canManage = canManageProduct(user, product);
  const galleryImages = getProductGalleryImages(product);
  const activeGalleryItem =
    galleryImages.find((img) => img.id === activeImageId) ??
    galleryImages.find((img) => img.isPrimary) ??
    galleryImages[0] ??
    null;
  const imageMeta = getProductImageMeta(activeGalleryItem ?? product);
  const imageUrl = imageMeta.displayUrl;
  const isOut = product.stock <= 0;
  const isLow = product.stock > 0 && product.stock <= LOW_STOCK_THRESHOLD;

  const langTabs: Array<{
    key: "original" | TranslationLanguageCode;
    label: string;
  }> = [
    { key: "original", label: "Original" },
    ...(product.translations ?? []).map((tr) => ({
      key: tr.languageCode,
      label: getLanguageNativeLabel(tr.languageCode),
    })),
  ];

  const handleLangKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % langTabs.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + langTabs.length) % langTabs.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = langTabs.length - 1;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      const target = langTabs[nextIndex];
      setActiveLang(target.key);
      tabRefs.current.get(target.key)?.focus();
    }
  };

  const selectedTranslation =
    activeLang === "original"
      ? null
      : product.translations?.find((tr) => tr.languageCode === activeLang) ?? null;

  const displayName = selectedTranslation?.name || product.name;
  const displayDescription = selectedTranslation?.description || product.description;
  const activeTabPanelId = `product-description-panel-${activeLang}`;
  const activeTabId = `product-lang-tab-${activeLang}`;

  return (
    <div className="flex flex-col gap-6 lg:h-[calc(100dvh-7rem)] lg:overflow-hidden">
      {/* Header (fixed on desktop) */}
      <div className="flex shrink-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href={listHref}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {listLabel}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setTranslateOpen(true)}>
            <Languages className="h-4 w-4" aria-hidden="true" />
            Quick translate
          </Button>
          {canManage ? (
            <>
              <Button variant="default" size="sm" asChild>
                <Link href={`/products/${productId}/edit${qs}`}>
                  <Edit3 className="h-4 w-4" aria-hidden="true" />
                  Edit product
                </Link>
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 items-start gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-12 lg:items-stretch">
        {/* Media Column (fixed on desktop while only right details panel scrolls) */}
        <div className="space-y-3 lg:col-span-6 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          <Card className="overflow-hidden p-3 sm:p-4">
            {imageUrl ? (
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-muted">
                <img
                  src={imageUrl}
                  alt={product.name}
                  className="h-full w-full object-contain bg-muted/60"
                />
                {fromMine && imageMeta.isEnhanced ? (
                  <Badge variant="studio" className="absolute right-3 top-3 shadow-xs">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    AI enhanced
                  </Badge>
                ) : null}
              </div>
            ) : (
              <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/40 text-muted-foreground">
                <ImageIcon className="h-10 w-10 opacity-60" aria-hidden="true" />
                <span className="text-sm">No product image attached</span>
              </div>
            )}

            {/* Multi-image gallery thumbnail strip */}
            {galleryImages.length > 1 ? (
              <div className="mt-4 space-y-2 border-t border-border pt-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Product gallery ({galleryImages.length} images)</span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {galleryImages.map((img, idx) => {
                    const thumbUrl = resolveImageUrl(img.imageUrl);
                    const isSelected = activeGalleryItem?.id === img.id;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => {
                          setActiveImageId(img.id);
                        }}
                        aria-label={`View gallery image ${idx + 1}${img.isPrimary ? " (Primary)" : ""}`}
                        aria-pressed={isSelected}
                        className={`relative aspect-square overflow-hidden rounded-lg border bg-muted transition-colors cursor-pointer ${
                          isSelected
                            ? "border-primary ring-2 ring-primary/30"
                            : "border-border hover:border-primary/50"
                        }`}
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={`${product.name} ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                        {img.isPrimary ? (
                          <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-slate-950/80 px-1 py-0.5 text-[9px] font-medium text-white">
                            Primary
                          </span>
                        ) : null}
                        {img.imageIsEnhanced ? (
                          <span
                            title="AI enhanced"
                            className="pointer-events-none absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 text-white"
                          >
                            <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </Card>
        </div>

        {/* Details Column (independent scroll frame on desktop) */}
        <div className="space-y-5 lg:col-span-6 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pb-2 lg:pr-2">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{product.category}</Badge>
              {product.gender ? (
                <Badge variant="outline">{product.gender}</Badge>
              ) : null}
              {product.material ? (
                <Badge variant="secondary">{product.material}</Badge>
              ) : null}
              {canManage ? (
                <Select
                  value={product.status}
                  onValueChange={(val) => void handleStatusChange(val as ProductStatus)}
                  disabled={isUpdatingStatus}
                >
                  <SelectTrigger
                    aria-label="Change product status"
                    className="h-7 w-[128px] rounded-full px-2.5 text-xs font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRODUCT_STATUSES.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Badge
                  variant={
                    product.status === "active"
                      ? "success"
                      : product.status === "non_active"
                        ? "warning"
                        : "secondary"
                  }
                >
                  {formatProductStatus(product.status)}
                </Badge>
              )}
              <Badge
                variant={isOut ? "destructive" : isLow ? "warning" : "secondary"}
                className="tabular-nums"
              >
                {isOut
                  ? "Out of stock"
                  : isLow
                    ? `Low stock (${product.stock})`
                    : `${product.stock} in stock`}
              </Badge>
            </div>

            <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">
              {displayName}
            </h1>

            <p className="font-display text-2xl font-bold tabular-nums text-primary">
              {formatPriceCents(product.priceCents)}
            </p>
          </div>

          {/* Language Switcher Pills */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Globe className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Description
                </CardTitle>
                <div
                  role="tablist"
                  aria-label="Product description language"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {langTabs.map((tab, index) => {
                    const isSelected = activeLang === tab.key;
                    return (
                      <button
                        key={tab.key}
                        ref={(el) => {
                          if (el) {
                            tabRefs.current.set(tab.key, el);
                          } else {
                            tabRefs.current.delete(tab.key);
                          }
                        }}
                        id={`product-lang-tab-${tab.key}`}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-controls={`product-description-panel-${tab.key}`}
                        tabIndex={isSelected ? 0 : -1}
                        onClick={() => setActiveLang(tab.key)}
                        onKeyDown={(e) => handleLangKeyDown(e, index)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                id={activeTabPanelId}
                role="tabpanel"
                aria-labelledby={activeTabId}
                tabIndex={0}
                className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {displayDescription ? (
                  <FormattedDescription text={displayDescription} />
                ) : (
                  <p className="text-sm italic text-muted-foreground">
                    No description added yet.
                  </p>
                )}
              </div>

              {product.tags?.length ? (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                  <Tag className="mr-0.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  {product.tags.map((tag) => (
                    <Badge key={tag} variant="secondary">
                      {tag}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Metadata Card */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Catalogue metadata</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Gender</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {product.gender || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Materials</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {product.material || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Category</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {product.category || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">SKU</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {product.sku || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Storage provider</dt>
                  <dd className="mt-0.5 font-medium capitalize text-foreground">
                    {activeGalleryItem?.imageStorageProvider ??
                      product.imageStorageProvider ??
                      "None"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Images</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {galleryImages.length}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                    <UserIcon className="h-3 w-3" aria-hidden="true" />
                    Owner
                  </dt>
                  <dd className="mt-0.5 space-y-0.5">
                    <p className="font-medium text-foreground">
                      {product.ownerName || "Unknown"}
                    </p>
                    {product.ownerEmail ? (
                      <p className="text-xs text-muted-foreground">{product.ownerEmail}</p>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                    Last updated
                  </dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {formatDateTime(product.updatedAt)}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Quick Translate Dialog */}
      <Dialog open={translateOpen} onOpenChange={setTranslateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Translate product</DialogTitle>
            <DialogDescription>
              Localize &ldquo;{product.name}&rdquo; into English, Gujarati, Hindi, Spanish, or French.
            </DialogDescription>
          </DialogHeader>
          <TranslateTab
            productId={productId}
            productName={product.name}
            description={product.description}
            translations={product.translations ?? []}
            readOnly={!canManage}
            onTranslationsUpdated={(next, updatedProduct) => {
              if (updatedProduct) {
                setProduct(updatedProduct);
              } else {
                setProduct((prev) => (prev ? { ...prev, translations: next } : prev));
              }
              if (
                activeLang !== "original" &&
                !next.some((tr) => tr.languageCode === activeLang)
              ) {
                setActiveLang("original");
              }
            }}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete product?"
        description={`This will permanently delete "${product.name}" and its saved translations.`}
        confirmLabel="Delete product"
        isLoading={isDeleting}
        onConfirm={handleDelete}
      />

      {isDeleting ? (
        <div className="sr-only" aria-live="polite">
          <Loader2 className="h-4 w-4" /> Deleting product
        </div>
      ) : null}
    </div>
  );
}
