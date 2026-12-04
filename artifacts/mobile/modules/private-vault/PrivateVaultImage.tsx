import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { usePrivateAccess } from './PrivateAccessContext';

type Props = Omit<React.ComponentProps<typeof Image>, 'source' | 'cachePolicy' | 'style' | 'onError'> & {
  assetId: string;
  style?: StyleProp<ViewStyle>;
  onError?: () => void;
};

export default function PrivateVaultImage({ assetId, style, onLoad, onError, ...props }: Props) {
  const { unlocked, loadPrivateImage, getCachedPrivateImageUri } = usePrivateAccess();
  const [uri, setUri] = useState<string | null>(() =>
    unlocked ? getCachedPrivateImageUri(assetId) : null,
  );
  const [failed, setFailed] = useState(false);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    let active = true;
    const syncUri = unlocked ? getCachedPrivateImageUri(assetId) : null;
    setUri(syncUri);
    setFailed(false);
    if (!unlocked) return () => {
      active = false;
    };

    void loadPrivateImage(assetId).then((loadedUri) => {
      if (active) setUri((current) => (current === loadedUri ? current : loadedUri));
    }).catch((error: unknown) => {
      if (!active) return;
      setFailed(true);
      onErrorRef.current?.();
    });

    return () => {
      active = false;
    };
  }, [assetId, getCachedPrivateImageUri, loadPrivateImage, unlocked]);

  if (!uri || failed) {
    return (
      <View style={[style, styles.placeholder]}>
        {failed ? null : <ActivityIndicator size="small" color="#FFB8D3" />}
      </View>
    );
  }

  return (
    <View style={style}>
      <Image
        {...props}
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        cachePolicy="none"
        onLoad={onLoad}
        onError={() => {
          setFailed(true);
          onErrorRef.current?.();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#241327',
  },
});
