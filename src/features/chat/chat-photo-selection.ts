import { File } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';

export const maxChatPhotos = 10;
export const maxChatPhotoBytes = 10 * 1024 * 1024;

export class ChatPhotoSelectionError extends Error {}

export function prepareChatPhotos(assets: readonly ImagePickerAsset[]) {
  if (assets.length < 1 || assets.length > maxChatPhotos) {
    throw new ChatPhotoSelectionError('사진은 1장부터 10장까지 선택해 주세요.');
  }

  return assets.map((asset) => {
    const file = asset.file ?? new File(asset.uri);
    const bytes = asset.fileSize ?? file.size;
    if (bytes > maxChatPhotoBytes || file.size > maxChatPhotoBytes) {
      throw new ChatPhotoSelectionError('각 사진은 10MB 이하로 선택해 주세요.');
    }
    if (!bytes || !file.size) throw new ChatPhotoSelectionError('열 수 없는 사진이 있어요. 다시 선택해 주세요.');
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      throw new ChatPhotoSelectionError('JPEG 또는 PNG 사진을 선택해 주세요.');
    }
    return { file, uri: asset.uri };
  });
}
