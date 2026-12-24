import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { capturePodPhoto, MAX_POD_PHOTO_BYTES } from '../src/lib/podPhoto';

jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn(), launchImageLibrary: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

it('captures a camera photo without saving to the gallery or requesting base64', async () => {
  const asset = { uri: 'file:///capture.jpg', type: 'image/jpeg', fileSize: 123 };
  jest.mocked(launchCamera).mockResolvedValue({ assets: [asset] });
  await expect(capturePodPhoto('camera')).resolves.toEqual(asset);
  expect(launchCamera).toHaveBeenCalledWith(expect.objectContaining({ mediaType: 'photo', includeBase64: false, saveToPhotos: false }));
});

it('handles gallery cancellation and capture errors', async () => {
  jest.mocked(launchImageLibrary).mockResolvedValueOnce({ didCancel: true });
  await expect(capturePodPhoto('gallery')).resolves.toBeNull();
  jest.mocked(launchCamera).mockResolvedValueOnce({ errorCode: 'permission', errorMessage: 'Camera denied' });
  await expect(capturePodPhoto('camera')).rejects.toThrow('Camera denied');
});

it('rejects missing and oversized photos', async () => {
  jest.mocked(launchCamera).mockResolvedValueOnce({ assets: [{}] });
  await expect(capturePodPhoto('camera')).rejects.toThrow('Could not read');
  jest.mocked(launchCamera).mockResolvedValueOnce({ assets: [{ uri: 'file:///large.jpg', fileSize: MAX_POD_PHOTO_BYTES + 1 }] });
  await expect(capturePodPhoto('camera')).rejects.toThrow('5 MB');
});
