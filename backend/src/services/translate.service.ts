import {
  LANGUAGE_NAME_MAP,
  isAllowedLanguageCode,
  type AllowedLanguageCode,
} from '../config/constants';
import { getRuntimeConfig } from '../config/env';
import { AppError } from '../utils/appError';

const TRANSLATE_TIMEOUT_MS = 10000;

export interface TranslateInput {
  text?: string;
  name?: string;
  description?: string;
  sourceLang?: AllowedLanguageCode;
  targetLang: AllowedLanguageCode;
}

export interface TranslateResult {
  sourceLang: string;
  targetLang: AllowedLanguageCode;
  languageName: string;
  translatedText?: string;
  translatedName?: string;
  translatedDescription?: string;
  provider: 'azure-translator-v3';
}

interface AzureTranslateItem {
  detectedLanguage?: {
    language?: string;
    score?: number;
  };
  translations?: Array<{
    text?: string;
    to?: string;
  }>;
}

interface AzureTranslateError {
  error?: {
    code?: number;
    message?: string;
  };
}

export async function translateContent(input: TranslateInput): Promise<TranslateResult> {
  if (!isAllowedLanguageCode(input.targetLang)) {
    throw AppError.badRequest(
      'Only English (en), Gujarati (gu), Hindi (hi), Spanish (es), and French (fr) are supported.',
      { targetLang: 'Unsupported target language.' },
      'UNSUPPORTED_LANGUAGE',
    );
  }

  if (input.sourceLang && !isAllowedLanguageCode(input.sourceLang)) {
    throw AppError.badRequest(
      'Only English (en), Gujarati (gu), Hindi (hi), Spanish (es), and French (fr) are supported.',
      { sourceLang: 'Unsupported source language.' },
      'UNSUPPORTED_LANGUAGE',
    );
  }

  const cfg = getRuntimeConfig();
  if (!cfg.azureTranslatorKey) {
    throw AppError.serviceUnavailable(
      'Azure Translator is not configured. Missing environment variable: AZURE_TRANSLATOR_KEY.',
      'TRANSLATE_NOT_CONFIGURED',
    );
  }

  const segments: Array<{ key: 'text' | 'name' | 'description'; value: string }> = [];
  if (input.text) segments.push({ key: 'text', value: input.text });
  if (input.name) segments.push({ key: 'name', value: input.name });
  if (input.description) segments.push({ key: 'description', value: input.description });

  if (segments.length === 0) {
    throw AppError.badRequest('Provide at least one of text, name, or description to translate.');
  }

  const params = new URLSearchParams({
    'api-version': '3.0',
    to: input.targetLang,
  });
  if (input.sourceLang) {
    params.set('from', input.sourceLang);
  }

  const endpointUrl = `${cfg.azureTranslatorEndpoint}/translate?${params.toString()}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Ocp-Apim-Subscription-Key': cfg.azureTranslatorKey,
  };
  if (cfg.azureTranslatorRegion) {
    headers['Ocp-Apim-Subscription-Region'] = cfg.azureTranslatorRegion;
  }

  let response: Response;
  try {
    response = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(segments.map((s) => ({ Text: s.value }))),
      signal: AbortSignal.timeout(TRANSLATE_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw AppError.gatewayTimeout('Azure Translator request timed out. Please try again.');
    }
    throw AppError.badGateway('Unable to reach Azure Translator service.', 'TRANSLATE_NETWORK_ERROR');
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errCode = (payload as AzureTranslateError | null)?.error?.code;
    if (response.status === 429) {
      throw AppError.tooManyRequests(
        'Azure Translator rate limit reached. Please try again shortly.',
        'TRANSLATE_RATE_LIMITED',
      );
    }
    if (response.status === 401 || response.status === 403 || errCode === 401000 || errCode === 401001) {
      throw AppError.badGateway(
        'Azure Translator authentication failed. Verify AZURE_TRANSLATOR_KEY and AZURE_TRANSLATOR_REGION.',
        'TRANSLATE_AUTH_ERROR',
      );
    }
    throw AppError.badGateway(
      'Azure Translator service returned an error.',
      'TRANSLATE_UPSTREAM_ERROR',
    );
  }

  if (!Array.isArray(payload) || payload.length !== segments.length) {
    throw AppError.badGateway(
      'Azure Translator returned an unexpected response payload.',
      'TRANSLATE_INVALID_RESPONSE',
    );
  }

  const items = payload as AzureTranslateItem[];
  const result: TranslateResult = {
    sourceLang: input.sourceLang ?? items[0]?.detectedLanguage?.language ?? 'en',
    targetLang: input.targetLang,
    languageName: LANGUAGE_NAME_MAP[input.targetLang],
    provider: 'azure-translator-v3',
  };

  segments.forEach((segment, idx) => {
    const translated = items[idx]?.translations?.[0]?.text ?? '';
    if (segment.key === 'text') result.translatedText = translated;
    if (segment.key === 'name') result.translatedName = translated;
    if (segment.key === 'description') result.translatedDescription = translated;
  });

  return result;
}
