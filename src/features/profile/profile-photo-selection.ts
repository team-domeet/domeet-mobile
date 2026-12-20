import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';

const maxPhotoBytes = 10 * 1024 * 1024;

export async function prepareProfilePhoto(asset: ImagePickerAsset) {
  let file = asset.file ?? new File(asset.uri);
  if (!file.size || Math.max(file.size, asset.fileSize ?? 0) > maxPhotoBytes) {
    throw new Error('사진은 10MB 이하로 선택해 주세요.');
  }
  const mime = (asset.mimeType || file.type || '').toLowerCase();
  const extension = (asset.fileName ?? asset.uri).split('.').pop()?.toLowerCase();
  let uri = asset.uri;
  if (['image/heic', 'image/heif'].includes(mime) || ['heic', 'heif'].includes(extension ?? '')) {
    const context = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > 1600) {
      context.resize(asset.width >= asset.height ? { width: 1600, height: null } : { width: null, height: 1600 });
    }
    const image = await context.renderAsync();
    const converted = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
    uri = converted.uri;
    file = new File(uri);
  } else if (!['image/jpeg', 'image/png'].includes(mime)) {
    throw new Error('JPEG, PNG 또는 HEIC 사진을 선택해 주세요.');
  }
  if (!file.size || file.size > maxPhotoBytes) {
    throw new Error('사진은 10MB 이하로 선택해 주세요.');
  }
  return { uri, file };
}
