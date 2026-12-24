let loadPromise = null;

/** Load Maps JavaScript API once (Live Map, etc.). */
export function loadGoogleMaps(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) {
    return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY is not set'));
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
        else reject(new Error('Google Maps failed to initialize'));
      };
      script.onerror = () => reject(new Error('Failed to load Google Maps script'));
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