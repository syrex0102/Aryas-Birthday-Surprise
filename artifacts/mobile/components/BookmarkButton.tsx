import React from 'react';
import { Platform, StyleProp, TouchableOpacity, ViewStyle } from 'react-native';
import { FontAwesome } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLikes } from '@/context/LikesContext';

type BookmarkKind = 'letter' | 'shayari';

interface BookmarkButtonProps {
  kind: BookmarkKind;
  id: number;
  title: string;
  iconSize?: number;
  buttonStyle?: StyleProp<ViewStyle>;
}

export default function BookmarkButton({
  kind,
  id,
  title,
  iconSize = 16,
  buttonStyle,
}: BookmarkButtonProps) {
  const { isLiked, toggleLike } = useLikes();
  const isBookmarked = isLiked(kind, id);
  const itemType = kind === 'letter' ? 'letter' : 'shayari';

  return (
    <TouchableOpacity
      style={buttonStyle}
      activeOpacity={0.75}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${isBookmarked ? 'Remove bookmark for' : 'Bookmark'} ${itemType}: ${title}`}
      accessibilityState={{ selected: isBookmarked }}
      onPress={(event) => {
        event.stopPropagation();
        if (Platform.OS !== 'web') Haptics.selectionAsync();
        toggleLike(kind, id);
      }}
    >
      <FontAwesome
        name={isBookmarked ? 'bookmark' : 'bookmark-o'}
        size={iconSize}
        color={isBookmarked ? '#F4A8C3' : '#C7AFC1'}
      />
    </TouchableOpacity>
  );
}
