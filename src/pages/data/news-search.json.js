import { getCollection } from '../../data/collections';
import { newsSearchRows } from '../../utils/news-search.js';

export async function GET() {
  return Response.json(newsSearchRows(await getCollection('news')));
}
