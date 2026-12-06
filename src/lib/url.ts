/**
 * BASE path-ийг (GitHub Pages project site) харгалзсан дотоод линк.
 * Хуудасны линкэнд төгсгөлийн "/" нэмнэ: GitHub Pages `/compare` → `/compare/` гэж 301
 * redirect хийдэг тул түүнээс зайлсхийнэ. Өргөтгөлтэй файл (`.png`, `.json`) хэвээр.
 */
export function url(path = '/'): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const p = path.startsWith('/') ? path : `/${path}`;
  const cut = p.search(/[?#]/);
  const pathname = cut === -1 ? p : p.slice(0, cut);
  const rest = cut === -1 ? '' : p.slice(cut);
  const last = pathname.slice(pathname.lastIndexOf('/') + 1);
  const withSlash = pathname.endsWith('/') || last.includes('.') ? pathname : `${pathname}/`;
  return `${base}${withSlash}${rest}`;
}
