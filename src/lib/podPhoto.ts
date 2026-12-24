import { launchCamera, launchImageLibrary } from 'react-native-image-picker';

export const MAX_POD_PHOTO_BYTES = 5 * 1024 * 1024;

export async function capturePodPhoto(source: 'camera' | 'gallery') {
  const result = source === 'camera'
    ? await launchCamera({ mediaType: 'photo', cameraType: 'back', quality: 0.8, includeBase64: false, saveToPhotos: false })
    : await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.8, includeBase64: false });
  if (result.didCancel) return null;
  if (result.errorCode) throw new Error(result.errorMessage || 'Could not open photo capture');
  const asset = result.assets?.[0];
  if (!asset?.uri) throw new Error('Could not read the selected photo');
  if (asset.fileSize != null && asset.fileSize > MAX_POD_PHOTO_BYTES) throw new Error('Proof image must be 5 MB or smaller');
  return asset;
}
