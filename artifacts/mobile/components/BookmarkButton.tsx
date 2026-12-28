import React, { useRef } from 'react';
import { Animated, Platform, StyleProp, TouchableOpacity, ViewStyle } from 'react-native';
import AppIcon from '@/components/AppIcon';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import * as Haptics from 'expo-haptics';
import { BookmarkKind, useBookmarks } from '@/context/BookmarksContext';

interface BookmarkButtonProps {
  kind: BookmarkKind;
  id: number;
  title: string;
  iconSize?: number;
  buttonStyle?: StyleProp<ViewStyle>;
  inactiveColor?: string;
}

export default React.memo(function BookmarkButton({
  kind,
  id,
  title,
  iconSize = 16,
  buttonStyle,
  inactiveColor,
}: BookmarkButtonProps) {
  const theme = useSanctuaryTheme();
  const resolvedInactive = inactiveColor ?? (theme.isLight ? theme.textSecondary : '#FFE5F1');
  const resolvedActive = theme.isLight ? theme.accentPrimary : '#FF5FA5';
  const { isBookmarked, toggleBookmark } = useBookmarks();
  const bookmarked = isBookmarked(kind, id);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const itemType = kind === 'letter' ? 'letter' : 'shayari';

  return (
    <TouchableOpacity
      style={buttonStyle}
      activeOpacity={0.8}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${bookmarked ? 'Remove bookmark for' : 'Bookmark'} ${itemType}: ${title}`}
      accessibilityState={{ selected: bookmarked }}
      onPress={(event) => {
        event.stopPropagation();
        if (Platform.OS !== 'web') Haptics.selectionAsync();
        toggleBookmark(kind, id);
        scaleAnim.setValue(0.6);
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 3.5,
          tension: 200,
          useNativeDriver: true,
        }).start();
      }}
    >
      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
        <AppIcon
          name={bookmarked ? 'bookmark-filled' : 'bookmark'}
          size={Math.max(iconSize, 16)}
          color={bookmarked ? resolvedActive : resolvedInactive}
        />
      </Animated.View>
    </TouchableOpacity>
  );
});
