"use client";

import * as React from "react";
import { Check, Globe, Languages, Loader2, Trash2 } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import { integrationsApi, productsApi } from "@/lib/api";
import { ALLOWED_LANGUAGES } from "@/lib/constants";
import { notify } from "@/lib/notify";
import type { Product, ProductTranslation, TranslationLanguageCode } from "@/lib/types";
import { getLanguageNativeLabel } from "@/lib/utils";

interface TranslateTabProps {
  productId?: string;
  productName: string;
  description: string;
  translations: ProductTranslation[];
  onTranslationsUpdated: (next: ProductTranslation[], updatedProduct?: Product) => void;
}

export function TranslateTab({
  productId,
  productName,
  description,
  translations,
  onTranslationsUpdated,
}: TranslateTabProps) {
  const { health } = useHealth();
  const [targetLang, setTargetLang] = React.useState<TranslationLanguageCode>("gu");
  const [includeName, setIncludeName] = React.useState(true);
  const [isTranslating, setIsTranslating] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [deletingLang, setDeletingLang] = React.useState<TranslationLanguageCode | null>(
    null
  );
  const [inlineError, setInlineError] = React.useState<{
    severity: "error" | "warning";
    message: string;
  } | null>(null);

  const [preview, setPreview] = React.useState<{
    targetLang: TranslationLanguageCode;
    languageName: string;
    translatedName?: string;
    translatedDescription: string;
  } | null>(null);

  const translateConfigured = health?.integrations.azureTranslator.configured ?? true;

  const handleTranslate = async () => {
    setInlineError(null);
    if (!description.trim()) {
      const msg = "Add a product description before translating.";
      setInlineError({ severity: "warning", message: msg });
      notify.warning("Description required", { description: msg });
      return;
    }

    setIsTranslating(true);
    try {
      const res = await integrationsApi.translate({
        name: includeName && productName.trim() ? productName.trim() : undefined,
        description: description.trim(),
        targetLang,
      });

      const translatedDescription =
        res.translatedDescription || res.translatedText || "";

      if (!translatedDescription) {
        throw new Error("Translation API returned an empty result.");
      }

      setPreview({
        targetLang: res.targetLang,
        languageName: res.languageName,
        translatedName: includeName ? res.translatedName : undefined,
        translatedDescription,
      });
      notify.success(`Translated to ${res.languageName}`);
    } catch (err: unknown) {
      const apiErr = err as { message?: string; severity?: string; status?: number };
      setInlineError({
        severity:
          apiErr?.severity === "warning" || apiErr?.status === 503 || apiErr?.status === 429
            ? "warning"
            : "error",
        message: apiErr?.message || "Translation failed.",
      });
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSaveTranslation = async () => {
    if (!preview) return;
    setInlineError(null);

    if (!productId) {
      // Queue on new product creation form
      const nextItem: ProductTranslation = {
        languageCode: preview.targetLang,
        languageName: preview.languageName,
        name: preview.translatedName,
        description: preview.translatedDescription,
      };
      const filtered = translations.filter(
        (tr) => tr.languageCode !== preview.targetLang
      );
      onTranslationsUpdated([...filtered, nextItem]);
      setPreview(null);
      notify.success(`Queued ${preview.languageName} translation`, {
        description: "It will be saved automatically when you create the product.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await productsApi.saveTranslation(productId, {
        languageCode: preview.targetLang,
        name: preview.translatedName,
        description: preview.translatedDescription,
      });
      onTranslationsUpdated(res.product.translations, res.product);
      setPreview(null);
      notify.success("Translation saved", {
        description: `${preview.languageName} version is now live on this product.`,
      });
    } catch (err: unknown) {
      const apiErr = err as { message?: string; severity?: string; status?: number };
      setInlineError({
        severity: apiErr?.severity === "warning" ? "warning" : "error",
        message: apiErr?.message || "Could not save translation.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTranslation = async (lang: TranslationLanguageCode) => {
    if (!productId) {
      onTranslationsUpdated(translations.filter((tr) => tr.languageCode !== lang));
      notify.success("Removed queued translation");
      return;
    }

    setDeletingLang(lang);
    try {
      const res = await productsApi.deleteTranslation(productId, lang);
      onTranslationsUpdated(res.product.translations, res.product);
      notify.success(`Deleted ${getLanguageNativeLabel(lang)} translation`);
    } catch (err: unknown) {
      const apiErr = err as { message?: string };
      setInlineError({
        severity: "error",
        message: apiErr?.message || "Could not delete translation.",
      });
    } finally {
      setDeletingLang(null);
    }
  };

  const savedLangCodes = React.useMemo(
    () => new Set(translations.map((tr) => tr.languageCode)),
    [translations]
  );

  return (
    <div className="space-y-5">
      {!translateConfigured ? (
        <Alert variant="warning" title="Azure Translator not configured">
          Add{" "}
          <code className="rounded bg-amber-200/60 px-1 py-0.5 text-xs dark:bg-amber-900/60">
            AZURE_TRANSLATOR_KEY
          </code>{" "}
          and{" "}
          <code className="rounded bg-amber-200/60 px-1 py-0.5 text-xs dark:bg-amber-900/60">
            AZURE_TRANSLATOR_REGION
          </code>{" "}
          on the backend to translate product content.
        </Alert>
      ) : null}

      {inlineError ? (
        <Alert variant={inlineError.severity}>{inlineError.message}</Alert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="translate-lang">Target language</Label>
        <Select
          value={targetLang}
          onValueChange={(v) => setTargetLang(v as TranslationLanguageCode)}
        >
          <SelectTrigger id="translate-lang">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ALLOWED_LANGUAGES.map((lang) => (
              <SelectItem key={lang.code} value={lang.code}>
                {lang.name} ({lang.code})
                {savedLangCodes.has(lang.code) ? " — Saved" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Supported languages: English, Gujarati, Hindi, Spanish, and French.
        </p>
      </div>

      <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3.5 py-2.5">
        <div>
          <Label htmlFor="include-name" className="text-sm font-medium">
            Translate product name too
          </Label>
          <p className="text-xs text-muted-foreground">
            Keep enabled for localized storefronts
          </p>
        </div>
        <Switch
          id="include-name"
          checked={includeName}
          onCheckedChange={setIncludeName}
        />
      </div>

      <Button
        variant="default"
        className="w-full"
        onClick={() => void handleTranslate()}
        disabled={isTranslating}
      >
        {isTranslating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Languages className="h-4 w-4" aria-hidden="true" />
        )}
        {isTranslating ? "Translating..." : "Translate preview"}
      </Button>

      {preview ? (
        <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-900 dark:bg-indigo-950/40">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground">
              {preview.languageName} preview
            </span>
            <Badge variant="indigo" className="uppercase">
              {preview.targetLang}
            </Badge>
          </div>
          {preview.translatedName ? (
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-muted-foreground">Name</p>
              <p className="text-sm font-semibold text-foreground">
                {preview.translatedName}
              </p>
            </div>
          ) : null}
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-muted-foreground">Description</p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
              {preview.translatedDescription}
            </p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Button
              variant="default"
              size="sm"
              onClick={() => void handleSaveTranslation()}
              disabled={isSaving}
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {productId ? "Save translation to product" : "Queue translation"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPreview(null)}>
              Discard
            </Button>
          </div>
        </div>
      ) : null}

      {/* Saved / Queued translations list */}
      <div className="space-y-2.5 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Globe className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {productId ? "Saved translations" : "Queued translations"}
          </h4>
          <Badge variant="secondary">{translations.length}</Badge>
        </div>

        {translations.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-4 text-center text-xs text-muted-foreground">
            No translations yet. Translate your description above to localize this product.
          </p>
        ) : (
          <ul className="space-y-2">
            {translations.map((tr) => (
              <li
                key={tr.languageCode}
                className="rounded-lg border border-border bg-card p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="indigo" className="uppercase">
                        {tr.languageCode}
                      </Badge>
                      <span className="truncate text-xs font-medium text-foreground">
                        {getLanguageNativeLabel(tr.languageCode)}
                      </span>
                    </div>
                    {tr.name ? (
                      <p className="mt-1.5 truncate text-sm font-medium text-foreground">
                        {tr.name}
                      </p>
                    ) : null}
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {tr.description}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => void handleDeleteTranslation(tr.languageCode)}
                    disabled={deletingLang === tr.languageCode}
                    aria-label={`Delete ${tr.languageCode} translation`}
                    className="shrink-0 text-muted-foreground hover:bg-red-50 hover:text-destructive dark:hover:bg-red-950/50"
                  >
                    {deletingLang === tr.languageCode ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
