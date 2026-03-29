export function galleryPublicUrl(albumId: string, relativePath: string): string {
  const parts = relativePath.split('/').filter(Boolean);
  if (parts.length === 0) return `/galleries/${encodeURIComponent(albumId)}`;
  return `/galleries/${encodeURIComponent(albumId)}/${parts.map(encodeURIComponent).join('/')}`;
}
