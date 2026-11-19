import TabScene from '@/components/TabScene';
import GalleryExperience from '@/components/GalleryExperience';

function GalleryScreenContent() {
  return <GalleryExperience />;
}

export default function GalleryScreen() {
  return (
    <TabScene>
      <GalleryScreenContent />
    </TabScene>
  );
}
