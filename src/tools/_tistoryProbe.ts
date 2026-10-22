import 'dotenv/config';
import { loginToTistory, closeTistoryBrowser } from '../browser/tistory/login.js';
(async () => {
  const nick = process.argv[2] || 'pranav';
  const page = await loginToTistory(nick);
  await page.goto('https://mystory95853.tistory.com/manage/newpost/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await new Promise(r => setTimeout(r, 5000));
  console.log('FINAL URL:', page.url());
  console.log(/kauth\.kakao|accounts\.kakao|auth\/login/.test(page.url()) ? 'RESULT: LOGGED OUT (redirected to Kakao login)' : 'RESULT: LOGGED IN');
  await closeTistoryBrowser();
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
