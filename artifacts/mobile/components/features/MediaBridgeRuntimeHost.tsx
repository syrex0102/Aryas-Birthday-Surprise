import React, { useEffect } from 'react';
import { useOptionalPrivateSpace } from '@/context/PrivateSpaceContext';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import {
  bindMediaBridgeAdapter,
  handleInboundBridgeSignal,
  kickMediaBridgeQueue,
} from '@/services/transfer/transferCoordinator';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';

/**
 * Global coordinator connecting `PrivateSpaceContext`'s encrypted Signal Realtime channel
 * and attachment relay with the Arya Media Bridge queue & Private Cinema stream engine.
 */
export function MediaBridgeRuntimeHost() {
  const { unlocked } = usePrivateAccess();
  const privateSpace = useOptionalPrivateSpace();

  useEffect(() => {
    if (!unlocked || !privateSpace?.identity) {
      bindMediaBridgeAdapter(null);
      return;
    }

    const identity = privateSpace.identity;
    bindMediaBridgeAdapter({
      vaultId: identity.vaultId,
      deviceId: identity.deviceId,
      ownerRole: identity.role === 'paired' ? 'paired' : 'primary',
      isOnline: () => privateSpace.connectionState !== 'offline',
      sendSignal: (payload) => privateSpace.broadcastBridgeSignal(payload),
      uploadEncryptedFile: (params) => privateSpace.uploadEncryptedAttachmentFile(params),
      downloadEncryptedFile: (att) => privateSpace.downloadEncryptedAttachmentFile(att),
    });

    const unsubSignal = privateSpace.registerBridgeSignalListener((payload) => {
      void handleInboundBridgeSignal(payload);
    });
    const unsubNet = AaruAudioSystem.subscribeNetworkRouteChanges(() => {
      void kickMediaBridgeQueue();
    });

    void kickMediaBridgeQueue();

    return () => {
      unsubSignal();
      unsubNet();
      bindMediaBridgeAdapter(null);
    };
  }, [privateSpace, unlocked]);

  return null;
}
