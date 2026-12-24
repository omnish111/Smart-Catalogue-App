"use client";

import * as React from "react";
import {
  Check,
  ImagePlus,
  Loader2,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { BeforeAfterSlider } from "@/components/before-after-slider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { integrationsApi, productsApi } from "@/lib/api";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ENHANCE_PRESETS,
  MAX_IMAGE_BYTES,
  MAX_PRODUCT_IMAGES,
  SELECT_NONE_VALUE,
} from "@/lib/constants";
import { notify } from "@/lib/notify";
import type { EnhancePreset, ProductImageItem, StorageProvider } from "@/lib/types";
import { isSvgSampleUrl, resolveImageUrl } from "@/lib/utils";

interface ImageStudioTabProps {
  images: ProductImageItem[];
  productName: string;
  category: string;
  onImagesChange: React.Dispatch<React.SetStateAction<ProductImageItem[]>>;
}

function createImageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isAllowedImageFile(file: File): boolean {
  const hasValidExt = /\.(jpe?g|png)$/i.test(file.name);
  if (!hasValidExt) return false;
  if (!file.type) return true;
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type);
}

export function ImageStudioTab({
  images,
  productName,
  category,
  onImagesChange,
}: ImageStudioTabProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [selectedImageId, setSelectedImageId] = React.useState<string | null>(
    () => images.find((img) => img.isPrimary)?.id ?? images[0]?.id ?? null
  );
  const [preset, setPreset] = React.useState<string>(SELECT_NONE_VALUE);
  const [prompt, setPrompt] = React.useState("");

  const [isUploading, setIsUploading] = React.useState(false);
  const [isProcessing, setIsProcessing] = React.useState(false);

  // Staged AI result bound to a specific image ID waiting for Apply or Discard
  const [pendingResult, setPendingResult] = React.useState<{
    targetImageId: string;
    originalUrl: string | null;
    enhancedUrl: string;
    storageProvider: StorageProvider;
    storageKey: string | null;
    enhancedStorageKey: string | null;
    preset: string | null;
    model: string;
  } | null>(null);

  const activeImage = React.useMemo(() => {
    if (images.length === 0) return null;
    if (selectedImageId) {
      const match = images.find((img) => img.id === selectedImageId);
      if (match) return match;
    }
    return images.find((img) => img.isPrimary) ?? images[0] ?? null;
  }, [images, selectedImageId]);

  const imagesRef = React.useRef(images);
  React.useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);

    try {
      if (images.length + files.length > MAX_PRODUCT_IMAGES) {
        notify.error("Maximum 10 images allowed", {
          description: "You can upload up to 10 images per product.",
        });
        return;
      }

      const validFiles: File[] = [];
      for (const file of files) {
        if (!isAllowedImageFile(file)) {
          notify.error("Unsupported file format", {
            description: `"${file.name}" is not a JPG, JPEG, or PNG image.`,
          });
          continue;
        }
        if (file.size > MAX_IMAGE_BYTES) {
          notify.error("File too large", {
            description: `"${file.name}" exceeds the 10 MB size limit.`,
          });
          continue;
        }
        validFiles.push(file);
      }

      if (validFiles.length === 0) return;

      setIsUploading(true);
      const uploadedItems: ProductImageItem[] = [];
      let lastStorageProvider: StorageProvider = "local";

      for (const file of validFiles) {
        try {
          const uploaded = await productsApi.uploadImage(file);
          lastStorageProvider = uploaded.storageProvider;
          uploadedItems.push({
            id: createImageId(),
            imageUrl: uploaded.url,
            imageStorageKey: uploaded.storageKey,
            imageStorageProvider: uploaded.storageProvider,
            originalImageUrl: uploaded.url,
            originalImageStorageKey: uploaded.storageKey,
            originalImageStorageProvider: uploaded.storageProvider,
            imageIsEnhanced: false,
            imagePreset: null,
            imageModel: null,
            isPrimary: false,
          });
        } catch {
          // Notification shown in bottom-left toast by api.ts
        }
      }

      if (uploadedItems.length > 0) {
        const nextSelectedId =
          imagesRef.current.length < MAX_PRODUCT_IMAGES
            ? uploadedItems[0].id
            : null;

        onImagesChange((prev) => {
          const remainingSlots = Math.max(0, MAX_PRODUCT_IMAGES - prev.length);
          const toAppend = uploadedItems.slice(0, remainingSlots);
          if (toAppend.length === 0) return prev;
          const hasPrimary = prev.some((img) => img.isPrimary);
          const normalizedAppend = toAppend.map((item, idx) => ({
            ...item,
            isPrimary: !hasPrimary && idx === 0,
          }));
          return [...prev, ...normalizedAppend];
        });

        if (nextSelectedId) {
          setSelectedImageId(nextSelectedId);
          setPendingResult(null);
        }

        notify.success(
          uploadedItems.length === 1
            ? "Image uploaded"
            : `${uploadedItems.length} images uploaded`,
          {
            description: `Stored via ${lastStorageProvider === "imagekit" ? "ImageKit CDN" : "local storage"}.`,
          }
        );
      }
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleSelectImage = (id: string) => {
    if (isProcessing) return;
    if (pendingResult && pendingResult.targetImageId !== id) {
      setPendingResult(null);
    }
    setSelectedImageId(id);
  };

  const handleSetPrimary = (id: string) => {
    if (isProcessing) return;
    onImagesChange((prev) =>
      prev.map((img) => ({
        ...img,
        isPrimary: img.id === id,
      }))
    );
    notify.success("Primary image updated");
  };

  const handleDeleteImage = (id: string) => {
    if (isProcessing) return;
    const remaining = images.filter((img) => img.id !== id);
    onImagesChange((prev) => {
      const next = prev.filter((img) => img.id !== id);
      if (next.length > 0 && !next.some((img) => img.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
    if (selectedImageId === id) {
      setSelectedImageId(
        remaining.find((img) => img.isPrimary)?.id ?? remaining[0]?.id ?? null
      );
    }
    if (pendingResult?.targetImageId === id) {
      setPendingResult(null);
    }
    notify.success("Image deleted", {
      description: "Save the product to persist this change.",
    });
  };

  const handleEnhance = async () => {
    if (images.length === 0 || !activeImage) {
      notify.warning("Please upload image");
      return;
    }

    const targetImageId = activeImage.id;
    const sourceUrl = activeImage.originalImageUrl || activeImage.imageUrl || null;

    if (!sourceUrl) {
      notify.warning("Please upload image");
      return;
    }

    if (isSvgSampleUrl(sourceUrl)) {
      notify.warning("Raster photo required", {
        description:
          "SVG sample illustrations cannot be enhanced. Upload a JPG or PNG photo.",
      });
      return;
    }

    const selectedPreset =
      preset === SELECT_NONE_VALUE ? null : (preset as EnhancePreset);

    setIsProcessing(true);
    try {
      const res = await integrationsApi.enhanceImageJson({
        mode: "enhance",
        imageUrl: sourceUrl,
        preset: selectedPreset,
        prompt: prompt.trim() || undefined,
        productName: productName.trim() || undefined,
        category: category.trim() || undefined,
      });

      if (!imagesRef.current.some((img) => img.id === targetImageId)) {
        return;
      }

      setPendingResult({
        targetImageId,
        originalUrl: res.originalUrl ?? sourceUrl,
        enhancedUrl: res.enhancedUrl,
        storageProvider: res.storageProvider,
        storageKey: res.storageKey ?? activeImage.originalImageStorageKey ?? null,
        enhancedStorageKey: res.enhancedStorageKey ?? null,
        preset: res.preset ?? selectedPreset,
        model: res.model,
      });
      notify.success("Image enhanced", {
        description: "Review the Before / After slider, then apply to this image.",
      });
    } catch {
      // Notification shown in bottom-left toast by api.ts
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyPending = () => {
    if (!pendingResult) return;
    const staged = pendingResult;
    onImagesChange((prev) =>
      prev.map((img) => {
        if (img.id !== staged.targetImageId) return img;
        return {
          ...img,
          imageUrl: staged.enhancedUrl,
          imageStorageKey: staged.enhancedStorageKey || staged.storageKey,
          imageStorageProvider: staged.storageProvider,
          originalImageUrl:
            staged.originalUrl ?? img.originalImageUrl ?? staged.enhancedUrl,
          originalImageStorageKey:
            staged.storageKey ?? img.originalImageStorageKey ?? null,
          originalImageStorageProvider:
            img.originalImageStorageProvider ?? staged.storageProvider,
          imageIsEnhanced: true,
          imagePreset: staged.preset,
          imageModel: staged.model,
        };
      })
    );
    setPendingResult(null);
    notify.success("Enhanced image applied", {
      description: "Save the product to persist this image.",
    });
  };

  const handleRevertToOriginal = () => {
    if (pendingResult) {
      setPendingResult(null);
      notify.success("Reverted preview");
      return;
    }
    if (!activeImage || !activeImage.originalImageUrl) return;
    const targetId = activeImage.id;
    onImagesChange((prev) =>
      prev.map((img) => {
        if (img.id !== targetId || !img.originalImageUrl) return img;
        return {
          ...img,
          imageUrl: img.originalImageUrl,
          imageStorageKey: img.originalImageStorageKey,
          imageStorageProvider: img.originalImageStorageProvider,
          imageIsEnhanced: false,
          imagePreset: null,
          imageModel: null,
        };
      })
    );
    notify.success("Reverted to original image");
  };

  const activePending =
    pendingResult && activeImage && pendingResult.targetImageId === activeImage.id
      ? pendingResult
      : null;

  const activeBefore = activePending
    ? activePending.originalUrl
    : activeImage?.originalImageUrl ?? null;
  const activeAfter = activePending
    ? activePending.enhancedUrl
    : activeImage?.imageUrl ?? null;
  const showSlider = Boolean(
    activeBefore && activeAfter && activeBefore !== activeAfter
  );
  const previewSingleUrl = activePending?.enhancedUrl
    ? resolveImageUrl(activePending.enhancedUrl)
    : resolveImageUrl(activeImage?.imageUrl);

  const selectedPresetInfo =
    preset === SELECT_NONE_VALUE
      ? null
      : ENHANCE_PRESETS.find((p) => p.value === preset) ?? null;

  return (
    <div className="space-y-5">
      {/* Preview Canvas */}
      <div className="space-y-3">
        {showSlider && activeBefore && activeAfter ? (
          <BeforeAfterSlider
            beforeUrl={activeBefore}
            afterUrl={activeAfter}
            beforeLabel="Original"
            afterLabel="AI Enhanced"
            alt={productName || "Product image"}
          />
        ) : previewSingleUrl ? (
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-muted">
            <img
              src={previewSingleUrl}
              alt={productName || "Product preview"}
              className="h-full w-full bg-muted/60 object-contain"
            />
            {activePending || activeImage?.imageIsEnhanced ? (
              <Badge variant="studio" className="absolute right-3 top-3 shadow-xs">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {activePending ? "Preview (not applied)" : "AI enhanced"}
              </Badge>
            ) : null}
            {activeImage?.isPrimary ? (
              <Badge variant="secondary" className="absolute left-3 top-3 shadow-xs">
                <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                Primary
              </Badge>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading || isProcessing}
            className="flex aspect-[4/3] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/40 px-4 text-center text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/70 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ImagePlus className="h-8 w-8 opacity-70" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">
              Upload product photos
            </span>
            <span className="text-xs">
              JPG, JPEG, or PNG up to 10 MB each (up to 10 images)
            </span>
          </button>
        )}

        {/* Apply / Revert / Meta bar */}
        {activePending ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-800/70 dark:bg-teal-950/40">
            <span className="mr-auto text-xs font-medium text-teal-900 dark:text-teal-100">
              AI enhancement ready to apply
            </span>
            <Button variant="outline" size="sm" onClick={handleRevertToOriginal}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Discard
            </Button>
            <Button variant="studio" size="sm" onClick={handleApplyPending}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Apply image
            </Button>
          </div>
        ) : activeImage ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {activeImage.imageIsEnhanced ? (
                <Badge variant="studio">Enhanced</Badge>
              ) : null}
              {activeImage.isPrimary ? (
                <Badge variant="indigo">Primary</Badge>
              ) : null}
              {activeImage.imagePreset ? (
                <Badge variant="studio">
                  {activeImage.imagePreset.replace(/_/g, " ")}
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {!activeImage.isPrimary ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSetPrimary(activeImage.id)}
                  disabled={isProcessing}
                >
                  <Star className="h-3.5 w-3.5" aria-hidden="true" />
                  Set primary
                </Button>
              ) : null}
              {activeImage.imageIsEnhanced &&
              activeImage.originalImageUrl &&
              activeImage.originalImageUrl !== activeImage.imageUrl ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRevertToOriginal}
                  disabled={isProcessing}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Revert to original
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleDeleteImage(activeImage.id)}
                disabled={isProcessing}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Gallery Thumbnail Strip */}
      {images.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Select an image to enhance one at a time ({images.length} /{" "}
              {MAX_PRODUCT_IMAGES})
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {images.map((img, idx) => {
              const isSelected = activeImage?.id === img.id;
              const thumbUrl = resolveImageUrl(img.imageUrl);
              return (
                <div
                  key={img.id}
                  className={`group relative overflow-hidden rounded-lg border transition-colors ${
                    isSelected
                      ? "border-primary ring-2 ring-primary/30"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectImage(img.id)}
                    disabled={isProcessing}
                    aria-label={`Select image ${idx + 1}${img.isPrimary ? " (Primary)" : ""}`}
                    aria-pressed={isSelected}
                    className="block aspect-square w-full cursor-pointer bg-muted disabled:cursor-not-allowed"
                  >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={`${productName || "Product"} ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </button>

                  <div className="pointer-events-none absolute bottom-1 left-1 right-1 flex flex-wrap items-center gap-1">
                    {img.imageIsEnhanced ? (
                      <span
                        title="AI enhanced"
                        className="inline-flex items-center gap-0.5 rounded bg-teal-600/95 px-1.5 py-0.5 text-[10px] font-medium text-white shadow-xs"
                      >
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        Enhanced
                      </span>
                    ) : null}
                    {img.isPrimary ? (
                      <span className="rounded bg-indigo-600/95 px-1.5 py-0.5 text-[10px] font-medium text-white shadow-xs">
                        Primary
                      </span>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteImage(img.id);
                    }}
                    disabled={isProcessing}
                    aria-label={`Delete image ${idx + 1}`}
                    title={`Delete image ${idx + 1}`}
                    className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-slate-950/75 text-white transition-colors hover:bg-destructive disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Upload & Enhance Controls */}
      <div className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          className="sr-only"
          onChange={(e) => void handleFileSelected(e)}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={
              isUploading || isProcessing || images.length >= MAX_PRODUCT_IMAGES
            }
          >
            {isUploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
            {isUploading ? "Uploading..." : "Upload images"}
          </Button>
          <span className="text-xs text-muted-foreground">
            .jpg, .jpeg, .png · max 10 MB · {images.length}/{MAX_PRODUCT_IMAGES}
          </span>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="enhance-preset">Enhancement preset</Label>
          <Select value={preset} onValueChange={setPreset}>
            <SelectTrigger id="enhance-preset">
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_NONE_VALUE}>Select</SelectItem>
              {ENHANCE_PRESETS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  <span className="font-medium">{item.label}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {selectedPresetInfo
              ? selectedPresetInfo.description
              : "Optional — keep Select for natural studio enhancement, or choose a preset."}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="enhance-prompt">Optional art direction</Label>
          <Textarea
            id="enhance-prompt"
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!isProcessing && !isUploading) {
                  void handleEnhance();
                }
              }
            }}
            placeholder="E.g. soft morning sunlight on warm linen backdrop (Enter to enhance, Shift+Enter for new line)"
          />
        </div>

        <Button
          type="button"
          variant="studio"
          className="w-full"
          onClick={() => void handleEnhance()}
          disabled={isProcessing || isUploading}
        >
          {isProcessing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          )}
          {isProcessing ? "Enhancing image..." : "Enhance image"}
        </Button>
      </div>
    </div>
  );
}
