import { useEffect, useRef, useState } from 'react';
import {
  getGoogleMapsApiKey,
  googleMapInteractionOptions,
  isValidCoord,
  loadGoogleMaps,
  onGoogleMapsAuthFailure,
} from '../../utils/loadGoogleMaps';

const DEFAULT_CENTER = { lat: 30.59, lng: 76.35 };
const DEFAULT_ZOOM = 7;

const STATUS_COLOR = {
  RUNNING: '#22c55e',
  STOPPED: '#ef4444',
  OVERSPEED: '#f97316',
  IDLE: '#eab308',
  UNREACHABLE: '#38bdf8',
  NEW: '#94a3b8',
  INACTIVE: '#1f2937',
};

export default function FleetLiveMap({ vehicles = [], focusId, showMarkers = true, height = '100%' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const focusRef = useRef(focusId);
  const [mapError, setMapError] = useState('');
  const [mapsReady, setMapsReady] = useState(false);

  focusRef.current = focusId;

  useEffect(() => {
    const offAuth = onGoogleMapsAuthFailure((msg) => setMapError(msg));
    const key = getGoogleMapsApiKey();
    if (!key) {
      setMapError('Set VITE_GOOGLE_MAPS_API_KEY in frontend/.env and restart npm run dev.');
      return offAuth;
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
      offAuth();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!map || !maps || !mapsReady) return;

    markersRef.current.forEach((m) => {
      if (m.setMap) m.setMap(null);
    });
    markersRef.current = [];

    if (!showMarkers) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
      return;
    }

    const pts = vehicles.filter((v) => isValidCoord(v));
    if (!pts.length) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
      return;
    }

    const bounds = new maps.LatLngBounds();

    pts.forEach((v) => {
      const lat = Number(v.latitude);
      const lng = Number(v.longitude);
      bounds.extend({ lat, lng });
      const color = STATUS_COLOR[v.status] || '#6366f1';
      const focused = focusRef.current && v.deviceId === focusRef.current;
      const mid = v.machineId || v.deviceId;
      const title = v.clientName || v.machineName || mid;
      const alt = Number(v.altitude ?? 0);
      const sats = v.satellites != null ? v.satellites : '—';

      const marker = new maps.Marker({
        position: { lat, lng },
        map,
        title: String(mid),
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: focused ? 12 : 9,
          fillColor: color,
          fillOpacity: 0.92,
          strokeColor: focused ? '#5b21b6' : color,
          strokeWeight: focused ? 3 : 2,
        },
      });

      const info = new maps.InfoWindow({
        content: `<strong>Machine ID:</strong> ${mid}<br/><strong>${title}</strong>${
          v.vehiclePlateNo ? `<br/>Plate: ${v.vehiclePlateNo}` : ''
        }${v.location ? `<br/>${v.location}` : ''}<br/>${v.status} · ${v.speedKmh} km/h<br/>Alt ${alt.toFixed(0)} m · Sats ${sats}`,
      });
      marker.addListener('click', () => info.open({ map, anchor: marker }));
      markersRef.current.push(marker);

      if (focused) {
        const label = new maps.Marker({
          position: { lat, lng },
          map,
          icon: {
            path: 'M 0,0',
            scale: 0,
          },
          label: {
            text: `${v.clientName || v.machineId || v.deviceId}`,
            color: '#1e1b4b',
            fontWeight: '600',
            fontSize: '11px',
          },
        });
        markersRef.current.push(label);
      }
    });

    if (focusRef.current) {
      const f = pts.find((v) => v.deviceId === focusRef.current);
      if (f) {
        map.setCenter({ lat: Number(f.latitude), lng: Number(f.longitude) });
        map.setZoom(14);
        return;
      }
    }

    map.fitBounds(bounds, { top: 40, right: 40, bottom: 40, left: 40 });
    const listener = maps.event.addListenerOnce(map, 'bounds_changed', () => {
      if (map.getZoom() > 12) map.setZoom(12);
    });
    return () => {
      maps.event.removeListener(listener);
    };
  }, [vehicles, focusId, showMarkers, mapsReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => {
      window.google?.maps?.event?.trigger(map, 'resize');
    }, 150);
    return () => clearTimeout(t);
  }, [vehicles.length, showMarkers, mapsReady]);

  return (
    <div className="fleet-live-map" style={{ height }}>
      {mapError ? (
        <p className="live-map-list__empty" style={{ padding: '1rem' }}>
          {mapError}
        </p>
      ) : null}
      <div ref={containerRef} className="fleet-live-map__canvas" style={{ height: '100%', width: '100%' }} />
    </div>
  );
}