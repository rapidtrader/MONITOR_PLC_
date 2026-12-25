import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { getSocketIoConnectConfig } from '../api/client';
import { isValidCoord } from '../utils/loadGoogleMaps';

export function useGpsRealtime(deviceId) {
  const queryClient = useQueryClient();
  const [live, setLive] = useState(null);
  const did = deviceId?.trim() || '';
  const historyInvalidateTimer = useRef(null);

  useEffect(() => {
    const { url, options } = getSocketIoConnectConfig();
    const socket = io(url, options);

    const scheduleHistoryRefresh = () => {
      if (historyInvalidateTimer.current) return;
      historyInvalidateTimer.current = window.setTimeout(() => {
        historyInvalidateTimer.current = null;
        queryClient.invalidateQueries({ queryKey: ['hmi32', 'gps', 'history'] });
      }, 12_000);
    };

    const onGps = (point) => {
      if (!point?.deviceId) return;
      if (did && point.deviceId !== did) return;
      if (!isValidCoord(point)) return;
      setLive(point);
      queryClient.setQueryData(['hmi32', 'gps', 'latest', point.deviceId], point);
      scheduleHistoryRefresh();
    };

    socket.on('gps:location', onGps);
    return () => {
      socket.off('gps:location', onGps);
      socket.disconnect();
      if (historyInvalidateTimer.current) {
        window.clearTimeout(historyInvalidateTimer.current);
        historyInvalidateTimer.current = null;
      }
    };
  }, [did, queryClient]);

  return { live };
}