"use client";

import * as React from "react";
import {
  Check,
  ImagePlus,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { BeforeAfterSlider } from "@/components/before-after-slider";
import { useHealth } from "@/components/providers/health-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { ENHANCE_PRESETS } from "@/lib/constants";
import { notify } from "@/lib/notify";
import type { EnhancePreset, ProductImageDraft, StorageProvider } from "@/lib/types";
import {
  emptyProductImageDraft,
  isSvgSampleUrl,
  resolveImageUrl,
} from "@/lib/utils";

interface ImageStudioTabProps {
  currentImage: ProductImageDraft;
  productName: string;
  category: string;
  onImageChange: (image: ProductImageDraft) => void;
}

export function ImageStudioTab({
  currentImage,
  productName,
  category,
  onImageChange,
}: ImageStudioTabProps) {
  const { health } = useHealth();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = React.useState<"enhance" | "generate">("enhance");
  const [urlInput, setUrlInput] = React.useState("");
  const [preset, setPreset] = React.useState<EnhancePreset>("studio_lighting");
  const [prompt, setPrompt] = React.useState("");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploadedFileImageUrl, setUploadedFileImageUrl] = React.useState<string | null>(
    null
  );

  const [isUploading, setIsUploading] = React.useState(false);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [inlineError, setInlineError] = React.useState<{
    severity: "error" | "warning";
    message: string;
  } | null>(null);

  // Staged AI result waiting for Apply or Discard
  const [pendingResult, setPendingResult] = React.useState<{
    originalUrl: string | null;
    enhancedUrl: string;
    storageProvider: StorageProvider;
    storageKey: string | null;
    enhancedStorageKey: string | null;
    preset: string;
    model: string;
    isGenerated: boolean;
  } | null>(null);

  const geminiImageConfigured = health?.integrations.geminiImage.configured ?? true;

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInlineError(null);

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      const msg = "Only JPEG, PNG, or WebP images are supported.";
      setInlineError({ severity: "error", message: msg });
      notify.error("Unsupported file format", { description: msg });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      const msg = "Image must be 5 MB or smaller.";
      setInlineError({ severity: "error", message: msg });
      notify.error("File too large", { description: msg });
      return;
    }

    setSelectedFile(file);
    setUploadedFileImageUrl(null);

    // Upload immediately so the user can save the product with it even without AI enhancement
    setIsUploading(true);
    try {
      const uploaded = await productsApi.uploadImage(file);
      onImageChange({
        imageUrl: uploaded.url,
        imageStorageKey: uploaded.storageKey,
        imageStorageProvider: uploaded.storageProvider,
        originalImageUrl: uploaded.url,
        originalImageStorageKey: uploaded.storageKey,
        originalImageStorageProvider: uploaded.storageProvider,
        imageIsEnhanced: false,
        imagePreset: null,
        imageModel: null,
      });
      setUploadedFileImageUrl(uploaded.url);
      setUrlInput("");
      setPendingResult(null);
      notify.success("Image uploaded", {
        description: `Stored via ${uploaded.storageProvider === "imagekit" ? "ImageKit CDN" : "local storage"}.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to upload product image.";
      setInlineError({ severity: "error", message: msg });
    } finally {
      setIsUploading(false);
    }
  };

  const handleUseUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      const msg = "Enter a valid http:// or https:// image URL.";
      setInlineError({ severity: "error", message: msg });
      notify.error(msg);
      return;
    }
    setInlineError(null);
    setSelectedFile(null);
    setUploadedFileImageUrl(null);
    setPendingResult(null);
    onImageChange({
      imageUrl: trimmed,
      imageStorageKey: null,
      imageStorageProvider: "external",
      originalImageUrl: trimmed,
      originalImageStorageKey: null,
      originalImageStorageProvider: "external",
      imageIsEnhanced: false,
      imagePreset: null,
      imageModel: null,
    });
    notify.success("Image URL attached");
  };

  const handleEnhance = async () => {
    setInlineError(null);
    const sourceUrl =
      urlInput.trim() ||
      currentImage.originalImageUrl ||
      currentImage.imageUrl ||
      null;

    // Warn cleanly if attempting to enhance a local SVG sample illustration
    if (!selectedFile && isSvgSampleUrl(sourceUrl)) {
      const msg =
        "SVG sample illustrations cannot be enhanced. Upload a JPEG, PNG, or WebP photo or switch to Generate from prompt.";
      setInlineError({ severity: "warning", message: msg });
      notify.warning("Raster photo required", { description: msg });
      return;
    }

    if (!selectedFile && !sourceUrl) {
      const msg = "Upload an image or paste an image URL first.";
      setInlineError({ severity: "warning", message: msg });
      notify.warning("Source image required", { description: msg });
      return;
    }

    // Avoid re-uploading selectedFile if it already matches the saved uploaded imageUrl
    const alreadyUploadedUrl =
      selectedFile &&
      uploadedFileImageUrl &&
      (currentImage.originalImageUrl === uploadedFileImageUrl ||
        currentImage.imageUrl === uploadedFileImageUrl)
        ? uploadedFileImageUrl
        : null;

    setIsProcessing(true);
    try {
      const res =
        selectedFile && !alreadyUploadedUrl
          ? await integrationsApi.enhanceImageFile({
              file: selectedFile,
              preset,
              prompt: prompt.trim() || undefined,
              productName: productName.trim() || undefined,
              category: category.trim() || undefined,
            })
          : await integrationsApi.enhanceImageJson({
              mode: "enhance",
              imageUrl: alreadyUploadedUrl || sourceUrl,
              preset,
              prompt: prompt.trim() || undefined,
              productName: productName.trim() || undefined,
              category: category.trim() || undefined,
            });

      setPendingResult({
        originalUrl: res.originalUrl ?? sourceUrl,
        enhancedUrl: res.enhancedUrl,
        storageProvider: res.storageProvider,
        storageKey: res.storageKey ?? currentImage.originalImageStorageKey ?? null,
        enhancedStorageKey: res.enhancedStorageKey ?? null,
        preset: res.preset,
        model: res.model,
        isGenerated: false,
      });
      notify.success("Image enhanced", {
        description: "Review the Before / After slider, then apply to your product.",
      });
    } catch (err: unknown) {
      const apiErr = err as { message?: string; severity?: string; status?: number };
      setInlineError({
        severity:
          apiErr?.severity === "warning" || apiErr?.status === 503 || apiErr?.status === 429
            ? "warning"
            : "error",
        message: apiErr?.message || "Image enhancement failed.",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleGenerate = async () => {
    setInlineError(null);
    const finalPrompt =
      prompt.trim() ||
      (productName.trim()
        ? `Editorial studio product photo of ${productName.trim()}${category.trim() ? `, ${category.trim()}` : ""}, clean lighting, sharp focus`
        : "");

    if (!finalPrompt) {
      const msg = "Enter a prompt or a product name to generate a studio image.";
      setInlineError({ severity: "warning", message: msg });
      notify.warning("Prompt required", { description: msg });
      return;
    }

    setIsProcessing(true);
    try {
      const res = await integrationsApi.enhanceImageJson({
        mode: "generate",
        preset,
        prompt: finalPrompt,
        productName: productName.trim() || undefined,
        category: category.trim() || undefined,
      });

      setPendingResult({
        originalUrl: res.originalUrl,
        enhancedUrl: res.enhancedUrl,
        storageProvider: res.storageProvider,
        storageKey: res.storageKey,
        enhancedStorageKey: res.enhancedStorageKey,
        preset: res.preset,
        model: res.model,
        isGenerated: true,
      });
      notify.success("Studio image generated", {
        description: "Apply the generated photo to attach it to this product.",
      });
    } catch (err: unknown) {
      const apiErr = err as { message?: string; severity?: string; status?: number };
      setInlineError({
        severity:
          apiErr?.severity === "warning" || apiErr?.status === 503 || apiErr?.status === 429
            ? "warning"
            : "error",
        message: apiErr?.message || "Image generation failed.",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyPending = () => {
    if (!pendingResult) return;
    const isGen = pendingResult.isGenerated;
    onImageChange({
      imageUrl: pendingResult.enhancedUrl,
      imageStorageKey: pendingResult.enhancedStorageKey || pendingResult.storageKey,
      imageStorageProvider: pendingResult.storageProvider,
      originalImageUrl: isGen
        ? pendingResult.enhancedUrl
        : pendingResult.originalUrl ?? currentImage.originalImageUrl ?? pendingResult.enhancedUrl,
      originalImageStorageKey: isGen
        ? pendingResult.enhancedStorageKey || pendingResult.storageKey
        : pendingResult.storageKey ?? currentImage.originalImageStorageKey ?? null,
      originalImageStorageProvider: isGen
        ? pendingResult.storageProvider
        : currentImage.originalImageStorageProvider ?? pendingResult.storageProvider,
      imageIsEnhanced: true,
      imagePreset: pendingResult.preset,
      imageModel: pendingResult.model,
    });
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
    if (currentImage.originalImageUrl) {
      onImageChange({
        imageUrl: currentImage.originalImageUrl,
        imageStorageKey: currentImage.originalImageStorageKey,
        imageStorageProvider: currentImage.originalImageStorageProvider,
        originalImageUrl: currentImage.originalImageUrl,
        originalImageStorageKey: currentImage.originalImageStorageKey,
        originalImageStorageProvider: currentImage.originalImageStorageProvider,
        imageIsEnhanced: false,
        imagePreset: null,
        imageModel: null,
      });
      notify.success("Reverted to original image");
    }
  };

  const handleClearImage = () => {
    setPendingResult(null);
    setSelectedFile(null);
    setUploadedFileImageUrl(null);
    setUrlInput("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    onImageChange(emptyProductImageDraft());
    notify.success("Image removed", {
      description: "Save the product to persist this change.",
    });
  };

  const activeBefore = pendingResult
    ? pendingResult.originalUrl
    : currentImage.originalImageUrl;
  const activeAfter = pendingResult ? pendingResult.enhancedUrl : currentImage.imageUrl;
  const showSlider =
    Boolean(activeBefore && activeAfter && activeBefore !== activeAfter) &&
    !pendingResult?.isGenerated;
  const previewSingleUrl = pendingResult?.enhancedUrl
    ? resolveImageUrl(pendingResult.enhancedUrl)
    : resolveImageUrl(currentImage.imageUrl);
  const hasAnyImage = Boolean(currentImage.imageUrl);

  return (
    <div className="space-y-5">
      {!geminiImageConfigured ? (
        <Alert variant="warning" title="Gemini Image API not configured">
          Direct file uploads and URLs still work normally. Add{" "}
          <code className="rounded bg-amber-200/60 px-1 py-0.5 text-xs dark:bg-amber-900/60">
            GEMINI_API_KEY
          </code>{" "}
          on the backend to enable AI enhancement and generation.
        </Alert>
      ) : null}

      {inlineError ? (
        <Alert variant={inlineError.severity}>{inlineError.message}</Alert>
      ) : null}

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
              className="h-full w-full object-contain bg-muted/60"
            />
            {pendingResult || currentImage.imageIsEnhanced ? (
              <Badge variant="studio" className="absolute right-3 top-3 shadow-xs">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {pendingResult ? "Preview (not applied)" : "AI enhanced"}
              </Badge>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/40 px-4 text-center text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/70 cursor-pointer"
          >
            <ImagePlus className="h-8 w-8 opacity-70" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">
              Upload a product photo
            </span>
            <span className="text-xs">
              JPEG, PNG, or WebP up to 5 MB — or generate one with Gemini below
            </span>
          </button>
        )}

        {/* Apply / Revert / Remove bar */}
        {pendingResult ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-800/70 dark:bg-teal-950/40">
            <span className="mr-auto text-xs font-medium text-teal-900 dark:text-teal-100">
              {pendingResult.isGenerated
                ? "New studio photo ready"
                : "AI enhancement ready to apply"}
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
        ) : hasAnyImage ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {currentImage.imageStorageProvider ? (
                <Badge variant="outline" className="capitalize">
                  {currentImage.imageStorageProvider}
                </Badge>
              ) : null}
              {currentImage.imagePreset ? (
                <Badge variant="studio">
                  {currentImage.imagePreset.replace(/_/g, " ")}
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {currentImage.imageIsEnhanced &&
              currentImage.originalImageUrl &&
              currentImage.originalImageUrl !== currentImage.imageUrl ? (
                <Button variant="outline" size="sm" onClick={handleRevertToOriginal}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Revert to original
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearImage}
                className="text-muted-foreground hover:text-destructive"
              >
                Remove
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 p-1">
        <button
          type="button"
          onClick={() => setMode("enhance")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
            mode === "enhance"
              ? "bg-card text-foreground shadow-2xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Upload & enhance
        </button>
        <button
          type="button"
          onClick={() => setMode("generate")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
            mode === "generate"
              ? "bg-card text-foreground shadow-2xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
          Generate from prompt
        </button>
      </div>

      {mode === "enhance" ? (
        <div className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => void handleFileSelected(e)}
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading || isProcessing}
              className="sm:w-auto"
            >
              {isUploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" aria-hidden="true" />
              )}
              {isUploading ? "Uploading..." : "Upload file"}
            </Button>
            <div className="flex flex-1 gap-2">
              <Input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Or paste https:// image URL"
                aria-label="Product image URL"
                disabled={isUploading || isProcessing}
              />
              <Button
                variant="secondary"
                onClick={handleUseUrl}
                disabled={!urlInput.trim() || isUploading || isProcessing}
              >
                Use URL
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="enhance-preset">Enhancement preset</Label>
            <Select
              value={preset}
              onValueChange={(val) => setPreset(val as EnhancePreset)}
            >
              <SelectTrigger id="enhance-preset">
                <SelectValue placeholder="Choose a preset" />
              </SelectTrigger>
              <SelectContent>
                {ENHANCE_PRESETS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    <span className="font-medium">{item.label}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {ENHANCE_PRESETS.find((p) => p.value === preset)?.description}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="enhance-prompt">Optional art direction</Label>
            <Textarea
              id="enhance-prompt"
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="E.g. soft morning sunlight on warm oak surface"
            />
          </div>

          <Button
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
            {isProcessing ? "Enhancing with Gemini..." : "Enhance image"}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="generate-preset">Visual style</Label>
            <Select
              value={preset}
              onValueChange={(val) => setPreset(val as EnhancePreset)}
            >
              <SelectTrigger id="generate-preset">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENHANCE_PRESETS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="generate-prompt">Studio prompt</Label>
            <Textarea
              id="generate-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                productName
                  ? `Describe the studio photo for "${productName}"...`
                  : "Describe the product, material, lighting, and backdrop..."
              }
            />
          </div>

          <Button
            variant="studio"
            className="w-full"
            onClick={() => void handleGenerate()}
            disabled={isProcessing}
          >
            {isProcessing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" aria-hidden="true" />
            )}
            {isProcessing ? "Generating with Gemini..." : "Generate studio image"}
          </Button>
        </div>
      )}
    </div>
  );
}
