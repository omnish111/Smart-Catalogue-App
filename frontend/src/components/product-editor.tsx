"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { type FieldErrors, useForm, useWatch } from "react-hook-form";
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
import {
  CLOTHING_CATEGORIES,
  CUSTOM_OPTION_VALUE,
  GARMENT_MATERIALS,
  MAX_DESCRIPTION_LENGTH,
  PRODUCT_GENDERS,
  PRODUCT_STATUSES,
} from "@/lib/constants";
import { notify } from "@/lib/notify";
import { productFormSchema, type ProductFormValues } from "@/lib/schemas";
import type {
  Product,
  ProductGender,
  ProductImageItem,
  ProductStatus,
  ProductTranslation,
} from "@/lib/types";
import {
  getEntityId,
  getProductGalleryImages,
  parsePriceToCents,
  priceCentsToInputString,
} from "@/lib/utils";

interface ProductEditorProps {
  mode: "create" | "edit";
  initialProduct?: Product;
  fromMine?: boolean;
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

function isPresetValue(list: ReadonlyArray<string>, val: string | null | undefined): boolean {
  if (!val) return false;
  return list.includes(val);
}

export function ProductEditor({
  mode,
  initialProduct,
  fromMine = false,
}: ProductEditorProps) {
  const router = useRouter();
  const qs = fromMine ? "?from=mine" : "";
  const listHref = fromMine ? "/products?mine=true" : "/products";
  const listLabel = fromMine ? "Back to my products" : "Back to catalogue";
  const productId = mode === "edit" ? getEntityId(initialProduct) : undefined;

  const [images, setImages] = React.useState<ProductImageItem[]>(() =>
    getProductGalleryImages(initialProduct)
  );
  const [translations, setTranslations] = React.useState<ProductTranslation[]>(
    initialProduct?.translations ?? []
  );
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const [materialMode, setMaterialMode] = React.useState<"preset" | "custom">(() => {
    const initialMat = initialProduct?.material?.trim() ?? "";
    return initialMat && !isPresetValue(GARMENT_MATERIALS, initialMat)
      ? "custom"
      : "preset";
  });

  const [categoryMode, setCategoryMode] = React.useState<"preset" | "custom">(() => {
    const initialCat = initialProduct?.category?.trim() ?? "";
    return initialCat && !isPresetValue(CLOTHING_CATEGORIES, initialCat)
      ? "custom"
      : "preset";
  });

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: initialProduct?.name ?? "",
      sku: initialProduct?.sku ?? "",
      gender: initialProduct?.gender ?? "",
      material: initialProduct?.material ?? "",
      category: initialProduct?.category ?? "",
      price: initialProduct ? priceCentsToInputString(initialProduct.priceCents) : "",
      stock: initialProduct ? String(initialProduct.stock) : "0",
      status: initialProduct?.status ?? "active",
      tagsInput: initialProduct?.tags?.join(", ") ?? "",
      description: initialProduct?.description ?? "",
    },
  });

  const watchedName = useWatch({ control: form.control, name: "name" }) ?? "";
  const watchedGender = useWatch({ control: form.control, name: "gender" }) ?? "";
  const watchedMaterial = useWatch({ control: form.control, name: "material" }) ?? "";
  const watchedCategory = useWatch({ control: form.control, name: "category" }) ?? "";
  const watchedStatus = useWatch({ control: form.control, name: "status" }) ?? "active";
  const watchedTagsInput = useWatch({ control: form.control, name: "tagsInput" }) ?? "";
  const watchedDescription =
    useWatch({ control: form.control, name: "description" }) ?? "";

  const currentTags = React.useMemo(
    () => parseTagsString(watchedTagsInput),
    [watchedTagsInput]
  );

  const materialSelectValue =
    materialMode === "custom"
      ? CUSTOM_OPTION_VALUE
      : isPresetValue(GARMENT_MATERIALS, watchedMaterial)
        ? watchedMaterial
        : "";

  const categorySelectValue =
    categoryMode === "custom"
      ? CUSTOM_OPTION_VALUE
      : isPresetValue(CLOTHING_CATEGORIES, watchedCategory)
        ? watchedCategory
        : "";

  const handleApplyDescription = (text: string, applyMode: "replace" | "append") => {
    const combined =
      applyMode === "append" && watchedDescription.trim()
        ? `${watchedDescription.trim()}\n\n${text.trim()}`
        : text.trim();
    const clamped =
      combined.length > MAX_DESCRIPTION_LENGTH
        ? combined.slice(0, MAX_DESCRIPTION_LENGTH).trimEnd()
        : combined;
    form.setValue("description", clamped, {
      shouldDirty: true,
      shouldValidate: true,
    });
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

  const collectMissingRequiredFields = (values: ProductFormValues): string[] => {
    const missing: string[] = [];
    if (!values.name.trim()) missing.push("Product name");
    if (values.gender !== "Male" && values.gender !== "Female") missing.push("Gender");
    if (!values.material.trim()) missing.push("Material");
    if (!values.category.trim()) missing.push("Category");
    if (!values.price.trim()) missing.push("Price");
    if (!values.description.trim()) missing.push("Description");
    if (images.length === 0) missing.push("Image");
    return missing;
  };

  const onInvalid = (fieldErrors: FieldErrors<ProductFormValues>) => {
    const values = form.getValues();
    const missingFields = collectMissingRequiredFields(values);

    if (missingFields.length > 0) {
      notify.error("Required fields missing", {
        description: `Please complete: ${missingFields.join(", ")}`,
      });
      return;
    }

    const firstError = Object.values(fieldErrors).find(
      (err) => typeof err?.message === "string" && err.message.trim().length > 0
    );
    if (firstError?.message) {
      notify.error("Validation error", {
        description: firstError.message,
      });
    }
  };

  const onSubmit = async (values: ProductFormValues) => {
    if (images.length === 0) {
      notify.error("Required fields missing", {
        description: "Please complete: Image",
      });
      return;
    }

    const priceCents = parsePriceToCents(values.price);
    if (priceCents === null) {
      form.setError("price", {
        message: "Enter a valid non-negative INR price with up to 2 decimals.",
      });
      notify.error("Validation error", {
        description: "Enter a valid non-negative INR price with up to 2 decimals.",
      });
      return;
    }

    const stock = Number.parseInt(values.stock, 10);
    if (!Number.isSafeInteger(stock) || stock < 0) {
      form.setError("stock", { message: "Stock must be a non-negative whole number." });
      notify.error("Validation error", {
        description: "Stock must be a non-negative whole number.",
      });
      return;
    }

    const normalizedImages: ProductImageItem[] = images.map((img, idx) => ({
      ...img,
      isPrimary:
        images.some((item) => item.isPrimary) ? Boolean(img.isPrimary) : idx === 0,
    }));
    const primaryImage =
      normalizedImages.find((img) => img.isPrimary) ?? normalizedImages[0];

    const isCreate = mode === "create";
    const trimmedSku = values.sku.trim();

    const payload: ProductWritePayload = {
      name: values.name.trim(),
      sku: trimmedSku ? trimmedSku : isCreate ? undefined : null,
      gender: values.gender as ProductGender,
      material: values.material.trim(),
      category: values.category.trim(),
      description: values.description.trim(),
      priceCents,
      stock,
      status: values.status,
      tags: parseTagsString(values.tagsInput),
      images: normalizedImages,
      imageUrl: primaryImage?.imageUrl ?? (isCreate ? undefined : null),
      imageStorageKey:
        primaryImage?.imageStorageKey ?? (isCreate ? undefined : null),
      imageStorageProvider:
        primaryImage?.imageStorageProvider ?? (isCreate ? undefined : null),
      originalImageUrl:
        primaryImage?.originalImageUrl ?? (isCreate ? undefined : null),
      originalImageStorageKey:
        primaryImage?.originalImageStorageKey ?? (isCreate ? undefined : null),
      originalImageStorageProvider:
        primaryImage?.originalImageStorageProvider ??
        (isCreate ? undefined : null),
      imageIsEnhanced: Boolean(primaryImage?.imageIsEnhanced),
      imagePreset: primaryImage?.imagePreset ?? (isCreate ? undefined : null),
      imageModel: primaryImage?.imageModel ?? (isCreate ? undefined : null),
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
        router.push(`/products/${productId}${qs}`);
      }
    } catch (err: unknown) {
      const apiErr = err as { fieldErrors?: Record<string, string | string[]> };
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
            href={mode === "edit" && productId ? `/products/${productId}${qs}` : listHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {mode === "edit" ? "Back to product" : listLabel}
          </Link>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
            {mode === "edit" ? `Edit ${initialProduct?.name ?? "product"}` : "Create product"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Update garment details on the left and enhance photography, descriptions, or translations on the right.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link href={mode === "edit" && productId ? `/products/${productId}${qs}` : listHref}>
              Cancel
            </Link>
          </Button>
          <Button
            onClick={form.handleSubmit(onSubmit, onInvalid)}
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

      {/* Split Layout */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left: Product Form */}
        <form
          onSubmit={form.handleSubmit(onSubmit, onInvalid)}
          noValidate
          className="space-y-6 xl:col-span-6"
        >
          <Card>
            <CardHeader>
              <CardTitle>Product details</CardTitle>
              <CardDescription>
                Core identity, garment attributes, INR pricing, inventory, and storefront description.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="name">Product name</Label>
                <Input
                  id="name"
                  placeholder="E.g. Handloom Cotton Kurta"
                  aria-invalid={Boolean(errors.name)}
                  {...form.register("name")}
                />
                {errors.name ? (
                  <p className="text-xs text-destructive">{errors.name.message}</p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="gender">Gender</Label>
                  <Select
                    value={watchedGender}
                    onValueChange={(val) =>
                      form.setValue("gender", val, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger
                      id="gender"
                      aria-invalid={Boolean(errors.gender)}
                    >
                      <SelectValue placeholder="Select gender" />
                    </SelectTrigger>
                    <SelectContent>
                      {PRODUCT_GENDERS.map((g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.gender ? (
                    <p className="text-xs text-destructive">{errors.gender.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sku">
                    SKU <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id="sku"
                    placeholder="E.g. KRT-CTN-01"
                    aria-invalid={Boolean(errors.sku)}
                    {...form.register("sku")}
                  />
                  {errors.sku ? (
                    <p className="text-xs text-destructive">{errors.sku.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Materials dropdown + custom input */}
                <div className="space-y-1.5">
                  <Label htmlFor="material-select">Materials</Label>
                  <Select
                    value={materialSelectValue}
                    onValueChange={(val) => {
                      if (val === CUSTOM_OPTION_VALUE) {
                        setMaterialMode("custom");
                        if (isPresetValue(GARMENT_MATERIALS, watchedMaterial)) {
                          form.setValue("material", "", {
                            shouldDirty: true,
                            shouldValidate: false,
                          });
                        }
                      } else {
                        setMaterialMode("preset");
                        form.setValue("material", val, {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                      }
                    }}
                  >
                    <SelectTrigger
                      id="material-select"
                      aria-invalid={Boolean(errors.material)}
                    >
                      <SelectValue placeholder="Select material" />
                    </SelectTrigger>
                    <SelectContent>
                      {GARMENT_MATERIALS.map((mat) => (
                        <SelectItem key={mat} value={mat}>
                          {mat}
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_OPTION_VALUE}>Custom...</SelectItem>
                    </SelectContent>
                  </Select>
                  {materialMode === "custom" ? (
                    <Input
                      id="material-custom"
                      aria-label="Custom material"
                      placeholder="Enter custom material (e.g. Organic Hemp)"
                      aria-invalid={Boolean(errors.material)}
                      {...form.register("material")}
                    />
                  ) : null}
                  {errors.material ? (
                    <p className="text-xs text-destructive">{errors.material.message}</p>
                  ) : null}
                </div>

                {/* Category dropdown + custom input */}
                <div className="space-y-1.5">
                  <Label htmlFor="category-select">Category</Label>
                  <Select
                    value={categorySelectValue}
                    onValueChange={(val) => {
                      if (val === CUSTOM_OPTION_VALUE) {
                        setCategoryMode("custom");
                        if (isPresetValue(CLOTHING_CATEGORIES, watchedCategory)) {
                          form.setValue("category", "", {
                            shouldDirty: true,
                            shouldValidate: false,
                          });
                        }
                      } else {
                        setCategoryMode("preset");
                        form.setValue("category", val, {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                      }
                    }}
                  >
                    <SelectTrigger
                      id="category-select"
                      aria-invalid={Boolean(errors.category)}
                    >
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {CLOTHING_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {cat}
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_OPTION_VALUE}>Custom...</SelectItem>
                    </SelectContent>
                  </Select>
                  {categoryMode === "custom" ? (
                    <Input
                      id="category-custom"
                      aria-label="Custom category"
                      placeholder="Enter custom category (e.g. Winter Wear)"
                      aria-invalid={Boolean(errors.category)}
                      {...form.register("category")}
                    />
                  ) : null}
                  {errors.category ? (
                    <p className="text-xs text-destructive">{errors.category.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="price">Price (INR)</Label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                      ₹
                    </span>
                    <Input
                      id="price"
                      inputMode="decimal"
                      placeholder="1499.00"
                      className="pl-7 tabular-nums"
                      aria-invalid={Boolean(errors.price)}
                      {...form.register("price")}
                    />
                  </div>
                  {errors.price ? (
                    <p className="text-xs text-destructive">{errors.price.message}</p>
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
                  placeholder="cotton, handloom, kurta, ethnic"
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
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {watchedDescription.length} / {MAX_DESCRIPTION_LENGTH}
                  </span>
                </div>
                <Textarea
                  id="description"
                  rows={7}
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  placeholder="Write a clear, factual description or use the Create Description tab."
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
              <CardTitle>Media &amp; AI studio</CardTitle>
              <CardDescription>
                Upload up to 10 product photos, enhance them one at a time, generate English descriptions, and localize into 5 supported languages.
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
                    <span className="truncate">Create Description</span>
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
                    images={images}
                    productName={watchedName}
                    category={watchedCategory}
                    onImagesChange={setImages}
                  />
                </TabsContent>

                <TabsContent value="copy">
                  <AiCopyTab
                    productName={watchedName}
                    gender={watchedGender}
                    material={watchedMaterial}
                    category={watchedCategory}
                    images={images}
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
