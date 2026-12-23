"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import {
  ArrowLeft,
  Image as ImageIcon,
  Languages,
  Loader2,
  Save,
  Sparkles,
} from "lucide-react";
import { AiCopyTab } from "@/components/studio/ai-copy-tab";
import { ImageStudioTab } from "@/components/studio/image-studio-tab";
import { TranslateTab } from "@/components/studio/translate-tab";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { productsApi, type ProductWritePayload } from "@/lib/api";
import { PRODUCT_STATUSES } from "@/lib/constants";
import { notify } from "@/lib/notify";
import { productFormSchema, type ProductFormValues } from "@/lib/schemas";
import type {
  Product,
  ProductImageDraft,
  ProductStatus,
  ProductTranslation,
} from "@/lib/types";
import {
  emptyProductImageDraft,
  formatCurrencyPreview,
  getEntityId,
  parsePriceToCents,
  priceCentsToInputString,
} from "@/lib/utils";

interface ProductEditorProps {
  mode: "create" | "edit";
  initialProduct?: Product;
}

function parseTagsString(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const piece of raw.split(",")) {
    const trimmed = piece.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

export function ProductEditor({ mode, initialProduct }: ProductEditorProps) {
  const router = useRouter();
  const productId = mode === "edit" ? getEntityId(initialProduct) : undefined;

  const [image, setImage] = React.useState<ProductImageDraft>(() =>
    initialProduct
      ? {
          imageUrl: initialProduct.imageUrl ?? null,
          imageStorageKey: initialProduct.imageStorageKey ?? null,
          imageStorageProvider: initialProduct.imageStorageProvider ?? null,
          originalImageUrl: initialProduct.originalImageUrl ?? null,
          originalImageStorageKey: initialProduct.originalImageStorageKey ?? null,
          originalImageStorageProvider:
            initialProduct.originalImageStorageProvider ?? null,
          imageIsEnhanced: Boolean(initialProduct.imageIsEnhanced),
          imagePreset: initialProduct.imagePreset ?? null,
          imageModel: initialProduct.imageModel ?? null,
        }
      : emptyProductImageDraft()
  );
  const [translations, setTranslations] = React.useState<ProductTranslation[]>(
    initialProduct?.translations ?? []
  );
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: initialProduct?.name ?? "",
      sku: initialProduct?.sku ?? "",
      category: initialProduct?.category ?? "",
      price: initialProduct ? priceCentsToInputString(initialProduct.priceCents) : "",
      stock: initialProduct ? String(initialProduct.stock) : "0",
      status: initialProduct?.status ?? "active",
      tagsInput: initialProduct?.tags?.join(", ") ?? "",
      description: initialProduct?.description ?? "",
    },
  });

  const watchedName = useWatch({ control: form.control, name: "name" }) ?? "";
  const watchedCategory = useWatch({ control: form.control, name: "category" }) ?? "";
  const watchedPrice = useWatch({ control: form.control, name: "price" }) ?? "";
  const watchedStatus = useWatch({ control: form.control, name: "status" }) ?? "active";
  const watchedTagsInput = useWatch({ control: form.control, name: "tagsInput" }) ?? "";
  const watchedDescription =
    useWatch({ control: form.control, name: "description" }) ?? "";

  const pricePreview = formatCurrencyPreview(watchedPrice);
  const currentTags = React.useMemo(
    () => parseTagsString(watchedTagsInput),
    [watchedTagsInput]
  );

  const handleApplyDescription = (text: string, applyMode: "replace" | "append") => {
    const next =
      applyMode === "append" && watchedDescription.trim()
        ? `${watchedDescription.trim()}\n\n${text.trim()}`
        : text.trim();
    form.setValue("description", next, { shouldDirty: true, shouldValidate: true });
  };

  const handleAddTag = (tag: string) => {
    const cleaned = tag.trim();
    if (!cleaned) return;
    const existing = parseTagsString(form.getValues("tagsInput"));
    if (existing.some((t) => t.toLowerCase() === cleaned.toLowerCase())) return;
    form.setValue("tagsInput", [...existing, cleaned].join(", "), {
      shouldDirty: true,
    });
  };

  const onSubmit = async (values: ProductFormValues) => {
    setSubmitError(null);
    const priceCents = parsePriceToCents(values.price);
    if (priceCents === null) {
      form.setError("price", {
        message: "Enter a valid non-negative price with up to 2 decimals.",
      });
      return;
    }

    const stock = Number.parseInt(values.stock, 10);
    if (!Number.isSafeInteger(stock) || stock < 0) {
      form.setError("stock", { message: "Stock must be a non-negative whole number." });
      return;
    }

    const payload: ProductWritePayload = {
      name: values.name.trim(),
      sku: values.sku.trim() ? values.sku.trim() : null,
      category: values.category.trim(),
      description: values.description.trim(),
      priceCents,
      stock,
      status: values.status,
      tags: parseTagsString(values.tagsInput),
      imageUrl: image.imageUrl,
      imageStorageKey: image.imageStorageKey,
      imageStorageProvider: image.imageStorageProvider,
      originalImageUrl: image.originalImageUrl,
      originalImageStorageKey: image.originalImageStorageKey,
      originalImageStorageProvider: image.originalImageStorageProvider,
      imageIsEnhanced: Boolean(image.imageIsEnhanced),
      imagePreset: image.imagePreset,
      imageModel: image.imageModel,
    };

    setIsSubmitting(true);
    try {
      if (mode === "create") {
        const res = await productsApi.create(payload);
        const createdId = getEntityId(res.product);

        // Persist any queued translations created inside the Translate tab before saving
        if (translations.length > 0 && createdId) {
          for (const tr of translations) {
            try {
              await productsApi.saveTranslation(createdId, {
                languageCode: tr.languageCode,
                name: tr.name,
                description: tr.description,
              });
            } catch {
              notify.warning("Translation skipped", {
                description: `Could not save ${tr.languageCode.toUpperCase()} translation automatically.`,
              });
            }
          }
        }

        notify.success("Product created", {
          description: `"${res.product.name}" has been added to the catalogue.`,
        });
        router.push(`/products/${createdId}`);
      } else if (productId) {
        const res = await productsApi.update(productId, payload);
        notify.success("Product saved", {
          description: `Changes to "${res.product.name}" are live.`,
        });
        router.push(`/products/${productId}`);
      }
    } catch (err: unknown) {
      const apiErr = err as { message?: string; fieldErrors?: Record<string, string | string[]> };
      setSubmitError(apiErr?.message || "Failed to save product.");
      if (apiErr?.fieldErrors) {
        for (const [key, val] of Object.entries(apiErr.fieldErrors)) {
          const msg = Array.isArray(val) ? val[0] : val;
          if (typeof msg === "string" && key in form.getValues()) {
            form.setError(key as keyof ProductFormValues, { message: msg });
          }
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const { errors } = form.formState;

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            href={mode === "edit" && productId ? `/products/${productId}` : "/products"}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {mode === "edit" ? "Back to product" : "Back to catalogue"}
          </Link>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
            {mode === "edit" ? `Edit ${initialProduct?.name ?? "product"}` : "Create product"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Update catalogue details on the left and enhance imagery, copy, or translations on the right.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link href={mode === "edit" && productId ? `/products/${productId}` : "/products"}>
              Cancel
            </Link>
          </Button>
          <Button
            onClick={form.handleSubmit(onSubmit)}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {mode === "edit" ? "Save changes" : "Create product"}
          </Button>
        </div>
      </div>

      {submitError ? <Alert variant="error">{submitError}</Alert> : null}

      {/* Split Layout */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left: Product Form */}
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
          className="space-y-6 xl:col-span-6"
        >
          <Card>
            <CardHeader>
              <CardTitle>Product details</CardTitle>
              <CardDescription>
                Core identity, pricing, inventory, and storefront description.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="name">Product name</Label>
                <Input
                  id="name"
                  placeholder="E.g. Ceramic Pour-Over Dripper"
                  aria-invalid={Boolean(errors.name)}
                  {...form.register("name")}
                />
                {errors.name ? (
                  <p className="text-xs text-destructive">{errors.name.message}</p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sku">
                    SKU <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id="sku"
                    placeholder="E.g. CER-DRP-01"
                    aria-invalid={Boolean(errors.sku)}
                    {...form.register("sku")}
                  />
                  {errors.sku ? (
                    <p className="text-xs text-destructive">{errors.sku.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="category">Category</Label>
                  <Input
                    id="category"
                    placeholder="E.g. Kitchenware"
                    aria-invalid={Boolean(errors.category)}
                    {...form.register("category")}
                  />
                  {errors.category ? (
                    <p className="text-xs text-destructive">{errors.category.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="price">Price (USD)</Label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                      $
                    </span>
                    <Input
                      id="price"
                      inputMode="decimal"
                      placeholder="48.00"
                      className="pl-7 tabular-nums"
                      aria-invalid={Boolean(errors.price)}
                      {...form.register("price")}
                    />
                  </div>
                  {errors.price ? (
                    <p className="text-xs text-destructive">{errors.price.message}</p>
                  ) : pricePreview ? (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Stored as {pricePreview} ({parsePriceToCents(watchedPrice)}¢)
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="stock">Stock</Label>
                  <Input
                    id="stock"
                    inputMode="numeric"
                    placeholder="25"
                    className="tabular-nums"
                    aria-invalid={Boolean(errors.stock)}
                    {...form.register("stock")}
                  />
                  {errors.stock ? (
                    <p className="text-xs text-destructive">{errors.stock.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="status">Status</Label>
                  <Select
                    value={watchedStatus}
                    onValueChange={(v) =>
                      form.setValue("status", v as ProductStatus, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="status">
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
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tagsInput">Tags (comma-separated)</Label>
                <Input
                  id="tagsInput"
                  placeholder="ceramic, handmade, coffee, minimalist"
                  aria-invalid={Boolean(errors.tagsInput)}
                  {...form.register("tagsInput")}
                />
                {errors.tagsInput ? (
                  <p className="text-xs text-destructive">{errors.tagsInput.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="description">Description</Label>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {watchedDescription.length} / 5000
                  </span>
                </div>
                <Textarea
                  id="description"
                  rows={7}
                  placeholder="Write a clear, factual description or use the AI Copy tab to draft one."
                  aria-invalid={Boolean(errors.description)}
                  {...form.register("description")}
                />
                {errors.description ? (
                  <p className="text-xs text-destructive">{errors.description.message}</p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-end gap-2 xl:hidden">
            <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              {mode === "edit" ? "Save changes" : "Create product"}
            </Button>
          </div>
        </form>

        {/* Right: Media & AI Studio */}
        <div className="xl:col-span-6">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle>Media & AI studio</CardTitle>
              <CardDescription>
                Enhance photography, draft product copy, and localize into 5 supported languages.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="image" className="w-full">
                <TabsList aria-label="Media and AI studio tools">
                  <TabsTrigger value="image">
                    <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    <span className="truncate">Image studio</span>
                  </TabsTrigger>
                  <TabsTrigger value="copy">
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span className="truncate">AI copy</span>
                  </TabsTrigger>
                  <TabsTrigger value="translate">
                    <Languages className="h-4 w-4" aria-hidden="true" />
                    <span className="truncate">
                      Translate{translations.length ? ` (${translations.length})` : ""}
                    </span>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="image">
                  <ImageStudioTab
                    currentImage={image}
                    productName={watchedName}
                    category={watchedCategory}
                    onImageChange={setImage}
                  />
                </TabsContent>

                <TabsContent value="copy">
                  <AiCopyTab
                    productName={watchedName}
                    category={watchedCategory}
                    currentDescription={watchedDescription}
                    currentTags={currentTags}
                    onApplyDescription={handleApplyDescription}
                    onAddTag={handleAddTag}
                  />
                </TabsContent>

                <TabsContent value="translate">
                  <TranslateTab
                    productId={productId}
                    productName={watchedName}
                    description={watchedDescription}
                    translations={translations}
                    onTranslationsUpdated={(next) => setTranslations(next)}
                  />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
