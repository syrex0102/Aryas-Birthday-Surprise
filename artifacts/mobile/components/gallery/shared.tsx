import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import AppIcon from '@/components/AppIcon';
import { GlassView } from '@/components/Glass';
import type { GalleryItem } from '@/modules/private-vault/types';
import PrivateVaultImage from '@/modules/private-vault/PrivateVaultImage';
import { useSanctuaryTheme } from '@/services/theme/sanctuaryThemeTokens';

export const MAX_CONTENT_WIDTH = 560;
export const PAGE_PADDING = 18;
export const SERIF = Platform.OS === 'ios' ? 'Georgia' : 'serif';

export type OpenPhoto = (item: GalleryItem) => void;

export function selectionFeedback() {
  if (Platform.OS !== 'web') {
    void Haptics.selectionAsync().catch(() => undefined);
  }
}

/** Square keepsake art keeps its full frame; compact layouts can contain tall portraits too. */
export function isContained(item: GalleryItem, containPortraits = false) {
  return item.category === 'Keepsakes' || item.aspect >= 2 || (containPortraits && item.aspect >= 1.2);
}

/** Fills its parent with the photo. Contained art gets a blurred copy behind it. */
export const Photo = React.memo(function Photo({
  item,
  transition = 250,
  onLoad,
  onError,
  containPortraits = false,
  priority = 'normal',
}: {
  item: GalleryItem;
  transition?: number;
  onLoad?: () => void;
  onError?: () => void;
  containPortraits?: boolean;
  priority?: 'low' | 'normal' | 'high';
}) {
  const [failedPhotoId, setFailedPhotoId] = React.useState<number | null>(null);
  const imageFailed = failedPhotoId === item.id;
  const handleError = () => {
    setFailedPhotoId(item.id);
    onError?.();
  };

  if (imageFailed) {
    return (
      <View
        style={[StyleSheet.absoluteFill, styles.photoFallback]}
        accessibilityRole="image"
        accessibilityLabel={`${item.title} could not be loaded`}
      >
        <AppIcon name="image" size={28} color="#FFB8D3" />
        <Text style={styles.photoFallbackText}>This moment is unavailable</Text>
      </View>
    );
  }

  const androidOpaqueFormat = Platform.OS === 'android' && item.category !== 'Keepsakes' ? 'rgb' : 'argb';
  const effectiveTransition =
    transition === 0 ? 0 : Platform.OS === 'android' ? Math.min(transition, 80) : transition;

  if (isContained(item, containPortraits)) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.photoBackground]}>
        {Platform.OS !== 'android' && (
          <PrivateVaultImage
            assetId={item.assetId}
            style={[StyleSheet.absoluteFill, { opacity: 0.34 }]}
            contentFit="cover"
            blurRadius={28}
            priority="low"
          />
        )}
        <PrivateVaultImage
          assetId={item.assetId}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          transition={effectiveTransition}
          allowDownscaling
          decodeFormat={androidOpaqueFormat}
          recyclingKey={String(item.id)}
          priority={priority}
          accessibilityLabel={item.title}
          onLoad={onLoad}
          onError={handleError}
        />
      </View>
    );
  }

  return (
    <PrivateVaultImage
      assetId={item.assetId}
      style={[StyleSheet.absoluteFill, styles.photoBackground]}
      contentFit="cover"
      contentPosition={item.focus ? { top: item.focus, left: '50%' } : 'top'}
      transition={effectiveTransition}
      allowDownscaling
      decodeFormat={androidOpaqueFormat}
      recyclingKey={String(item.id)}
      priority={priority}
      accessibilityLabel={item.title}
      onLoad={onLoad}
      onError={handleError}
    />
  );
});

export const GlassIconButton = React.memo(function GlassIconButton({
  label,
  onPress,
  children,
  size = 44,
  active = false,
  disabled = false,
  style,
}: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
  size?: number;
  active?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useSanctuaryTheme();
  const tintColor = active
    ? theme.isLight
      ? 'rgba(219, 39, 119, 0.94)'
      : 'rgba(219, 39, 119, 0.80)'
    : theme.isLight
      ? 'rgba(255, 245, 250, 0.94)'
      : 'rgba(18, 4, 30, 0.58)';
  const borderColor = active
    ? theme.isLight
      ? 'rgba(190, 24, 93, 0.58)'
      : 'rgba(255, 195, 226, 0.5)'
    : theme.isLight
      ? 'rgba(162, 62, 118, 0.28)'
      : 'rgba(255, 224, 240, 0.24)';

  return (
    <Pressable
      onPress={() => {
        selectionFeedback();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      hitSlop={10}
      style={({ pressed }) => [
        {
          opacity: disabled ? 0.4 : 1,
          transform: [{ scale: pressed ? 0.88 : 1 }],
        },
        style,
      ]}
    >
      <GlassView
        radius={size / 2}
        intensity={45}
        tintColor={tintColor}
        style={{
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          borderColor,
        }}
      >
        {children}
      </GlassView>
    </Pressable>
  );
});

export const HeartButton = React.memo(function HeartButton({
  liked,
  label,
  onPress,
  size = 38,
  style,
}: {
  liked: boolean;
  label: string;
  onPress: () => void;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useSanctuaryTheme();
  const iconColor = liked
    ? '#FFFFFF'
    : theme.isLight
      ? theme.accentSecondary
      : '#FFEAF3';

  return (
    <GlassIconButton
      size={size}
      active={liked}
      label={liked ? `Unlike ${label}` : `Like ${label}`}
      onPress={onPress}
      style={style}
    >
      <AppIcon name={liked ? 'heart-filled' : 'heart'} size={Math.round(size * 0.46)} color={iconColor} />
    </GlassIconButton>
  );
});

export const SectionHeading = React.memo(function SectionHeading({
  eyebrow,
  title,
  accent,
  note,
}: {
  eyebrow: string;
  title: string;
  accent?: string;
  note?: string;
}) {
  const theme = useSanctuaryTheme();
  const eyebrowColor = theme.isLight ? theme.goldAccent : '#F5D28A';
  const titleColor = theme.isLight ? theme.textPrimary : '#FFF8F2';
  const accentColor = theme.isLight ? theme.accentSecondary : '#FF9AC8';
  const noteColor = theme.isLight ? theme.textSecondary : 'rgba(232, 206, 224, 0.78)';
  return (
    <View style={styles.heading}>
      <View style={styles.eyebrowRow}>
        <Text style={[styles.eyebrowStar, { color: eyebrowColor }]}>✦</Text>
        <Text style={[styles.eyebrow, { color: eyebrowColor }]}>{eyebrow}</Text>
      </View>
      <Text style={[styles.title, { color: titleColor }]}>
        {title}
        {accent ? <Text style={[styles.titleAccent, { color: accentColor }]}> {accent}</Text> : null}
      </Text>
      {note ? <Text style={[styles.note, { color: noteColor }]}>{note}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  photoBackground: {
    backgroundColor: '#1B0726',
  },
  photoFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
    backgroundColor: '#1B0726',
  },
  photoFallbackText: {
    color: '#FFEAF3',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  heading: {
    gap: 5,
    paddingHorizontal: 2,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrowStar: {
    color: '#F5D28A',
    fontSize: 9,
  },
  eyebrow: {
    color: '#F5D28A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
  },
  title: {
    color: '#FFF8F2',
    fontSize: 25,
    lineHeight: 31,
    fontWeight: '700',
    fontFamily: SERIF,
    letterSpacing: -0.2,
  },
  titleAccent: {
    color: '#FF9AC8',
    fontStyle: 'italic',
  },
  note: {
    color: 'rgba(232, 206, 224, 0.72)',
    fontSize: 12.5,
    lineHeight: 18.5,
    marginTop: 1,
  },
});
