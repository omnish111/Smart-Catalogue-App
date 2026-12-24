import { API_BASE_URL } from "./constants";
import { notify } from "./notify";
import type {
  ApiErrorEnvelope,
  EnhanceImageResponse,
  EnhancePreset,
  ErrorSeverity,
  GenerateDescriptionResponse,
  HealthResponse,
  ImageStorageProvider,
  Product,
  ProductGender,
  ProductImageItem,
  ProductSort,
  ProductStatus,
  ProductsListResponse,
  TranslateResponse,
  TranslationLanguageCode,
  UploadImageResponse,
  User,
  UserRole,
  UsersListResponse,
} from "./types";

export class ApiError extends Error {
  status: number;
  code: string;
  severity: ErrorSeverity;
  fieldErrors?: Record<string, string | string[]>;

  constructor(options: {
    status: number;
    code: string;
    message: string;
    severity?: ErrorSeverity;
    fieldErrors?: Record<string, string | string[]>;
  }) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.severity =
      options.severity ??
      (options.status === 503 || options.status === 429 ? "warning" : "error");
    this.fieldErrors = options.fieldErrors;
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  silent?: boolean;
  isMultipart?: boolean;
}

function normalizeSeverity(status: number, raw?: string): ErrorSeverity {
  if (raw === "warning" || raw === "error" || raw === "info") return raw;
  if (status === 503 || status === 429) return "warning";
  return "error";
}

function defaultMessageForStatus(status: number): string {
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 403) return "You do not have permission to perform this action.";
  if (status === 404) return "The requested resource was not found.";
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status === 503) return "This integration is currently not configured on the server.";
  if (status >= 500) return "Server error occurred. Please try again shortly.";
  return "Request failed. Please check your input and try again.";
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { body, silent = false, isMultipart = false, headers, ...rest } = options;
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;

  const finalHeaders = new Headers(headers);
  if (!isMultipart && body !== undefined && !finalHeaders.has("Content-Type")) {
    finalHeaders.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: finalHeaders,
      credentials: "include",
      body: isMultipart
        ? (body as FormData)
        : body !== undefined
          ? JSON.stringify(body)
          : undefined,
    });
  } catch {
    const networkError = new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      severity: "error",
      message: `Cannot reach the API server at ${API_BASE_URL}. Confirm the backend is running.`,
    });
    if (!silent && typeof window !== "undefined") {
      notify.fromApiError(networkError);
    }
    throw networkError;
  }

  let payload: unknown = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const envelope = payload as Partial<ApiErrorEnvelope> | null;
    const rawError = envelope?.error;
    const apiError = new ApiError({
      status: response.status,
      code: rawError?.code || `HTTP_${response.status}`,
      severity: normalizeSeverity(response.status, rawError?.severity),
      message: rawError?.message || defaultMessageForStatus(response.status),
      fieldErrors: rawError?.fieldErrors,
    });
    if (!silent && typeof window !== "undefined") {
      notify.fromApiError(apiError);
    }
    throw apiError;
  }

  return payload as T;
}

function toQueryString(params: Record<string, string | number | boolean | undefined | null>) {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      sp.set(key, String(value));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}

/* -------------------------------------------------------------------------- */
/*                                 Health API                                 */
/* -------------------------------------------------------------------------- */

export const healthApi = {
  get(silent = true) {
    return apiRequest<HealthResponse>("/api/health", { silent, cache: "no-store" });
  },
};

/* -------------------------------------------------------------------------- */
/*                                  Auth API                                  */
/* -------------------------------------------------------------------------- */

export const authApi = {
  me(silent = true) {
    return apiRequest<{ user: User }>("/api/auth/me", { silent, cache: "no-store" });
  },
  login(input: { email: string; password: string }) {
    return apiRequest<{ user: User }>("/api/auth/login", {
      method: "POST",
      body: input,
    });
  },
  register(input: { name: string; email: string; password: string }) {
    return apiRequest<{ user: User }>("/api/auth/register", {
      method: "POST",
      body: input,
    });
  },
  logout() {
    return apiRequest<{ message?: string }>("/api/auth/logout", {
      method: "POST",
    });
  },
  updateProfile(input: { name: string; email: string }) {
    return apiRequest<{ user: User }>("/api/auth/me", {
      method: "PATCH",
      body: input,
    });
  },
  changePassword(input: { currentPassword: string; newPassword: string }) {
    return apiRequest<{ message?: string }>("/api/auth/change-password", {
      method: "POST",
      body: input,
    });
  },
};

/* -------------------------------------------------------------------------- */
/*                                 Users API                                  */
/* -------------------------------------------------------------------------- */

export const usersApi = {
  list(
    params: {
      search?: string;
      role?: UserRole | "";
      isActive?: string;
      page?: number;
      limit?: number;
    },
    silent = false
  ) {
    const qs = toQueryString({
      search: params.search,
      role: params.role,
      isActive: params.isActive,
      page: params.page ?? 1,
      limit: params.limit ?? 10,
    });
    return apiRequest<UsersListResponse>(`/api/users${qs}`, { silent, cache: "no-store" });
  },
  get(id: string) {
    return apiRequest<{ user: User }>(`/api/users/${encodeURIComponent(id)}`, {
      cache: "no-store",
    });
  },
  create(input: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    isActive: boolean;
  }) {
    return apiRequest<{ user: User }>("/api/users", {
      method: "POST",
      body: input,
    });
  },
  update(
    id: string,
    input: Partial<{
      name: string;
      email: string;
      password: string;
      role: UserRole;
      isActive: boolean;
    }>
  ) {
    return apiRequest<{ user: User }>(`/api/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  remove(id: string) {
    return apiRequest<{ message?: string }>(`/api/users/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
};

/* -------------------------------------------------------------------------- */
/*                                Products API                                */
/* -------------------------------------------------------------------------- */

export interface ProductWritePayload {
  name: string;
  sku?: string | null;
  gender: ProductGender;
  material: string;
  category: string;
  description: string;
  priceCents: number;
  stock: number;
  status: ProductStatus;
  tags: string[];
  images: ProductImageItem[];
  imageUrl?: string | null;
  imageStorageKey?: string | null;
  imageStorageProvider?: ImageStorageProvider | null;
  originalImageUrl?: string | null;
  originalImageStorageKey?: string | null;
  originalImageStorageProvider?: ImageStorageProvider | null;
  imageIsEnhanced?: boolean;
  imagePreset?: string | null;
  imageModel?: string | null;
}

export const productsApi = {
  list(
    params: {
      search?: string;
      category?: string;
      gender?: ProductGender | "";
      status?: ProductStatus | "";
      ownerId?: string;
      mine?: boolean;
      sort?: ProductSort;
      page?: number;
      limit?: number;
    },
    silent = false
  ) {
    const qs = toQueryString({
      search: params.search,
      category: params.category,
      gender: params.gender,
      status: params.status,
      ownerId: params.ownerId,
      mine: params.mine ? "true" : undefined,
      sort: params.sort ?? "newest",
      page: params.page ?? 1,
      limit: params.limit ?? 12,
    });
    return apiRequest<ProductsListResponse>(`/api/products${qs}`, {
      silent,
      cache: "no-store",
    });
  },
  categories(silent = true) {
    return apiRequest<{ categories: string[] }>("/api/products/categories", {
      silent,
      cache: "no-store",
    });
  },
  get(id: string, silent = false) {
    return apiRequest<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, {
      silent,
      cache: "no-store",
    });
  },
  create(input: ProductWritePayload) {
    return apiRequest<{ product: Product }>("/api/products", {
      method: "POST",
      body: input,
    });
  },
  update(id: string, input: Partial<ProductWritePayload>) {
    return apiRequest<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  remove(id: string) {
    return apiRequest<{ message?: string }>(`/api/products/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
  saveTranslation(
    id: string,
    input: { languageCode: TranslationLanguageCode; name?: string; description: string }
  ) {
    return apiRequest<{ product: Product }>(
      `/api/products/${encodeURIComponent(id)}/translations`,
      {
        method: "POST",
        body: input,
      }
    );
  },
  deleteTranslation(id: string, languageCode: TranslationLanguageCode) {
    return apiRequest<{ product: Product }>(
      `/api/products/${encodeURIComponent(id)}/translations/${encodeURIComponent(languageCode)}`,
      {
        method: "DELETE",
      }
    );
  },
  uploadImage(file: File) {
    const formData = new FormData();
    formData.append("image", file);
    return apiRequest<UploadImageResponse>("/api/products/upload-image", {
      method: "POST",
      body: formData,
      isMultipart: true,
    });
  },
};

/* -------------------------------------------------------------------------- */
/*                              Integrations API                              */
/* -------------------------------------------------------------------------- */

export const integrationsApi = {
  enhanceImageFile(params: {
    file: File;
    preset?: EnhancePreset | null;
    prompt?: string;
    productName?: string;
    category?: string;
  }) {
    const formData = new FormData();
    formData.append("image", params.file);
    formData.append("mode", "enhance");
    if (params.preset) formData.append("preset", params.preset);
    if (params.prompt) formData.append("prompt", params.prompt);
    if (params.productName) formData.append("productName", params.productName);
    if (params.category) formData.append("category", params.category);

    return apiRequest<EnhanceImageResponse>("/api/integrations/enhance-image", {
      method: "POST",
      body: formData,
      isMultipart: true,
    });
  },
  enhanceImageJson(input: {
    mode: "enhance";
    imageUrl?: string | null;
    preset?: EnhancePreset | null;
    prompt?: string;
    productName?: string;
    category?: string;
  }) {
    const { preset, ...rest } = input;
    const body = preset ? { ...rest, preset } : rest;
    return apiRequest<EnhanceImageResponse>("/api/integrations/enhance-image", {
      method: "POST",
      body,
    });
  },
  generateDescription(input: {
    name?: string;
    gender?: ProductGender;
    material?: string;
    category?: string;
    imageUrl?: string;
    keyFeatures?: string;
  }) {
    return apiRequest<GenerateDescriptionResponse>(
      "/api/integrations/generate-description",
      {
        method: "POST",
        body: {
          ...input,
          language: "en",
        },
      }
    );
  },
  translate(input: {
    text?: string;
    name?: string;
    description?: string;
    sourceLang?: TranslationLanguageCode;
    targetLang: TranslationLanguageCode;
  }) {
    return apiRequest<TranslateResponse>("/api/integrations/translate", {
      method: "POST",
      body: input,
    });
  },
};
