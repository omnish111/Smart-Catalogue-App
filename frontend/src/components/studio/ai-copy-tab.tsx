"use client";

import * as React from "react";
import { Check, Loader2, Plus, RefreshCw, Sparkles, Tag } from "lucide-react";
import { FormattedDescription } from "@/components/formatted-description";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { integrationsApi } from "@/lib/api";
import { MAX_DESCRIPTION_LENGTH } from "@/lib/constants";
import { notify } from "@/lib/notify";
import type { ProductGender, ProductImageItem } from "@/lib/types";

interface AiCopyTabProps {
  productName: string;
  gender: string;
  material: string;
  category: string;
  images: ProductImageItem[];
  currentDescription: string;
  currentTags: string[];
  onApplyDescription: (description: string, mode: "replace" | "append") => void;
  onAddTag: (tag: string) => void;
}

function clampDescription(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= MAX_DESCRIPTION_LENGTH) return trimmed;
  return trimmed.slice(0, MAX_DESCRIPTION_LENGTH).trimEnd();
}

export function AiCopyTab({
  productName,
  gender,
  material,
  category,
  images,
  currentDescription,
  currentTags,
  onApplyDescription,
  onAddTag,
}: AiCopyTabProps) {
  const [keyFeatures, setKeyFeatures] = React.useState("");
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [result, setResult] = React.useState<{
    description: string;
    suggestedTags: string[];
    model: string;
  } | null>(null);

  const hasExistingDescription = currentDescription.trim().length > 0;
  const actionLabel = isGenerating
    ? "Generating description..."
    : hasExistingDescription
      ? "Regenerate description"
      : "Generate description";

  const handleGenerate = async () => {
    if (images.length === 0) {
      notify.warning("Please upload image");
      return;
    }

    const primaryImage = images.find((img) => img.isPrimary) ?? images[0];

    setIsGenerating(true);
    try {
      const res = await integrationsApi.generateDescription({
        name: productName.trim() || undefined,
        gender:
          gender === "Male" || gender === "Female"
            ? (gender as ProductGender)
            : undefined,
        material: material.trim() || undefined,
        category: category.trim() || undefined,
        imageUrl: primaryImage?.imageUrl ?? undefined,
        keyFeatures: keyFeatures.trim() || undefined,
      });

      const finalDescription = clampDescription(res.description ?? "");
      setResult({
        description: finalDescription,
        suggestedTags: res.suggestedTags ?? [],
        model: res.model,
      });

      notify.success("Description generated", {
        description: "Review the preview and click Re-apply description to replace the existing text.",
      });
    } catch {
      // Notification shown in bottom-left toast by api.ts
    } finally {
      setIsGenerating(false);
    }
  };

  const normalizedTags = new Set(currentTags.map((t) => t.toLowerCase()));

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="copy-features">Key features &amp; styling notes</Label>
        <Textarea
          id="copy-features"
          rows={3}
          value={keyFeatures}
          onChange={(e) => setKeyFeatures(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!isGenerating) {
                void handleGenerate();
              }
            }
          }}
          placeholder="E.g. breathable handloom weave, regular fit, mandarin collar (Enter to generate, Shift+Enter for new line)"
        />
        <p className="text-xs text-muted-foreground">
          Generates an English product description (up to 1,000 characters) using your uploaded product image and product details.
        </p>
      </div>

      <Button
        type="button"
        variant="default"
        className="w-full"
        onClick={() => void handleGenerate()}
        disabled={isGenerating}
      >
        {isGenerating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : hasExistingDescription ? (
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        {actionLabel}
      </Button>

      {result ? (
        <div className="space-y-4 rounded-xl border border-border bg-muted/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground">
              Generated English description
            </span>
          </div>

          <FormattedDescription text={result.description} />

          {result.suggestedTags.length > 0 ? (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                Suggested tags (click to add)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {result.suggestedTags.map((tag) => {
                  const alreadyAdded = normalizedTags.has(tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => {
                        onAddTag(tag);
                        notify.success(`Added tag "${tag}"`);
                      }}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                        alreadyAdded
                          ? "border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950/60 dark:text-green-200"
                          : "cursor-pointer border-border bg-card text-foreground hover:border-primary hover:text-primary"
                      }`}
                    >
                      {alreadyAdded ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      )}
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onApplyDescription(result.description, "replace");
                notify.success("Description applied");
              }}
            >
              Re-apply description
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
