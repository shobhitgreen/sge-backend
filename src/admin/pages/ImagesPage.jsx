import { PageHeader } from '@/components/AdminLayout.jsx';
import { ImageLibrary } from '@/components/images/ImageLibrary.jsx';
import { canEditImages } from '@/lib/areas';

export function ImagesPage({ staff, searchParams }) {
  const editable = canEditImages(staff);
  return (
    <>
      <PageHeader
        title="Images"
        description="Every image is stored in small, medium and large sizes so pages load the smallest one that fits. Content screens pick images from this library."
      />
      <ImageLibrary editable={editable} collection={{ staff, params: searchParams }} />
    </>
  );
}
