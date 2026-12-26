import { fetchStickerFile } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => fetchStickerFile(params.id, params.kind);
