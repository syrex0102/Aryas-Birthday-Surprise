import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'arya-birthday-bookmarked-items-v1';
const LEGACY_STORAGE_KEY = 'arya-birthday-liked-items-v1';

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

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const current = await AsyncStorage.getItem(STORAGE_KEY);
        if (current) {
          const parsed = JSON.parse(current) as { letter?: number[]; shayari?: number[] };
          if (mounted) {
            setBookmarks({ letter: new Set(parsed.letter || []), shayari: new Set(parsed.shayari || []) });
          }
          return;
        }

        const legacy = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
        if (!legacy) return;
        const parsed = JSON.parse(legacy) as { letter?: number[]; shayari?: number[] };
        const migrated = {
          letter: Array.from(new Set(parsed.letter || [])),
          shayari: Array.from(new Set(parsed.shayari || [])),
        };
        if (mounted) {
          setBookmarks({ letter: new Set(migrated.letter), shayari: new Set(migrated.shayari) });
        }
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      } catch (error) {
        console.warn('Saved bookmarks could not be loaded:', error);
      }
      finally {
        if (mounted) setIsLoaded(true);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const toggleBookmark = useCallback((kind: BookmarkKind, id: number) => {
    setBookmarks((previous) => {
      const nextSet = new Set(previous[kind]);
      if (nextSet.has(id)) nextSet.delete(id);
      else nextSet.add(id);
      const next = { ...previous, [kind]: nextSet };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
        letter: Array.from(next.letter),
        shayari: Array.from(next.shayari),
      })).catch((error) => console.warn('Saved bookmarks could not be stored:', error));
      return next;
    });
  }, []);

  const replaceBookmarkedIds = useCallback((ids: { letter: number[]; shayari: number[] }) => {
    const next = {
      letter: new Set(ids.letter),
      shayari: new Set(ids.shayari),
    };
    setBookmarks(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
      letter: ids.letter,
      shayari: ids.shayari,
    })).catch((error) => console.warn('Saved bookmarks could not be stored:', error));
  }, []);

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
