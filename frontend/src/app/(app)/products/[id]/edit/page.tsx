"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { ProductEditor } from "@/components/product-editor";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { productsApi } from "@/lib/api";
import { notify } from "@/lib/notify";
import type { Product } from "@/lib/types";

export default function EditProductPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const fromMine = searchParams.get("from") === "mine";
  const listHref = fromMine ? "/products?mine=true" : "/products";
  const listLabel = fromMine ? "Back to my products" : "Back to catalogue";
  const id = params?.id ?? "";
  const [product, setProduct] = React.useState<Product | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [reloadTick, setReloadTick] = React.useState(0);

  const retryLoad = () => {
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
      })
      .catch((err: unknown) => {
        if (!active) return;
        const apiErr = err as { message?: string };
        setError(apiErr?.message || "Could not load product for editing.");
        notify.fromApiError(err, "Could not load product.");
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, reloadTick]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <Skeleton className="h-[520px] w-full rounded-xl xl:col-span-6" />
          <Skeleton className="h-[520px] w-full rounded-xl xl:col-span-6" />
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
          <Button variant="outline" size="sm" onClick={retryLoad}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return <ProductEditor mode="edit" initialProduct={product} fromMine={fromMine} />;
}
