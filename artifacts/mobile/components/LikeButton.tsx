import React, { useRef } from 'react';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';
import { Animated, Platform, StyleProp, TouchableOpacity, ViewStyle } from 'react-native';
import AppIcon from '@/components/AppIcon';
import * as Haptics from 'expo-haptics';
import { LikedKind, useLikes } from '@/context/LikesContext';

interface LikeButtonProps {
  kind: LikedKind;
  id: number;
  title: string;
  iconSize?: number;
  buttonStyle?: StyleProp<ViewStyle>;
  inactiveColor?: string;
}

export default React.memo(function LikeButton({ kind, id, title, iconSize = 16, buttonStyle, inactiveColor }: LikeButtonProps) {
  const theme = useSanctuaryTheme();
  const resolvedInactive = inactiveColor ?? (theme.isLight ? theme.textSecondary : '#FFE5F1');
  const resolvedActive = theme.isLight ? theme.accentPrimary : '#FF5FA5';
  const { isLiked, toggleLike } = useLikes();
  const liked = isLiked(kind, id);
  const scaleAnim = useRef(new Animated.Value(1)).current;

  return (
    <TouchableOpacity
      style={buttonStyle}
      activeOpacity={0.8}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${liked ? 'Unlike' : 'Like'} ${title}`}
      accessibilityState={{ selected: liked }}
      onPress={(event) => {
        event.stopPropagation();
        if (Platform.OS !== 'web') Haptics.selectionAsync();
        toggleLike(kind, id);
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
          name={liked ? 'heart-filled' : 'heart'}
          size={Math.max(iconSize, 16)}
          color={liked ? resolvedActive : resolvedInactive}
        />
      </Animated.View>
    </TouchableOpacity>
  );
});
