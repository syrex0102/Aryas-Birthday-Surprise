import React from 'react';
import { Platform, StyleProp, TouchableOpacity, ViewStyle } from 'react-native';
import { Feather, FontAwesome } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { BookmarkKind, useBookmarks } from '@/context/BookmarksContext';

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
  const { isBookmarked, toggleBookmark } = useBookmarks();
  const bookmarked = isBookmarked(kind, id);
  const itemType = kind === 'letter' ? 'letter' : 'shayari';

  return (
    <TouchableOpacity
      style={buttonStyle}
      activeOpacity={0.75}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${bookmarked ? 'Remove bookmark for' : 'Bookmark'} ${itemType}: ${title}`}
      accessibilityState={{ selected: bookmarked }}
      onPress={(event) => {
        event.stopPropagation();
        if (Platform.OS !== 'web') Haptics.selectionAsync();
        toggleBookmark(kind, id);
      }}
    >
      {bookmarked ? (
        <FontAwesome name="bookmark" size={Math.max(iconSize, 16)} color="#FF5FA5" />
      ) : (
        <Feather name="bookmark" size={Math.max(iconSize, 16)} color="#FFE5F1" />
      )}
    </TouchableOpacity>
  );
}
