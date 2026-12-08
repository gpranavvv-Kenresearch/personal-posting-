import fs from 'node:fs';

type SocialPlatform = 'x' | 'facebook' | 'instagram' | 'linkedin';
type SocialImageRow = {
  rowIndex: number;
  socialPostImagePath?: string;
  imagesUrl?: string;
};

/** Use only media already recorded in the platform's sheet tab. */
export async function ensureApprovedSocialImage(row: SocialImageRow, platform: SocialPlatform): Promise<string> {
  const localPath = row.socialPostImagePath?.trim();
  if (localPath && fs.existsSync(localPath)) return localPath;

  const imageUrl = row.imagesUrl?.trim();
  if (imageUrl && /^https?:\/\//i.test(imageUrl)) return imageUrl;

  throw new Error(`${platform} row ${row.rowIndex}: no existing image in Social Post Image Path or Images URL; generation is disabled`);
}
