import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { AppSettings } from '../types';

const fallbackSettings: AppSettings = {
  app_name: 'WargaRT',
  app_description: 'Aplikasi pendataan warga, Kartu Keluarga, iuran, dan data sosial untuk pengurus RT.',
  logo_url: null,
};

export function usePublicSettings() {
  return useQuery<AppSettings>({
    queryKey: ['public-settings'],
    queryFn: async () => {
      const response = await api.get<{ data: AppSettings }>('/settings/public');

      return response.data.data;
    },
    staleTime: 5 * 60_000,
    placeholderData: fallbackSettings,
  });
}
