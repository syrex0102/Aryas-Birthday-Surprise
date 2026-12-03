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
  const { unlocked, loadPrivateImage } = usePrivateAccess();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    let active = true;
    setUri(null);
    setFailed(false);
    if (!unlocked) return () => {
      active = false;
    };

    void loadPrivateImage(assetId).then((loadedUri) => {
      if (active) setUri(loadedUri);
    }).catch((error: unknown) => {
      if (!active) return;
      setFailed(true);
      onErrorRef.current?.();
    });

    return () => {
      active = false;
    };
  }, [assetId, loadPrivateImage, unlocked]);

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
