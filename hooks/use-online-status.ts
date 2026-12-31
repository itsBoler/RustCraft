'use client';

import { useEffect, useState } from 'react';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const sync = () => setIsOnline(navigator.onLine);
    const raf = window.requestAnimationFrame(sync);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  return isOnline;
}
