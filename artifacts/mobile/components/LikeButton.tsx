import React from 'react';
import { Platform, StyleProp, TouchableOpacity, ViewStyle } from 'react-native';
import AppIcon from '@/components/AppIcon';
import * as Haptics from 'expo-haptics';
import { LikedKind, useLikes } from '@/context/LikesContext';

interface LikeButtonProps {
  kind: LikedKind;
  id: number;
  title: string;
  iconSize?: number;
  buttonStyle?: StyleProp<ViewStyle>;
}

export default React.memo(function LikeButton({ kind, id, title, iconSize = 16, buttonStyle }: LikeButtonProps) {
  const { isLiked, toggleLike } = useLikes();
  const liked = isLiked(kind, id);

  return (
    <TouchableOpacity
      style={buttonStyle}
      activeOpacity={0.75}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${liked ? 'Unlike' : 'Like'} ${title}`}
      accessibilityState={{ selected: liked }}
      onPress={(event) => {
        event.stopPropagation();
        if (Platform.OS !== 'web') Haptics.selectionAsync();
        toggleLike(kind, id);
      }}
    >
      <AppIcon
        name={liked ? 'heart-filled' : 'heart'}
        size={Math.max(iconSize, 16)}
        color={liked ? '#FF5FA5' : '#FFE5F1'}
      />
    </TouchableOpacity>
  );
});
