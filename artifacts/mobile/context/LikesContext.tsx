import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { loadSavedUserState, saveLikes } from '@/modules/private-vault/SavedUserStateStorage';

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
  const { unlocked } = usePrivateAccess();

  useEffect(() => {
    let active = true;
    setLikes({ letter: new Set(), shayari: new Set(), photo: new Set() });
    setIsLoaded(false);
    if (!unlocked) return () => { active = false; };

    void loadSavedUserState().then(({ likes: saved }) => {
      if (!active) return;
      setLikes({
        letter: new Set(saved.letter),
        shayari: new Set(saved.shayari),
        photo: new Set(saved.photo),
      });
      setIsLoaded(true);
    }).catch((error: unknown) => {
      if (active) console.warn('Saved likes could not be loaded:', error);
    });
    return () => { active = false; };
  }, [unlocked]);

  const persist = useCallback((next: LikesState) => {
    void saveLikes({
      letter: Array.from(next.letter),
      shayari: Array.from(next.shayari),
      photo: Array.from(next.photo),
    }).catch((error: unknown) => console.warn('Saved likes could not be stored:', error));
  }, []);

  const replaceLikedIds = useCallback((ids: { letter: number[]; shayari: number[]; photo: number[] }) => {
    if (!unlocked || !isLoaded) return;
    const next = {
      letter: new Set(ids.letter),
      shayari: new Set(ids.shayari),
      photo: new Set(ids.photo),
    };
    setLikes(next);
    persist(next);
  }, [isLoaded, persist, unlocked]);

  const toggleLike = useCallback(
    (kind: LikedKind, id: number) => {
      if (!unlocked || !isLoaded) return;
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
    [isLoaded, persist, unlocked]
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
