import { fetchCharacterImage } from '#lib/server/sticker-printer.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params }) => fetchCharacterImage(params.id);
