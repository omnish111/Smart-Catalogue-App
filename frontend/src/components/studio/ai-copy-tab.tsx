"use client";

import * as React from "react";
import { Check, Loader2, Plus, RefreshCw, Sparkles, Tag } from "lucide-react";
import { useHealth } from "@/components/providers/health-provider";
import { Alert } from "@/components/ui/alert";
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
import { integrationsApi } from "@/lib/api";
import { ALLOWED_LANGUAGES, COPY_LENGTHS, COPY_TONES } from "@/lib/constants";
import { notify } from "@/lib/notify";
import type { CopyLength, CopyTone, TranslationLanguageCode } from "@/lib/types";

interface AiCopyTabProps {
  productName: string;
  category: string;
  currentDescription: string;
  currentTags: string[];
  onApplyDescription: (description: string, mode: "replace" | "append") => void;
  onAddTag: (tag: string) => void;
}

export function AiCopyTab({
  productName,
  category,
  currentDescription,
  currentTags,
  onApplyDescription,
  onAddTag,
}: AiCopyTabProps) {
  const { health } = useHealth();
  const [tone, setTone] = React.useState<CopyTone>("professional");
  const [length, setLength] = React.useState<CopyLength>("medium");
  const [language, setLanguage] = React.useState<TranslationLanguageCode>("en");
  const [keyFeatures, setKeyFeatures] = React.useState("");
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [inlineError, setInlineError] = React.useState<{
    severity: "error" | "warning";
    message: string;
  } | null>(null);
  const [result, setResult] = React.useState<{
    description: string;
    suggestedTags: string[];
    model: string;
  } | null>(null);

  const geminiTextConfigured = health?.integrations.geminiText.configured ?? true;

  const handleGenerate = async () => {
    setInlineError(null);
    if (!productName.trim()) {
      const msg = "Enter a product name in the form before generating copy.";
      setInlineError({ severity: "warning", message: msg });
      notify.warning("Product name required", { description: msg });
      return;
    }

    setIsGenerating(true);
    try {
      const res = await integrationsApi.generateDescription({
        name: productName.trim(),
        category: category.trim() || undefined,
        keyFeatures: keyFeatures.trim() || undefined,
        tone,
        length,
        language,
      });
      setResult({
        description: res.description,
        suggestedTags: res.suggestedTags ?? [],
        model: res.model,
      });
      notify.success("Description generated", {
        description: "Review the preview and apply or append it to your product.",
      });
    } catch (err: unknown) {
      const apiErr = err as { message?: string; severity?: string; status?: number };
      setInlineError({
        severity:
          apiErr?.severity === "warning" || apiErr?.status === 503 || apiErr?.status === 429
            ? "warning"
            : "error",
        message: apiErr?.message || "Failed to generate description.",
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const normalizedTags = new Set(currentTags.map((t) => t.toLowerCase()));

  return (
    <div className="space-y-5">
      {!geminiTextConfigured ? (
        <Alert variant="warning" title="Gemini Text API not configured">
          Add{" "}
          <code className="rounded bg-amber-200/60 px-1 py-0.5 text-xs dark:bg-amber-900/60">
            GEMINI_API_KEY
          </code>{" "}
          on the backend to generate product copy with AI.
        </Alert>
      ) : null}

      {inlineError ? (
        <Alert variant={inlineError.severity}>{inlineError.message}</Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="copy-tone">Tone</Label>
          <Select value={tone} onValueChange={(v) => setTone(v as CopyTone)}>
            <SelectTrigger id="copy-tone">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COPY_TONES.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label} — {item.hint}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="copy-length">Length</Label>
          <Select value={length} onValueChange={(v) => setLength(v as CopyLength)}>
            <SelectTrigger id="copy-length">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COPY_LENGTHS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label} — {item.hint}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="copy-language">Draft language</Label>
        <Select
          value={language}
          onValueChange={(v) => setLanguage(v as TranslationLanguageCode)}
        >
          <SelectTrigger id="copy-language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ALLOWED_LANGUAGES.map((lang) => (
              <SelectItem key={lang.code} value={lang.code}>
                {lang.name} ({lang.nativeName})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="copy-features">Key features & materials</Label>
        <Textarea
          id="copy-features"
          rows={3}
          value={keyFeatures}
          onChange={(e) => setKeyFeatures(e.target.value)}
          placeholder="E.g. brushed stainless steel, double-wall vacuum insulation, dishwasher safe, 24h cold retention"
        />
      </div>

      <Button
        variant="default"
        className="w-full"
        onClick={() => void handleGenerate()}
        disabled={isGenerating}
      >
        {isGenerating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        {isGenerating ? "Generating copy..." : "Generate description"}
      </Button>

      {result ? (
        <div className="space-y-4 rounded-xl border border-border bg-muted/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground">Generated preview</span>
            <Badge variant="outline" className="text-[11px]">
              {result.model}
            </Badge>
          </div>

          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {result.description}
          </p>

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
                          : "border-border bg-card text-foreground hover:border-primary hover:text-primary cursor-pointer"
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
              variant="default"
              size="sm"
              onClick={() => {
                onApplyDescription(result.description, "replace");
                notify.success("Description replaced");
              }}
            >
              Apply description
            </Button>
            {currentDescription.trim() ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onApplyDescription(result.description, "append");
                  notify.success("Description appended");
                }}
              >
                Append
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={isGenerating}
              className="ml-auto"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Regenerate
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
