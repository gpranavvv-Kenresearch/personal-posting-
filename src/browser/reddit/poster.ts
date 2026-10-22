import { Page } from 'playwright';
import { injectUTM, UTM_PARAMS } from '../../utils/utm.js';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export interface RedditPostResult {
  success: boolean;
  postUrl?: string;
  error?: string;
}

/**
 * Image post on the account's own profile (u/<username>).
 * Reddit's submit page is built from web components with shifting markup, so
 * everything is located by role / visible label / placeholder text, never by
 * hashed CSS classes. Selectors are unverified against the live site.
 */
export async function postToReddit(
  page: Page,
  params: { username: string; title: string; filePath: string; body?: string; link?: string },
): Promise<RedditPostResult> {
  const { username, filePath } = params;
  const title = params.title.trim().slice(0, 300); // Reddit title cap
  const link = params.link ? injectUTM(params.link, UTM_PARAMS.Reddit) : '';

  try {
    await page.goto(`https://www.reddit.com/user/${username}/submit/?type=IMAGE`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(4000);

    // Title
    const titleBox = page.locator('textarea[name="title"], textarea[placeholder*="Title"], [placeholder^="Title"]').first();
    await titleBox.waitFor({ state: 'visible', timeout: 15000 });
    await titleBox.click();
    await page.keyboard.type(title, { delay: 30 });
    console.log('   ✅ Title typed');

    // Image: prefer a file input, fall back to the file chooser
    const fileInput = page.locator('input[type="file"]').first();
    if (await fileInput.count()) {
      await fileInput.setInputFiles(filePath);
    } else {
      const chooserP = page.waitForEvent('filechooser', { timeout: 10000 });
      await page.getByText(/upload|drag and drop|browse/i).first().click();
      await (await chooserP).setFiles(filePath);
    }
    console.log(`   ✅ Image attached: ${filePath}`);
    await sleep(5000);

    // Optional body/link, only if an editor is present on the image form
    if (params.body || link) {
      const bodyText = [params.body, link].filter(Boolean).join('\n\n');
      try {
        const bodyBox = page.locator('[contenteditable="true"]').first();
        await bodyBox.waitFor({ state: 'visible', timeout: 5000 });
        await bodyBox.click();
        await page.keyboard.type(bodyText, { delay: 10 });
      } catch {
        console.log('   (no body editor on image posts — skipping body text)');
      }
    }

    // Post
    const postBtn = page.getByRole('button', { name: /^post$/i }).last();
    await postBtn.waitFor({ state: 'visible', timeout: 15000 });
    await postBtn.click();
    console.log('   Clicked Post');

    await page.waitForURL(/\/comments\//, { timeout: 30000 });
    const postUrl = page.url().split('?')[0];
    console.log(`   Post URL: ${postUrl}`);
    return { success: true, postUrl };
  } catch (err: any) {
    console.error(`   ❌ Reddit post failed: ${err.message}`);
    return { success: false, error: err.message };
  }
}
