import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'arya-birthday-liked-items-v1';

export type LikedKind = 'letter' | 'shayari' | 'photo';

interface LikesState {
  letter: Set<number>;
  shayari: Set<number>;
  photo: Set<number>;
}

interface LikesContextValue {
  isLiked: (kind: LikedKind, id: number) => boolean;
  toggleLike: (kind: LikedKind, id: number) => void;
  likedIds: { letter: number[]; shayari: number[]; photo: number[] };
  isLoaded: boolean;
}

const LikesContext = createContext<LikesContextValue | undefined>(undefined);

export function LikesProvider({ children }: { children: React.ReactNode }) {
  const [likes, setLikes] = useState<LikesState>({ letter: new Set(), shayari: new Set(), photo: new Set() });
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { letter?: number[]; shayari?: number[]; photo?: number[] };
          setLikes({
            letter: new Set(parsed.letter || []),
            shayari: new Set(parsed.shayari || []),
            photo: new Set(parsed.photo || []),
          });
        }
      } catch (e) {
        // Ignore corrupt storage, start fresh.
      } finally {
        setIsLoaded(true);
      }
    })();
  }, []);

  const persist = useCallback((next: LikesState) => {
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        letter: Array.from(next.letter),
        shayari: Array.from(next.shayari),
        photo: Array.from(next.photo),
      })
    ).catch(() => {});
  }, []);

  const toggleLike = useCallback(
    (kind: LikedKind, id: number) => {
      setLikes((prev) => {
        const nextSet = new Set(prev[kind]);
        if (nextSet.has(id)) {
          nextSet.delete(id);
        } else {
          nextSet.add(id);
        }
        const next = { ...prev, [kind]: nextSet };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const isLiked = useCallback((kind: LikedKind, id: number) => likes[kind].has(id), [likes]);

  const likedIds = useMemo(
    () => ({
      letter: Array.from(likes.letter),
      shayari: Array.from(likes.shayari),
      photo: Array.from(likes.photo),
    }),
    [likes]
  );

  const value = useMemo(
    () => ({ isLiked, toggleLike, likedIds, isLoaded }),
    [isLiked, toggleLike, likedIds, isLoaded]
  );

  return <LikesContext.Provider value={value}>{children}</LikesContext.Provider>;
}

export function useLikes() {
  const ctx = useContext(LikesContext);
  if (!ctx) {
    throw new Error('useLikes must be used within a LikesProvider');
  }
  return ctx;
}
