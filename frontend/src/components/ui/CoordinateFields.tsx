import { useEffect, useMemo, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from './Button';
import { Input } from './Input';
import { InlineAlert } from './Feedback';

interface CoordinateFieldsProps {
  latitude: string;
  longitude: string;
  onChange: (latitude: string, longitude: string) => void;
  disabled?: boolean;
}

const DEFAULT_CENTER: [number, number] = [-6.595038, 106.816635];

function parsePosition(latitude: string, longitude: string): [number, number] | null {
  if (latitude.trim() === '' || longitude.trim() === '') {
    return null;
  }

  const lat = Number(latitude);
  const lng = Number(longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }

  return [lat, lng];
}

function MapController({
  position,
  disabled,
  onPick,
}: {
  position: [number, number] | null;
  disabled?: boolean;
  onPick: (latitude: string, longitude: string) => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (position) {
      map.setView(position, Math.max(map.getZoom(), 16), { animate: true });
    }
  }, [map, position]);

  useMapEvents({
    click(event) {
      if (disabled) {
        return;
      }

      onPick(event.latlng.lat.toFixed(7), event.latlng.lng.toFixed(7));
    },
  });

  return null;
}

export function CoordinateFields({ latitude, longitude, onChange, disabled }: CoordinateFieldsProps) {
  const [error, setError] = useState('');
  const position = useMemo(() => parsePosition(latitude, longitude), [latitude, longitude]);
  const markerIcon = useMemo(
    () =>
      L.divIcon({
        className: '',
        html: '<span class="map-point" style="background:#166534">•</span>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    [],
  );

  const useCurrentLocation = () => {
    setError('');

    if (!navigator.geolocation) {
      setError('Perangkat/browser tidak mendukung geolokasi. Isi koordinat secara manual.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (current) => {
        onChange(current.coords.latitude.toFixed(7), current.coords.longitude.toFixed(7));
      },
      () => setError('Lokasi tidak dapat diambil. Periksa izin lokasi browser lalu coba lagi.'),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-gutter-md sm:grid-cols-2">
        <Input
          label="Latitude"
          value={latitude}
          onChange={(event) => onChange(event.target.value, longitude)}
          placeholder="-6.5950380"
          inputMode="decimal"
          disabled={disabled}
          hint="Contoh: -6.5950380"
        />
        <Input
          label="Longitude"
          value={longitude}
          onChange={(event) => onChange(latitude, event.target.value)}
          placeholder="106.8166350"
          inputMode="decimal"
          disabled={disabled}
          hint="Contoh: 106.8166350"
        />
      </div>

      <div className="overflow-hidden rounded-md border border-outline-variant">
        <MapContainer
          center={position ?? DEFAULT_CENTER}
          zoom={16}
          scrollWheelZoom={false}
          className="h-[270px] w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapController position={position} disabled={disabled} onPick={onChange} />
          {position ? (
            <Marker
              position={position}
              icon={markerIcon}
              draggable={!disabled}
              eventHandlers={{
                dragend(event) {
                  const latLng = (event.target as L.Marker).getLatLng();
                  onChange(latLng.lat.toFixed(7), latLng.lng.toFixed(7));
                },
              }}
            />
          ) : null}
        </MapContainer>
      </div>
      <p className="text-body-sm text-on-surface-variant">
        {disabled
          ? 'Peta hanya dapat dilihat. Titik koordinat hanya dapat diubah oleh pemilik / Ketua RT.'
          : 'Klik peta untuk menaruh titik, lalu geser (drag) marker untuk menyesuaikan posisi rumah/sekretariat.'}
      </p>

      {!disabled ? (
        <Button type="button" variant="secondary" size="sm" icon="my_location" className="w-fit" onClick={useCurrentLocation}>
          Gunakan lokasi saat ini
        </Button>
      ) : null}
      {error ? <InlineAlert tone="warning" icon="location_off">{error}</InlineAlert> : null}
    </div>
  );
}