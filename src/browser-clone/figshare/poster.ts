/**
 * figshare/poster.ts — Upload a PDF to Figshare and return the published item URL.
 * Expects an already-logged-in page from loginToFigshare().
 *
 * PLACEHOLDER (2026-10-05): the real posting script is being supplied by the
 * user. Keep this signature — runFigshareBatch in masterCoordinator.ts calls it
 * and writes the returned postUrl to "Blog URL 3" (New Logic slot 3).
 */
import { Page } from 'playwright';

export interface FigsharePostParams {
  filePath: string;
  title: string;
  description: string;
  keywords?: string[];
}

export interface FigsharePostResult {
  success: true;
  postUrl: string;
  postedAt: Date;
}

export async function postToFigshare(_page: Page, _params: FigsharePostParams): Promise<FigsharePostResult> {
  throw new Error('postToFigshare is not implemented yet — paste the Figshare posting script into src/browser/figshare/poster.ts');
}
