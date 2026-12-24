"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  Globe,
  ImageIcon,
  LayoutGrid,
  List,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { ProductCard } from "@/components/product-card";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { productsApi, usersApi } from "@/lib/api";
import {
  LOW_STOCK_THRESHOLD,
  PRODUCT_SORT_OPTIONS,
  PRODUCT_STATUSES,
} from "@/lib/constants";
import { notify } from "@/lib/notify";
import type {
  Pagination,
  Product,
  ProductSort,
  ProductStats,
  ProductStatus,
  User,
} from "@/lib/types";
import {
  canManageProduct,
  formatNumber,
  formatPriceCents,
  formatProductStatus,
  getEntityId,
  getPrimaryProductImage,
  getProductGalleryImages,
  getProductImageMeta,
} from "@/lib/utils";

const ALL_VALUE = "__all__";

function ProductsPageInner() {
  const { user, isAdmin } = useAuth();
  const searchParams = useSearchParams();
  const isMine = searchParams.get("mine") === "true";
  const showManagementUI = isMine || isAdmin;
  const showAdminOwnerUI = isAdmin && !isMine;

  const [items, setItems] = React.useState<Product[]>([]);
  const [pagination, setPagination] = React.useState<Pagination>({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  });
  const [stats, setStats] = React.useState<ProductStats>({
    total: 0,
    active: 0,
    lowStock: 0,
    translated: 0,
  });
  const [categories, setCategories] = React.useState<string[]>([]);
  const [ownerOptions, setOwnerOptions] = React.useState<User[]>([]);

  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("");
  const [statusFilter, setStatusFilter] = React.useState<ProductStatus | "">("");
  const [ownerFilter, setOwnerFilter] = React.useState<string>("");
  const [sort, setSort] = React.useState<ProductSort>("newest");
  const [page, setPage] = React.useState(1);
  const [viewMode, setViewMode] = React.useState<"grid" | "table">("grid");

  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = React.useState<Product | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  // Debounce search input cleanly
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const [reloadTick, setReloadTick] = React.useState(0);

  const reloadProducts = () => {
    setIsLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  };

  React.useEffect(() => {
    let active = true;
    productsApi
      .categories(true)
      .then((res) => {
        if (!active) return;
        setCategories(res.categories ?? []);
      })
      .catch(() => {
        if (!active) return;
        setCategories([]);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  React.useEffect(() => {
    if (!showAdminOwnerUI) return;
    let active = true;
    usersApi
      .list({ page: 1, limit: 100 }, true)
      .then((res) => {
        if (!active) return;
        setOwnerOptions(res.items ?? []);
      })
      .catch(() => {
        if (!active) return;
        setOwnerOptions([]);
      });
    return () => {
      active = false;
    };
  }, [showAdminOwnerUI, reloadTick]);

  React.useEffect(() => {
    let active = true;
    productsApi
      .list(
        {
          search: debouncedSearch,
          category: categoryFilter,
          status: showManagementUI ? statusFilter : "",
          ownerId: showAdminOwnerUI ? ownerFilter : "",
          mine: isMine,
          sort,
          page,
          limit: 12,
        },
        true
      )
      .then((res) => {
        if (!active) return;
        setItems(res.items ?? []);
        setPagination(
          res.pagination ?? {
            page,
            limit: 12,
            total: res.items?.length ?? 0,
            totalPages: 1,
          }
        );
        setStats(
          res.stats ?? {
            total: res.pagination?.total ?? 0,
            active: 0,
            lowStock: 0,
            translated: 0,
          }
        );
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const apiErr = err as { message?: string };
        const msg = apiErr?.message || "Failed to load products.";
        setError(msg);
        notify.fromApiError(err, msg);
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    debouncedSearch,
    categoryFilter,
    statusFilter,
    ownerFilter,
    showManagementUI,
    showAdminOwnerUI,
    isMine,
    sort,
    page,
    reloadTick,
  ]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await productsApi.remove(getEntityId(deleteTarget));
      notify.success("Product deleted", {
        description: `"${deleteTarget.name}" has been removed.`,
      });
      setDeleteTarget(null);
      reloadProducts();
    } catch {
      // api.ts already triggers the semantic error toast
    } finally {
      setIsDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || categoryFilter || (showManagementUI && statusFilter) || (showAdminOwnerUI && ownerFilter)
  );

  const resetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setCategoryFilter("");
    setStatusFilter("");
    setOwnerFilter("");
    setSort("newest");
    setPage(1);
  };

  const kpis = [
    {
      label: "Total products",
      value: stats.total,
      icon: Package,
      iconClass: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300",
    },
    {
      label: "Active",
      value: stats.active,
      icon: CheckCircle2,
      iconClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300",
    },
    {
      label: "Low stock",
      value: stats.lowStock,
      icon: AlertTriangle,
      iconClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300",
    },
    {
      label: "Translated",
      value: stats.translated,
      icon: Globe,
      iconClass: "bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {isMine ? "My products" : "Product catalogue"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isMine
              ? "View and manage only the products created by your account."
              : "Manage SKUs, stock levels, AI-enhanced imagery, and localized descriptions."}
          </p>
        </div>
        <Button asChild size="default">
          <Link href="/products/new">
            <Plus className="h-4 w-4" aria-hidden="true" />
            New product
          </Link>
        </Button>
      </div>

      {/* KPI Strip */}
      <section aria-label="Catalogue summary" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardContent className="flex items-center justify-between gap-3 p-4 pt-4 sm:p-5 sm:pt-5">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-muted-foreground">
                    {kpi.label}
                  </p>
                  {isLoading ? (
                    <Skeleton className="mt-2 h-7 w-14" />
                  ) : (
                    <p className="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
                      {formatNumber(kpi.value)}
                    </p>
                  )}
                </div>
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${kpi.iconClass}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 pt-4 sm:p-4 sm:pt-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by product name, SKU, category, gender, material, or tag..."
              aria-label="Search products"
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={categoryFilter || ALL_VALUE}
              onValueChange={(val) => {
                setCategoryFilter(val === ALL_VALUE ? "" : val);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[160px]" aria-label="Filter by category">
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_VALUE}>All categories</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {showManagementUI ? (
              <Select
                value={statusFilter || ALL_VALUE}
                onValueChange={(val) => {
                  setStatusFilter(val === ALL_VALUE ? "" : (val as ProductStatus));
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-[144px]" aria-label="Filter by status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_VALUE}>All statuses</SelectItem>
                  {PRODUCT_STATUSES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}

            {showAdminOwnerUI ? (
              <Select
                value={ownerFilter || ALL_VALUE}
                onValueChange={(val) => {
                  setOwnerFilter(val === ALL_VALUE ? "" : val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-[180px]" aria-label="Filter by user">
                  <SelectValue placeholder="All users" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_VALUE}>All users</SelectItem>
                  {ownerOptions.map((owner) => (
                    <SelectItem key={owner.id} value={owner.id}>
                      {owner.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}

            <Select
              value={sort}
              onValueChange={(val) => {
                setSort(val as ProductSort);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[162px]" aria-label="Sort products">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_SORT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Grid / Table View Toggle */}
            <div
              role="group"
              aria-label="Catalogue layout"
              className="inline-flex h-10 items-center rounded-lg border border-input bg-muted/50 p-1"
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                aria-pressed={viewMode === "grid"}
                className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                aria-label="Table view"
                aria-pressed={viewMode === "table"}
                className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  viewMode === "table"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <List className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Retry action if catalogue load failed (error shown via bottom-left toast) */}
      {error && !isLoading ? (
        <div className="flex justify-center py-4">
          <Button variant="outline" size="sm" onClick={reloadProducts}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry loading catalogue
          </Button>
        </div>
      ) : null}

      {/* Loading State */}
      {isLoading ? (
        viewMode === "grid" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <Card key={idx} className="overflow-hidden">
                <Skeleton className="aspect-[4/3] w-full rounded-none" />
                <div className="space-y-3 p-4">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-10 w-full" />
                  <div className="flex gap-2 pt-2">
                    <Skeleton className="h-8 flex-1" />
                    <Skeleton className="h-8 flex-1" />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="overflow-hidden">
            <div className="space-y-3 p-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-4 py-2">
                  <Skeleton className="h-12 w-12 shrink-0 rounded-lg" />
                  <Skeleton className="h-5 flex-1" />
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-8 w-24" />
                </div>
              ))}
            </div>
          </Card>
        )
      ) : !error && items.length === 0 ? (
        /* Empty State */
        <EmptyState
          icon={Package}
          title={hasActiveFilters ? "No matching products" : "Your catalogue is empty"}
          description={
            hasActiveFilters
              ? "Try adjusting your search keywords, category, or status filter."
              : "Add your first product to start building your catalogue with AI imagery and translations."
          }
          action={
            <>
              {hasActiveFilters ? (
                <Button variant="outline" onClick={resetFilters}>
                  Clear filters
                </Button>
              ) : null}
              <Button asChild>
                <Link href="/products/new">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New product
                </Link>
              </Button>
            </>
          }
        />
      ) : viewMode === "grid" ? (
        /* Grid View */
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((product, index) => (
            <ProductCard
              key={getEntityId(product)}
              product={product}
              productNumber={(pagination.page - 1) * pagination.limit + index + 1}
              canManage={canManageProduct(user, product)}
              fromMine={isMine}
              showBadges={showManagementUI}
              showOwner={showAdminOwnerUI}
              onDelete={setDeleteTarget}
            />
          ))}
        </div>
      ) : (
        /* Table View */
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="w-12 px-4 py-3 text-right">#</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Gender</th>
                  <th className="px-4 py-3">Material</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  {showAdminOwnerUI ? <th className="px-4 py-3">Owner</th> : null}
                  {showManagementUI ? <th className="px-4 py-3">Status</th> : null}
                  <th className="px-4 py-3">Languages</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((product, index) => {
                  const id = getEntityId(product);
                  const productNumber = (pagination.page - 1) * pagination.limit + index + 1;
                  const galleryImages = getProductGalleryImages(product);
                  const primaryImage = getPrimaryProductImage(product);
                  const imageMeta = getProductImageMeta(primaryImage ?? product);
                  const manageable = canManageProduct(user, product);
                  const isOut = product.stock <= 0;
                  const isLow = product.stock > 0 && product.stock <= LOW_STOCK_THRESHOLD;

                  return (
                    <tr
                      key={id}
                      className="transition-colors hover:bg-muted/35"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-right text-xs font-medium tabular-nums text-muted-foreground">
                        {productNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
                            {imageMeta.displayUrl ? (
                              <img
                                src={imageMeta.displayUrl}
                                alt={product.name}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                <ImageIcon className="h-4 w-4 opacity-60" />
                              </div>
                            )}
                            {galleryImages.length > 1 ? (
                              <span className="absolute bottom-0.5 right-0.5 rounded bg-slate-950/80 px-1 text-[10px] font-medium text-white">
                                +{galleryImages.length - 1}
                              </span>
                            ) : null}
                          </div>
                          <div className="min-w-0">
                            <Link
                              href={`/products/${id}${isMine ? "?from=mine" : ""}`}
                              className="block max-w-[220px] truncate font-medium text-foreground hover:text-primary hover:underline"
                            >
                              {product.name}
                            </Link>
                            {showManagementUI && imageMeta.isEnhanced ? (
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-300">
                                <Sparkles className="h-3 w-3" aria-hidden="true" />
                                AI enhanced
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {product.sku || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-foreground">
                        {product.gender || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-foreground">
                        {product.material || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-foreground">
                        {product.category}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-foreground">
                        {formatPriceCents(product.priceCents)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <Badge
                          variant={isOut ? "destructive" : isLow ? "warning" : "secondary"}
                          className="tabular-nums"
                        >
                          {product.stock}
                        </Badge>
                      </td>
                      {showAdminOwnerUI ? (
                        <td className="px-4 py-3 text-xs">
                          <p className="whitespace-nowrap font-medium text-foreground">
                            {product.ownerName || "Deleted user"}
                          </p>
                          {product.ownerEmail ? (
                            <p className="whitespace-nowrap text-muted-foreground">
                              {product.ownerEmail}
                            </p>
                          ) : null}
                        </td>
                      ) : null}
                      {showManagementUI ? (
                        <td className="whitespace-nowrap px-4 py-3">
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
                        </td>
                      ) : null}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {product.translations?.length ? (
                            product.translations.map((tr) => (
                              <Badge
                                key={tr.languageCode}
                                variant="outline"
                                className="px-1.5 py-0 text-[11px] uppercase"
                              >
                                {tr.languageCode}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" size="icon-sm" asChild>
                            <Link href={`/products/${id}${isMine ? "?from=mine" : ""}`} aria-label={`View ${product.name}`}>
                              <Eye className="h-4 w-4" />
                            </Link>
                          </Button>
                          {manageable ? (
                            <>
                              <Button variant="ghost" size="icon-sm" asChild>
                                <Link
                                  href={`/products/${id}/edit${isMine ? "?from=mine" : ""}`}
                                  aria-label={`Edit ${product.name}`}
                                >
                                  <Edit3 className="h-4 w-4" />
                                </Link>
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => setDeleteTarget(product)}
                                aria-label={`Delete ${product.name}`}
                                className="text-muted-foreground hover:bg-red-50 hover:text-destructive dark:hover:bg-red-950/50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Pagination */}
      {!isLoading && !error && pagination.totalPages > 1 ? (
        <div className="flex flex-col items-center justify-between gap-3 pt-2 sm:flex-row">
          <p className="text-xs text-muted-foreground tabular-nums">
            Showing page <span className="font-medium text-foreground">{pagination.page}</span> of{" "}
            <span className="font-medium text-foreground">{pagination.totalPages}</span> (
            {formatNumber(pagination.total)} products)
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete product?"
        description={`This will permanently delete "${deleteTarget?.name ?? ""}" and its saved translations from the catalogue.`}
        confirmLabel="Delete product"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

export default function ProductsPage() {
  return (
    <React.Suspense fallback={<div className="min-h-[400px]" />}>
      <ProductsPageInner />
    </React.Suspense>
  );
}
