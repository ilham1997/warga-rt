import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { formatRegionCode } from '../../lib/format';
import type { Region, RegionValue } from '../../types';
import { Select } from './Input';

interface RegionFieldsProps {
  value: RegionValue;
  onChange: (value: RegionValue) => void;
  disabled?: boolean;
  errors?: Partial<Record<keyof RegionValue, string>>;
  heading?: string;
  description?: string;
}

async function fetchRegions(path: string, params?: Record<string, string>): Promise<Region[]> {
  const response = await api.get<{ data: Region[] }>(path, { params });

  return response.data.data;
}

export function RegionFields({
  value,
  onChange,
  disabled = false,
  errors = {},
  heading,
  description,
}: RegionFieldsProps) {
  const provincesQuery = useQuery<Region[]>({
    queryKey: ['regions', 'provinces'],
    queryFn: () => fetchRegions('/regions/provinces'),
    staleTime: Infinity,
  });

  const regenciesQuery = useQuery<Region[]>({
    queryKey: ['regions', 'regencies', value.province_code],
    queryFn: () => fetchRegions('/regions/regencies', { province_code: value.province_code }),
    enabled: Boolean(value.province_code),
    staleTime: Infinity,
  });

  const districtsQuery = useQuery<Region[]>({
    queryKey: ['regions', 'districts', value.regency_code],
    queryFn: () => fetchRegions('/regions/districts', { regency_code: value.regency_code }),
    enabled: Boolean(value.regency_code),
    staleTime: Infinity,
  });

  const villagesQuery = useQuery<Region[]>({
    queryKey: ['regions', 'villages', value.district_code],
    queryFn: () => fetchRegions('/regions/villages', { district_code: value.district_code }),
    enabled: Boolean(value.district_code),
    staleTime: Infinity,
  });

  return (
    <div className="flex flex-col gap-gutter-md">
      {heading || description ? (
        <div className="flex flex-col gap-0.5">
          {heading ? <h3 className="font-title text-title-md text-on-surface">{heading}</h3> : null}
          {description ? <p className="text-body-sm text-on-surface-variant">{description}</p> : null}
        </div>
      ) : null}

      <div className="grid gap-gutter-md sm:grid-cols-2">
        <Select
          label="Provinsi"
          value={value.province_code}
          onChange={(event) =>
            onChange({
              province_code: event.target.value,
              regency_code: '',
              district_code: '',
              village_code: '',
            })
          }
          placeholder={provincesQuery.isLoading ? 'Memuat provinsi…' : 'Pilih provinsi'}
          options={(provincesQuery.data ?? []).map((region) => ({ value: region.code, label: region.name }))}
          disabled={disabled || provincesQuery.isLoading}
          error={errors.province_code}
          required
        />
        <Select
          label="Kabupaten / kota"
          value={value.regency_code}
          onChange={(event) =>
            onChange({
              ...value,
              regency_code: event.target.value,
              district_code: '',
              village_code: '',
            })
          }
          placeholder={
            !value.province_code
              ? 'Pilih provinsi terlebih dahulu'
              : regenciesQuery.isLoading
                ? 'Memuat kabupaten/kota…'
                : 'Pilih kabupaten/kota'
          }
          options={(regenciesQuery.data ?? []).map((region) => ({ value: region.code, label: region.name }))}
          disabled={disabled || !value.province_code || regenciesQuery.isLoading}
          error={errors.regency_code}
          required
        />
        <Select
          label="Kecamatan"
          value={value.district_code}
          onChange={(event) =>
            onChange({
              ...value,
              district_code: event.target.value,
              village_code: '',
            })
          }
          placeholder={
            !value.regency_code
              ? 'Pilih kabupaten/kota terlebih dahulu'
              : districtsQuery.isLoading
                ? 'Memuat kecamatan…'
                : 'Pilih kecamatan'
          }
          options={(districtsQuery.data ?? []).map((region) => ({ value: region.code, label: region.name }))}
          disabled={disabled || !value.regency_code || districtsQuery.isLoading}
          error={errors.district_code}
          required
        />
        <Select
          label="Desa / kelurahan"
          value={value.village_code}
          onChange={(event) => onChange({ ...value, village_code: event.target.value })}
          placeholder={
            !value.district_code
              ? 'Pilih kecamatan terlebih dahulu'
              : villagesQuery.isLoading
                ? 'Memuat desa/kelurahan…'
                : 'Pilih desa/kelurahan'
          }
          options={(villagesQuery.data ?? []).map((region) => ({ value: region.code, label: region.name }))}
          disabled={disabled || !value.district_code || villagesQuery.isLoading}
          error={errors.village_code}
          required
        />
      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-outline">
        <span>Kode Kemendagri:</span>
        <span className="rounded bg-surface-container-low px-1.5 py-0.5">
          {value.province_code ? formatRegionCode(value.province_code) : '—'}
          {value.regency_code ? `.${value.regency_code.slice(2)}` : ''}
          {value.district_code ? `.${value.district_code.slice(4)}` : ''}
          {value.village_code ? `.${value.village_code.slice(6)}` : ''}
        </span>
        <span className="font-body">Provinsi · Kabupaten/Kota · Kecamatan · Desa/Kelurahan</span>
      </p>
    </div>
  );
}
