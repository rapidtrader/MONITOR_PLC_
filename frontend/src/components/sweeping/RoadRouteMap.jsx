import { useEffect, useRef, useState } from 'react';
import {
  clearGoogleOverlays,
  fitBoundsWithMaxZoom,
  getGoogleMapsApiKey,
  googleMapInteractionOptions,
  loadGoogleMaps,
} from '../../utils/loadGoogleMaps';

const DEFAULT_CENTER = { lat: 28.594, lng: 77.0255 };
const DEFAULT_ZOOM = 14;

export default function RoadRouteMap({
  points = [],
  previewOn = true,
  mapClickOn = true,
  readOnly = false,
  height = 320,
  onMapClick,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const overlaysRef = useRef([]);
  const clickListenerRef = useRef(null);
  const clickRef = useRef(onMapClick);
  const mapClickOnRef = useRef(mapClickOn);
  const [mapError, setMapError] = useState('');
  const [mapsReady, setMapsReady] = useState(false);

  clickRef.current = onMapClick;
  mapClickOnRef.current = mapClickOn;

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
          clickableIcons: false,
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

    if (clickListenerRef.current) {
      maps.event.removeListener(clickListenerRef.current);
      clickListenerRef.current = null;
    }
    clickListenerRef.current = map.addListener('click', (e) => {
      if (readOnly || !clickRef.current || !mapClickOnRef.current) return;
      clickRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
    });

    return () => {
      if (clickListenerRef.current) {
        maps.event.removeListener(clickListenerRef.current);
        clickListenerRef.current = null;
      }
    };
  }, [mapsReady, readOnly]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!map || !maps || !mapsReady) return;

    clearGoogleOverlays(overlaysRef.current);

    const sorted = [...points]
      .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    if (!sorted.length) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
      return undefined;
    }

    const bounds = new maps.LatLngBounds();

    sorted.forEach((p, idx) => {
      const lat = Number(p.lat);
      const lng = Number(p.lng);
      bounds.extend({ lat, lng });
      const marker = new maps.Marker({
        position: { lat, lng },
        map,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 6,
          fillColor: '#a78bfa',
          fillOpacity: 0.9,
          strokeColor: '#5b21b6',
          strokeWeight: 2,
        },
      });
      const info = new maps.InfoWindow({
        content: `Point ${idx + 1}<br/>${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      });
      marker.addListener('click', () => info.open({ map, anchor: marker }));
      overlaysRef.current.push(marker);
    });

    if (previewOn && sorted.length > 1) {
      const path = sorted.map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) }));
      const line = new maps.Polyline({
        path,
        strokeColor: '#6d28d9',
        strokeOpacity: 0.85,
        strokeWeight: 4,
        geodesic: true,
      });
      line.setMap(map);
      overlaysRef.current.push(line);
    }

    return fitBoundsWithMaxZoom(map, bounds, { top: 32, right: 32, bottom: 32, left: 32 }, 17);
  }, [points, previewOn, mapsReady]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (readOnly || !mapClickOn) el.style.cursor = 'default';
    else el.style.cursor = 'crosshair';
  }, [mapClickOn, readOnly, mapsReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => {
      window.google?.maps?.event?.trigger(map, 'resize');
    }, 120);
    return () => clearTimeout(t);
  }, [height, points.length, mapsReady]);

  return (
    <div className="sweep-road-map">
      {mapError ? (
        <p className="sweep-road-map__hint" style={{ color: '#b91c1c' }}>
          {mapError}
        </p>
      ) : null}
      <div
        ref={containerRef}
        className="sweep-road-map__canvas"
        style={{ height, width: '100%' }}
        aria-label="Road GPS route map"
      />
      {!readOnly && mapClickOn && !mapError && (
        <p className="sweep-road-map__hint">Tap / Click on map to add GPS points</p>
      )}
    </div>
  );
}