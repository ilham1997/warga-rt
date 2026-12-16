import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface LocationMapProps {
  latitude: number;
  longitude: number;
  className?: string;
}

function RecenterMap({ position }: { position: [number, number] }) {
  const map = useMap();

  useEffect(() => {
    map.setView(position, Math.max(map.getZoom(), 16));

    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => window.clearTimeout(timer);
  }, [map, position]);

  return null;
}

export function LocationMap({ latitude, longitude, className = 'h-56 w-full' }: LocationMapProps) {
  const position = useMemo<[number, number]>(() => [latitude, longitude], [latitude, longitude]);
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

  return (
    <div className={`overflow-hidden rounded-md border border-outline-variant ${className}`}>
      <MapContainer center={position} zoom={16} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <RecenterMap position={position} />
        <Marker position={position} icon={markerIcon} />
      </MapContainer>
    </div>
  );
}
