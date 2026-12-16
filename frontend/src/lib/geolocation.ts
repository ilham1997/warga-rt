export interface Coordinates {
  latitude: number;
  longitude: number;
}

const STORAGE_KEY = 'wargart.coordinates';
const DENIED_KEY = 'wargart.coordinates.denied';
let pending: Promise<Coordinates | null> | null = null;

function isValidCoordinates(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

function parseStoredCoordinates(raw: string | null): Coordinates | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as { latitude?: unknown; longitude?: unknown };
    const latitude = Number(parsed.latitude);
    const longitude = Number(parsed.longitude);

    return isValidCoordinates(latitude, longitude) ? { latitude, longitude } : null;
  } catch {
    return null;
  }
}

function storeCoordinates(coordinates: Coordinates): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(coordinates));
  } catch {
    // Storage can be unavailable in private mode; request headers still use the in-memory result.
  }
}

export function getStoredCoordinates(): Coordinates | null {
  try {
    return parseStoredCoordinates(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function requestCoordinates(): Promise<Coordinates | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }

  try {
    if (sessionStorage.getItem(DENIED_KEY) === '1') {
      return Promise.resolve(null);
    }
  } catch {
    // Ignore unavailable storage.
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: Coordinates | null) => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(getStoredCoordinates()), 6000);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coordinates = {
          latitude: Number(position.coords.latitude.toFixed(7)),
          longitude: Number(position.coords.longitude.toFixed(7)),
        };
        storeCoordinates(coordinates);
        finish(coordinates);
      },
      (error) => {
        if (error.code === 1) {
          try {
            sessionStorage.setItem(DENIED_KEY, '1');
          } catch {
            // Ignore unavailable storage.
          }
        }
        finish(getStoredCoordinates());
      },
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 300000 },
    );
  });
}

export function primeCoordinates(): Promise<Coordinates | null> {
  const stored = getStoredCoordinates();

  if (stored) {
    return Promise.resolve(stored);
  }

  if (!pending) {
    pending = requestCoordinates().finally(() => {
      pending = null;
    });
  }

  return pending;
}
