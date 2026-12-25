let loadPromise = null;
let authFailed = false;
const authFailureListeners = new Set();

if (typeof window !== 'undefined') {
  const prevHandler = window.gm_authFailure;
  window.gm_authFailure = () => {
    authFailed = true;
    authFailureListeners.forEach((cb) => {
      try {
        cb('Google Maps API key rejected (check API key, billing, Maps JavaScript API enabled, and HTTP referrer restrictions).');
      } catch {
        /* ignore */
      }
    });
    if (typeof prevHandler === 'function') {
      try {
        prevHandler();
      } catch {
        /* ignore */
      }
    }
  };
}

export function onGoogleMapsAuthFailure(cb) {
  if (typeof cb !== 'function') return () => {};
  authFailureListeners.add(cb);
  if (authFailed) {
    cb('Google Maps API key rejected (check API key, billing, Maps JavaScript API enabled, and HTTP referrer restrictions).');
  }
  return () => {
    authFailureListeners.delete(cb);
  };
}

export function isValidCoord(point) {
  if (!point || typeof point !== 'object') return false;
  const rawLat = point.latitude ?? point.lat;
  const rawLng = point.longitude ?? point.lng;
  if (rawLat == null || rawLng == null || rawLat === '' || rawLng === '') return false;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

/** Load Maps JavaScript API once (Live Map, etc.). */
export function loadGoogleMaps(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) {
    return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY is not set'));
  }
  if (authFailed) {
    return Promise.reject(
      new Error('Google Maps API key rejected (check billing / Maps JavaScript API / referrer restrictions).')
    );
  }
  if (window.google?.maps) {
    return Promise.resolve(window.google.maps);
  }
  if (!loadPromise) {
    loadPromise = new Promise((resolve, reject) => {
      const id = 'google-maps-js';
      if (document.getElementById(id)) {
        const wait = () => {
          if (window.google?.maps) resolve(window.google.maps);
          else setTimeout(wait, 50);
        };
        wait();
        return;
      }
      const script = document.createElement('script');
      script.id = id;
      script.async = true;
      script.defer = true;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly`;
      script.onload = () => {
        if (window.google?.maps) resolve(window.google.maps);
        else {
          loadPromise = null;
          reject(new Error('Google Maps failed to initialize'));
        }
      };
      script.onerror = () => {
        loadPromise = null;
        script.remove();
        reject(new Error('Failed to load Google Maps script (check internet / API key)'));
      };
      document.head.appendChild(script);
    });
  }
  return loadPromise;
}

export function getGoogleMapsApiKey() {
  return String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

/** Wheel / touch zoom without ctrl+scroll or two-finger cooperative overlay. */
export const googleMapInteractionOptions = {
  gestureHandling: 'greedy',
};

export function clearGoogleOverlays(overlays) {
  if (!overlays) return;
  overlays.forEach((o) => {
    if (o?.setMap) o.setMap(null);
  });
  overlays.length = 0;
}

/** Fit bounds then cap zoom (Google Maps has no maxZoom on fitBounds). */
export function fitBoundsWithMaxZoom(map, bounds, padding, maxZoom) {
  const maps = window.google?.maps;
  if (!map || !maps || !bounds) return () => {};
  map.fitBounds(bounds, padding);
  const listener = maps.event.addListenerOnce(map, 'bounds_changed', () => {
    if (map.getZoom() > maxZoom) map.setZoom(maxZoom);
  });
  return () => maps.event.removeListener(listener);
}