import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { useQuery } from '@tanstack/react-query';
import { imgUrl } from './client';

const headers = { 'User-Agent': 'VeggieAI-Mobile/1.0 (+https://veggie-gold.vercel.app/)' };

async function cacheRecipeImage(uri) {
  const parts = encodeURIComponent(uri).replace(/~/g, '%7E').replace(/%/g, '~').match(/.{1,96}/g);
  const name = parts.pop();
  const directory = new Directory(Paths.cache, 'veggie-recipe-images', ...parts);
  const file = new File(directory, name + '.img');
  if (file.exists && file.size > 0) return file.uri;

  directory.create({ intermediates: true, idempotent: true });
  const partial = new File(directory, name + '.part');
  try {
    const response = await fetch(uri, { headers });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
      throw new Error('Chưa tải được ảnh món.');
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.byteLength) throw new Error('Ảnh món bị trống.');
    await partial.write(bytes);
    await partial.move(file);
  } catch (error) {
    if (partial.exists) partial.delete();
    throw error;
  }
  return file.uri;
}

export function useRecipeImage(value) {
  const uri = imgUrl(value);
  // Android's image view can still send its default User-Agent to Wikimedia.
  const download = Platform.OS === 'android' && /^https:\/\/(thumb|upload)\.wikimedia\.org\//i.test(uri ?? '');
  const query = useQuery({
    queryKey: ['recipe-image', uri],
    queryFn: () => cacheRecipeImage(uri),
    enabled: download,
    retry: false,
    staleTime: Infinity,
  });
  const resolved = download ? query.data : uri;
  return resolved ? { uri: resolved } : undefined;
}
