import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import type { MapData } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { Icon } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/Toast';

function makeMarker(label: string, color: string) {
  return L.divIcon({
    className: '',
    html: `<span class="map-point" style="background:${color}">${label}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const fitted = useRef(false);

  useEffect(() => {
    if (fitted.current || points.length === 0) {
      return;
    }

    fitted.current = true;

    if (points.length === 1) {
      map.setView(points[0], 16);
    } else {
      map.fitBounds(points, { padding: [36, 36] });
    }
  }, [map, points]);

  return null;
}

interface MapFocusTarget {
  key: string;
  position: [number, number];
}

function MapFocus({
  target,
  markerRefs,
}: {
  target: MapFocusTarget | null;
  markerRefs: React.RefObject<Record<string, L.Marker | null>>;
}) {
  const map = useMap();

  useEffect(() => {
    if (!target) {
      return;
    }

    map.flyTo(target.position, Math.max(map.getZoom(), 17), { animate: true, duration: 0.6 });
    const timer = window.setTimeout(() => markerRefs.current?.[target.key]?.openPopup(), 650);

    return () => window.clearTimeout(timer);
  }, [map, markerRefs, target]);

  return null;
}

export function MapPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const canDragHouseholds = hasPermission('coordinates.manage');
  const canDragTenant = hasPermission('coordinates.manage');

  const { data, isLoading, isError, error, refetch } = useQuery<MapData>({
    queryKey: ['map-points'],
    queryFn: async () => {
      const response = await api.get<MapData>('/map/points');

      return response.data;
    },
  });

  const saveHouseholdCoordinates = useMutation({
    mutationFn: async (payload: { id: string; latitude: number; longitude: number }) => {
      const response = await api.patch<{ message: string }>(`/households/${payload.id}/coordinates`, {
        latitude: payload.latitude,
        longitude: payload.longitude,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      void queryClient.invalidateQueries({ queryKey: ['map-points'] });
      void queryClient.invalidateQueries({ queryKey: ['households'] });
      void queryClient.invalidateQueries({ queryKey: ['household'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const saveTenantCoordinates = useMutation({
    mutationFn: async (payload: { latitude: number; longitude: number }) => {
      const response = await api.patch<{ message: string }>('/tenant/profile/coordinates', payload);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      void queryClient.invalidateQueries({ queryKey: ['map-points'] });
      void queryClient.invalidateQueries({ queryKey: ['tenant-profile'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const markerRefs = useRef<Record<string, L.Marker | null>>({});
  const [focusTarget, setFocusTarget] = useState<MapFocusTarget | null>(null);

  const tenantPosition = useMemo<[number, number] | null>(() => {
    if (!data || data.tenant.latitude === null || data.tenant.longitude === null) {
      return null;
    }

    return [data.tenant.latitude, data.tenant.longitude];
  }, [data]);

  const points = useMemo<[number, number][]>(() => {
    if (!data) {
      return [];
    }

    const result: [number, number][] = data.households.map((household) => [household.latitude, household.longitude]);

    if (tenantPosition) {
      result.push(tenantPosition);
    }

    return result;
  }, [data, tenantPosition]);

  const center = points[0] ?? [-6.595, 106.816];
  const tenantIcon = useMemo(() => makeMarker('RT', '#166534'), []);
  const householdIcon = useMemo(() => makeMarker('KK', '#9b4500'), []);

  return (
    <>
      <PageHeader
        eyebrow="Peta wilayah"
        title="Peta Rumah Warga"
        description="Titik rumah per Kartu Keluarga dan titik sekretariat RT. Titik hijau adalah sekretariat RT, titik oranye adalah rumah warga."
      />

      {isLoading ? (
        <LoadingState />
      ) : isError || !data ? (
        <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <>
          <div className="grid gap-gutter-md lg:grid-cols-[1fr_320px]">
            <section className="surface-card overflow-hidden p-0">
              <MapContainer center={center} zoom={15} scrollWheelZoom className="h-[560px] w-full">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <FitBounds points={points} />
                <MapFocus target={focusTarget} markerRefs={markerRefs} />
                {tenantPosition ? (
                  <Marker
                    ref={(marker) => {
                      markerRefs.current.tenant = marker;
                    }}
                    position={tenantPosition}
                    icon={tenantIcon}
                    draggable={canDragTenant}
                    eventHandlers={{
                      dragend(event) {
                        const latLng = (event.target as L.Marker).getLatLng();
                        saveTenantCoordinates.mutate({ latitude: latLng.lat, longitude: latLng.lng });
                      },
                    }}
                  >
                    <Popup>
                      <strong>{data.tenant.name}</strong>
                      <br />
                      Sekretariat RT
                      <br />
                      {data.tenant.address ?? '-'}
                      {canDragTenant ? (
                        <>
                          <br />
                          <em>Geser marker untuk memindahkan titik.</em>
                        </>
                      ) : null}
                    </Popup>
                  </Marker>
                ) : null}
                {data.households.map((household) => (
                  <Marker
                    key={household.id}
                    ref={(marker) => {
                      markerRefs.current[household.id] = marker;
                    }}
                    position={[household.latitude, household.longitude]}
                    icon={householdIcon}
                    draggable={canDragHouseholds}
                    eventHandlers={{
                      dragend(event) {
                        const latLng = (event.target as L.Marker).getLatLng();
                        saveHouseholdCoordinates.mutate({
                          id: household.id,
                          latitude: latLng.lat,
                          longitude: latLng.lng,
                        });
                      },
                    }}
                  >
                    <Popup>
                      <strong>{household.head_name ?? 'Kepala keluarga'}</strong>
                      <br />
                      KK {household.kk_number}
                      <br />
                      {household.address}
                      {canDragHouseholds ? (
                        <>
                          <br />
                          <em>Geser marker untuk memindahkan titik rumah.</em>
                        </>
                      ) : null}
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            </section>

            <section className="surface-card flex flex-col gap-3 p-gutter-md">
              {tenantPosition ? (
                <button
                  type="button"
                  onClick={() => setFocusTarget({ key: 'tenant', position: tenantPosition })}
                  className={`flex w-full items-center gap-2 rounded p-1 text-left transition-colors hover:bg-surface-container-low ${
                    focusTarget?.key === 'tenant' ? 'bg-primary/5' : ''
                  }`}
                >
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                    <Icon name="home_work" className="text-[1rem]" />
                  </span>
                  <div>
                    <p className="font-medium text-on-surface">Sekretariat RT</p>
                    <p className="text-body-sm text-on-surface-variant">
                      {tenantPosition[0].toFixed(6)}, {tenantPosition[1].toFixed(6)}
                    </p>
                  </div>
                </button>
              ) : (
                <div className="flex items-center gap-2 p-1">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                    <Icon name="home_work" className="text-[1rem]" />
                  </span>
                  <div>
                    <p className="font-medium text-on-surface">Sekretariat RT</p>
                    <p className="text-body-sm text-on-surface-variant">Koordinat belum diatur</p>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-on-secondary">
                  <Icon name="family_restroom" className="text-[1rem]" />
                </span>
                <div>
                  <p className="font-medium text-on-surface">Rumah warga</p>
                  <p className="text-body-sm text-on-surface-variant">{data.households.length} KK memiliki koordinat</p>
                </div>
              </div>
              <div className="border-t border-outline-variant pt-3">
                <p className="mb-2 text-label-sm text-on-surface-variant">Daftar titik</p>
                <div className="scrollbar-thin flex max-h-[380px] flex-col divide-y divide-outline-variant overflow-y-auto">
                  {data.households.length === 0 ? (
                    <p className="py-4 text-body-sm text-on-surface-variant">
                      Belum ada rumah yang memiliki koordinat. Isi titik lokasi pada data KK.
                    </p>
                  ) : (
                    data.households.map((household) => (
                      <button
                        key={household.id}
                        type="button"
                        onClick={() =>
                          setFocusTarget({
                            key: household.id,
                            position: [household.latitude, household.longitude],
                          })
                        }
                        className={`flex w-full flex-col gap-0.5 py-2 text-left text-body-sm transition-colors hover:bg-surface-container-low ${
                          focusTarget?.key === household.id ? 'bg-primary/5' : ''
                        }`}
                      >
                        <span className="font-medium text-on-surface">{household.head_name ?? 'Kepala keluarga'}</span>
                        <span className="text-on-surface-variant">KK {household.kk_number}</span>
                        <span className="text-body-sm text-outline">{household.address}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </section>
          </div>

          <InlineAlert tone="neutral" icon="location_on">
            {canDragHouseholds || canDragTenant
              ? 'Geser marker pada peta untuk memindahkan titik rumah atau sekretariat RT. Perubahan langsung disimpan.'
              : 'Hanya akun pemilik / Ketua RT yang dapat mengubah titik koordinat pada peta.'}
          </InlineAlert>
        </>
      )}
    </>
  );
}
