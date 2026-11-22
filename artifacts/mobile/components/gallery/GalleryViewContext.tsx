import React, { createContext, useContext, useMemo, useState } from 'react';

type GalleryViewContextValue = {
  mode: GalleryViewMode;
  setMode: React.Dispatch<React.SetStateAction<GalleryViewMode>>;
};

export type GalleryViewMode = 'slideshow' | 'collage' | 'masonry' | 'prints';

const GalleryViewContext = createContext<GalleryViewContextValue | null>(null);

export function GalleryViewProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<GalleryViewMode>('slideshow');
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
