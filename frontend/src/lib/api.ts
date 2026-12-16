import axios, { AxiosError } from 'axios';
import { getStoredCoordinates } from './geolocation';

export const TOKEN_KEY = 'wargart.token';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000/api/v1',
  headers: {
    Accept: 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  const coordinates = getStoredCoordinates();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  if (coordinates) {
    config.headers['X-Latitude'] = coordinates.latitude.toFixed(7);
    config.headers['X-Longitude'] = coordinates.longitude.toFixed(7);
  }

  return config;
});

api.interceptors.response.use(
  (response) => {
    const payload = response.data as
      | { data?: unknown; meta?: Record<string, unknown> }
      | undefined;

    if (payload && Array.isArray(payload.data) && payload.meta && typeof payload.meta === 'object') {
      response.data = { ...payload, ...payload.meta };
    }

    return response;
  },
  (error: AxiosError) => {
    if (error.response?.status === 401 && !window.location.pathname.startsWith('/login')) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event('wargart:unauthorized'));
    }

    return Promise.reject(error);
  },
);

export function apiErrorMessage(error: unknown): string {
  if (error instanceof AxiosError) {
    const data = error.response?.data as
      | { message?: string; errors?: Record<string, string[]> }
      | undefined;

    if (data?.errors) {
      const firstError = Object.values(data.errors)[0]?.[0];

      if (firstError) {
        return firstError;
      }
    }

    if (data?.message) {
      return data.message;
    }

    if (error.code === 'ERR_NETWORK') {
      return 'Tidak dapat terhubung ke server. Pastikan backend Laravel berjalan.';
    }
  }

  return 'Terjadi kesalahan. Silakan coba lagi.';
}

export function assetUrl(path: string | null | undefined): string | null {
  if (!path) {
    return null;
  }

  if (/^(https?:|data:|blob:)/i.test(path)) {
    return path;
  }

  const base = (api.defaults.baseURL ?? '').replace(/\/api\/v1\/?$/, '').replace(/\/$/, '');

  return `${base}/${path.replace(/^\//, '')}`;
}

export async function downloadFile(path: string, fallbackFilename: string): Promise<void> {
  const response = await api.get(path, { responseType: 'blob' });
  const disposition = response.headers['content-disposition'] as string | undefined;
  let filename = fallbackFilename;

  if (disposition) {
    const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    const plainMatch = disposition.match(/filename="?([^";]+)"?/i);

    if (utf8Match?.[1]) {
      filename = decodeURIComponent(utf8Match[1]);
    } else if (plainMatch?.[1]) {
      filename = plainMatch[1];
    }
  }

  const url = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
