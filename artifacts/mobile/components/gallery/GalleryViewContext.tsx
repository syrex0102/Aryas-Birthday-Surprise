import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

type GalleryViewContextValue = {
  mode: GalleryViewMode;
  setMode: React.Dispatch<React.SetStateAction<GalleryViewMode>>;
};

export type GalleryViewMode = 'slideshow' | 'collage' | 'masonry' | 'prints';

const STORAGE_KEY = 'arya-birthday-gallery-view-v1';
const GalleryViewContext = createContext<GalleryViewContextValue | null>(null);

function isGalleryViewMode(value: string | null): value is GalleryViewMode {
  return value === 'slideshow' || value === 'collage' || value === 'masonry' || value === 'prints';
}

export function GalleryViewProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<GalleryViewMode>('slideshow');
  const [storageLoaded, setStorageLoaded] = useState(false);
  const changedBeforeLoad = useRef(false);

  useEffect(() => {
    let isCurrent = true;

    AsyncStorage.getItem(STORAGE_KEY)
      .then((savedMode) => {
        if (isCurrent && !changedBeforeLoad.current && isGalleryViewMode(savedMode)) {
          setModeState(savedMode);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (isCurrent) setStorageLoaded(true);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  const setMode = useCallback<React.Dispatch<React.SetStateAction<GalleryViewMode>>>((nextMode) => {
    changedBeforeLoad.current = true;
    setModeState(nextMode);
  }, []);

  useEffect(() => {
    if (!storageLoaded) return;
    AsyncStorage.setItem(STORAGE_KEY, mode).catch(() => undefined);
  }, [mode, storageLoaded]);

  const value = useMemo(() => ({ mode, setMode }), [mode, setMode]);

  return <GalleryViewContext.Provider value={value}>{children}</GalleryViewContext.Provider>;
}

export function useGalleryView() {
  const context = useContext(GalleryViewContext);
  if (!context) {
    throw new Error('useGalleryView must be used within a GalleryViewProvider');
  }
  return context;
}
