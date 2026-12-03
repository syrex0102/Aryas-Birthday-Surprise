import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'arya-birthday-liked-items-v2';
const LEGACY_STORAGE_KEY = 'arya-birthday-liked-items-v1';

export type LikedKind = 'letter' | 'shayari' | 'photo';

interface LikesState {
  letter: Set<number>;
  shayari: Set<number>;
  photo: Set<number>;
}

interface LikesContextValue {
  isLiked: (kind: LikedKind, id: number) => boolean;
  toggleLike: (kind: LikedKind, id: number) => void;
  replaceLikedIds: (ids: { letter: number[]; shayari: number[]; photo: number[] }) => void;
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
        const current = await AsyncStorage.getItem(STORAGE_KEY);
        const legacy = current ? null : await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
        const raw = current || legacy;
        if (raw) {
          const parsed = JSON.parse(raw) as { letter?: number[]; shayari?: number[]; photo?: number[] };
          const migratedLikes = {
            letter: current ? parsed.letter || [] : [],
            shayari: current ? parsed.shayari || [] : [],
            photo: parsed.photo || [],
          };
          setLikes({
            letter: new Set(migratedLikes.letter),
            shayari: new Set(migratedLikes.shayari),
            photo: new Set(migratedLikes.photo),
          });
          if (!current) await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(migratedLikes));
        }
      } catch (error) {
        console.warn('Saved likes could not be loaded:', error);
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
    ).catch((error) => console.warn('Saved likes could not be stored:', error));
  }, []);

  const replaceLikedIds = useCallback((ids: { letter: number[]; shayari: number[]; photo: number[] }) => {
    const next = {
      letter: new Set(ids.letter),
      shayari: new Set(ids.shayari),
      photo: new Set(ids.photo),
    };
    setLikes(next);
    persist(next);
  }, [persist]);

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
    () => ({ isLiked, toggleLike, replaceLikedIds, likedIds, isLoaded }),
    [isLiked, toggleLike, replaceLikedIds, likedIds, isLoaded]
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
