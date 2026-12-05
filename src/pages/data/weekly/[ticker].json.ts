/** Харьцуулалтын chart-д зориулсан долоо хоногийн хаалт (static JSON, build үед үүснэ) */
import type { APIRoute, GetStaticPaths } from 'astro';
import { tickersWithPrices, weeklyCloses } from '@/lib/data/load';

export const getStaticPaths: GetStaticPaths = () => tickersWithPrices().map((ticker) => ({ params: { ticker } }));

export const GET: APIRoute = ({ params }) =>
  new Response(JSON.stringify(weeklyCloses(String(params.ticker))), {
    headers: { 'Content-Type': 'application/json' },
  });
