import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';
import FlowerStudioExperience from '@/components/flowers/FlowerStudioExperience';

export default function FlowerStudioScreen() {
  const { giftId } = useLocalSearchParams<{ giftId?: string }>();
  const cleanGiftId = typeof giftId === 'string' && /^[a-zA-Z0-9_-]{3,40}$/.test(giftId) ? giftId : undefined;
  return (
    <PrivateContentGate>
      <FlowerStudioExperience initialGiftId={cleanGiftId} />
    </PrivateContentGate>
  );
}
