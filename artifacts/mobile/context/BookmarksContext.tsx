import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { loadSavedUserState, saveBookmarks } from '@/modules/private-vault/SavedUserStateStorage';

export type BookmarkKind = 'letter' | 'shayari';

type BookmarkState = { letter: Set<number>; shayari: Set<number> };

interface BookmarksContextValue {
  isBookmarked: (kind: BookmarkKind, id: number) => boolean;
  toggleBookmark: (kind: BookmarkKind, id: number) => void;
  replaceBookmarkedIds: (ids: { letter: number[]; shayari: number[] }) => void;
  bookmarkedIds: { letter: number[]; shayari: number[] };
  isLoaded: boolean;
}

const BookmarksContext = createContext<BookmarksContextValue | undefined>(undefined);

export function BookmarksProvider({ children }: { children: React.ReactNode }) {
  const [bookmarks, setBookmarks] = useState<BookmarkState>({ letter: new Set(), shayari: new Set() });
  const [isLoaded, setIsLoaded] = useState(false);
  const { unlocked } = usePrivateAccess();

  useEffect(() => {
    let mounted = true;
    setBookmarks({ letter: new Set(), shayari: new Set() });
    setIsLoaded(false);
    if (!unlocked) return () => { mounted = false; };

    void loadSavedUserState().then(({ bookmarks: saved }) => {
      if (!mounted) return;
      setBookmarks({ letter: new Set(saved.letter), shayari: new Set(saved.shayari) });
      setIsLoaded(true);
    }).catch((error: unknown) => {
      if (mounted) console.warn('Saved bookmarks could not be loaded:', error);
    });
    return () => { mounted = false; };
  }, [unlocked]);

  const toggleBookmark = useCallback((kind: BookmarkKind, id: number) => {
    if (!unlocked || !isLoaded) return;
    setBookmarks((previous) => {
      const nextSet = new Set(previous[kind]);
      if (nextSet.has(id)) nextSet.delete(id);
      else nextSet.add(id);
      const next = { ...previous, [kind]: nextSet };
      void saveBookmarks({
        letter: Array.from(next.letter),
        shayari: Array.from(next.shayari),
      }).catch((error: unknown) => console.warn('Saved bookmarks could not be stored:', error));
      return next;
    });
  }, [isLoaded, unlocked]);

  const replaceBookmarkedIds = useCallback((ids: { letter: number[]; shayari: number[] }) => {
    if (!unlocked || !isLoaded) return;
    const next = {
      letter: new Set(ids.letter),
      shayari: new Set(ids.shayari),
    };
    setBookmarks(next);
    void saveBookmarks({
      letter: ids.letter,
      shayari: ids.shayari,
    }).catch((error: unknown) => console.warn('Saved bookmarks could not be stored:', error));
  }, [isLoaded, unlocked]);

  const isBookmarked = useCallback((kind: BookmarkKind, id: number) => bookmarks[kind].has(id), [bookmarks]);
  const bookmarkedIds = useMemo(() => ({
    letter: Array.from(bookmarks.letter),
    shayari: Array.from(bookmarks.shayari),
  }), [bookmarks]);
  const value = useMemo(
    () => ({ isBookmarked, toggleBookmark, replaceBookmarkedIds, bookmarkedIds, isLoaded }),
    [isBookmarked, toggleBookmark, replaceBookmarkedIds, bookmarkedIds, isLoaded],
  );

  return <BookmarksContext.Provider value={value}>{children}</BookmarksContext.Provider>;
}

export function useBookmarks() {
  const context = useContext(BookmarksContext);
  if (!context) throw new Error('useBookmarks must be used within a BookmarksProvider');
  return context;
}
