import { useEffect, useRef, useState } from 'react';
import {
  clearGoogleOverlays,
  fitBoundsWithMaxZoom,
  getGoogleMapsApiKey,
  googleMapInteractionOptions,
  loadGoogleMaps,
} from '../../utils/loadGoogleMaps';

const DEFAULT_CENTER = { lat: 28.594, lng: 77.0255 };
const DEFAULT_ZOOM = 12;

export default function MachineTrackingMap({ machines = [], focusId, height = 380 }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlaysRef = useRef([]);
  const focusRef = useRef(focusId);
  const [mapError, setMapError] = useState('');
  const [mapsReady, setMapsReady] = useState(false);

  focusRef.current = focusId;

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

    clearGoogleOverlays(overlaysRef.current);

    const pts = machines.filter(
      (m) => Number.isFinite(m.latitude) && Number.isFinite(m.longitude),
    );

    if (!pts.length) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
      return;
    }

    const bounds = new maps.LatLngBounds();

    pts.forEach((m) => {
      const lat = Number(m.latitude);
      const lng = Number(m.longitude);
      bounds.extend({ lat, lng });
      const isFocus = focusRef.current && m.machineId === focusRef.current;
      const marker = new maps.Marker({
        position: { lat, lng },
        map,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: isFocus ? 11 : 8,
          fillColor: isFocus ? '#a78bfa' : '#60a5fa',
          fillOpacity: 0.95,
          strokeColor: isFocus ? '#5b21b6' : '#2563eb',
          strokeWeight: isFocus ? 3 : 2,
        },
      });
      const info = new maps.InfoWindow({
        content: `<strong>${m.machineId}</strong><br/>${m.machineName || ''}<br/>${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      });
      marker.addListener('click', () => info.open({ map, anchor: marker }));
      overlaysRef.current.push(marker);
    });

    if (focusRef.current) {
      const f = pts.find((m) => m.machineId === focusRef.current);
      if (f) {
        map.setCenter({ lat: Number(f.latitude), lng: Number(f.longitude) });
        map.setZoom(16);
        return;
      }
    }

    return fitBoundsWithMaxZoom(map, bounds, { top: 36, right: 36, bottom: 36, left: 36 }, 15);
  }, [machines, focusId, mapsReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => {
      window.google?.maps?.event?.trigger(map, 'resize');
    }, 120);
    return () => clearTimeout(t);
  }, [height, machines.length, mapsReady]);

  return (
    <div className="sweep-machine-map">
      {mapError ? (
        <p className="live-map-list__empty" style={{ padding: '0.5rem' }}>
          {mapError}
        </p>
      ) : null}
      <div ref={containerRef} className="sweep-machine-map__canvas" style={{ height, width: '100%' }} />
    </div>
  );
}