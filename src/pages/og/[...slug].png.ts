import type { APIRoute } from 'astro';
import { getCollection } from '../../data/collections';
import { articleCover, socialCover } from '../../data/social-cover.mjs';

export async function getStaticPaths() {
  const posts = await getCollection('blog');
  const pages = posts.map(post => ({
    params: { slug: post.slug },
    props: {
      title: post.data.title,
      tag: post.data.tags?.[0] || 'Путеводитель',
      photo: articleCover(post.filePath ?? ''),
    },
  }));
  const year = new Date().getFullYear();
  pages.push({
    params: { slug: 'hub-antarctica' },
    props: {
      title: `Антарктида ${year} — круизы, цены, маршрут из Москвы`,
      tag: 'Антарктида',
      photo: 'src/assets/destinations/antarctica.jpg',
    },
  }, {
    params: { slug: 'hub-japan' },
    props: {
      title: `Япония ${year} — виза, сезоны, бюджет для россиян`,
      tag: 'Япония',
      photo: 'src/assets/destinations/japan.jpg',
    },
  });
  return pages;
}

export const GET: APIRoute = async ({ props }) => {
  const png = await socialCover({
    title: props.title, tag: props.tag, photo: props.photo,
  });
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
