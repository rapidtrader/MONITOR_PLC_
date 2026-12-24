import { useEffect, useRef, useState } from 'react';
import {
  getGoogleMapsApiKey,
  googleMapInteractionOptions,
  loadGoogleMaps,
} from '../../utils/loadGoogleMaps';

const DEFAULT_CENTER = { lat: 30.34, lng: 76.39 };
const DEFAULT_ZOOM = 14;

function clearOverlays(overlays) {
  overlays.forEach((o) => {
    if (o?.setMap) o.setMap(null);
  });
  overlays.length = 0;
}

export default function VehicleHistoryMap({ points = [], activeIndex = 0, height = 380 }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlaysRef = useRef([]);
  const [mapError, setMapError] = useState('');
  const [mapsReady, setMapsReady] = useState(false);

  useEffect(() => {
    const key = getGoogleMapsApiKey();
    if (!key) {
      setMapError('Set VITE_GOOGLE_MAPS_API_KEY in frontend/.env and restart npm run dev.');
      return undefined;
    }
    let cancelled = false;
    loadGoogleMaps(key)
      .then((maps) => {
        if (cancelled || !containerRef.current || mapRef.current) return;
        const map = new maps.Map(containerRef.current, {
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          mapTypeControl: true,
          streetViewControl: false,
          fullscreenControl: true,
          zoomControl: true,
          ...googleMapInteractionOptions,
        });
        mapRef.current = map;
        setMapsReady(true);
        setMapError('');
      })
      .catch((e) => {
        if (!cancelled) setMapError(e.message || 'Google Maps could not load');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!map || !maps || !mapsReady) return;

    clearOverlays(overlaysRef.current);

    const valid = points.filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
    if (!valid.length) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
      return;
    }

    const trail = valid.slice(0, activeIndex + 1).map((p) => ({ lat: p.latitude, lng: p.longitude }));
    if (trail.length > 1) {
      const line = new maps.Polyline({
        path: trail,
        strokeColor: '#7c3aed',
        strokeOpacity: 0.85,
        strokeWeight: 4,
        geodesic: true,
      });
      line.setMap(map);
      overlaysRef.current.push(line);
    }

    const cur = valid[Math.min(activeIndex, valid.length - 1)];
    if (cur) {
      const lat = cur.latitude;
      const lng = cur.longitude;
      const marker = new maps.Marker({
        position: { lat, lng },
        map,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#a78bfa',
          fillOpacity: 0.95,
          strokeColor: '#5b21b6',
          strokeWeight: 3,
        },
      });
      const info = new maps.InfoWindow({
        content: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      });
      marker.addListener('click', () => info.open({ map, anchor: marker }));
      overlaysRef.current.push(marker);

      const zoom = map.getZoom();
      map.setCenter({ lat, lng });
      if (zoom < 14) map.setZoom(14);
    }
  }, [points, activeIndex, mapsReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => {
      window.google?.maps?.event?.trigger(map, 'resize');
    }, 120);
    return () => clearTimeout(t);
  }, [height, points.length, mapsReady]);

  return (
    <div className="vehicle-history-map" style={{ height, width: '100%' }}>
      {mapError ? (
        <p className="live-map-list__empty" style={{ padding: '0.5rem' }}>
          {mapError}
        </p>
      ) : null}
      <div ref={containerRef} style={{ height: '100%', width: '100%' }} aria-label="Vehicle history map" />
    </div>
  );
}