import {
  LANGUAGE_NAME_MAP,
  isAllowedLanguageCode,
  type AllowedLanguageCode,
} from '../config/constants';
import { getRuntimeConfig } from '../config/env';
import { AppError } from '../utils/appError';

const TRANSLATE_ENDPOINT = 'https://translation.googleapis.com/language/translate/v2';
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
  provider: 'google-translate-v2';
}

interface GoogleTranslateV2Response {
  data?: {
    translations?: Array<{
      translatedText?: string;
      detectedSourceLanguage?: string;
    }>;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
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
  if (!cfg.googleTranslateApiKey) {
    throw AppError.serviceUnavailable(
      'Google Cloud Translation is not configured. Missing environment variable: GOOGLE_TRANSLATE_API_KEY.',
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

  const requestBody: Record<string, unknown> = {
    q: segments.map((s) => s.value),
    target: input.targetLang,
    format: 'text',
  };
  if (input.sourceLang) {
    requestBody.source = input.sourceLang;
  }

  let response: Response;
  try {
    response = await fetch(TRANSLATE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cfg.googleTranslateApiKey,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(TRANSLATE_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw AppError.gatewayTimeout('Google Translation request timed out. Please try again.');
    }
    throw AppError.badGateway('Unable to reach Google Translation service.', 'TRANSLATE_NETWORK_ERROR');
  }

  let payload: GoogleTranslateV2Response | null = null;
  try {
    payload = (await response.json()) as GoogleTranslateV2Response;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw AppError.tooManyRequests(
        'Google Translation rate limit reached. Please try again shortly.',
        'TRANSLATE_RATE_LIMITED',
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw AppError.badGateway(
        'Google Translation authentication failed. Verify GOOGLE_TRANSLATE_API_KEY configuration.',
        'TRANSLATE_AUTH_ERROR',
      );
    }
    throw AppError.badGateway(
      'Google Translation service returned an error.',
      'TRANSLATE_UPSTREAM_ERROR',
    );
  }

  const translations = payload?.data?.translations;
  if (!Array.isArray(translations) || translations.length !== segments.length) {
    throw AppError.badGateway(
      'Google Translation returned an unexpected response payload.',
      'TRANSLATE_INVALID_RESPONSE',
    );
  }

  const result: TranslateResult = {
    sourceLang: input.sourceLang ?? translations[0]?.detectedSourceLanguage ?? 'en',
    targetLang: input.targetLang,
    languageName: LANGUAGE_NAME_MAP[input.targetLang],
    provider: 'google-translate-v2',
  };

  segments.forEach((segment, idx) => {
    const translated = translations[idx]?.translatedText ?? '';
    if (segment.key === 'text') result.translatedText = translated;
    if (segment.key === 'name') result.translatedName = translated;
    if (segment.key === 'description') result.translatedDescription = translated;
  });

  return result;
}
