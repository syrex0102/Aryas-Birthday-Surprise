import TabScene from '@/components/TabScene';
import GalleryExperience from '@/components/GalleryExperience';
import PrivateContentGate from '@/modules/private-vault/PrivateContentGate';

function GalleryScreenContent() {
  return <GalleryExperience />;
}

export default function GalleryScreen() {
  return (
    <TabScene>
      <PrivateContentGate>
        <GalleryScreenContent />
      </PrivateContentGate>
    </TabScene>
  );
}
