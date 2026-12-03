'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ShopSearch } from '@/components/shop-search';
import { ProductListThumbnail, ProductListThumbnailSkeleton } from '@/components/product-list-thumbnail';
import { type ProductListResponse } from '@/lib/schema';
import { displayProducts, fetchProductPage } from '@/lib/product-results';

export function ProductList({ initialList, searchQuery = '', searchInputId }: {
  initialList: ProductListResponse | undefined;
  searchQuery?: string;
  searchInputId?: string;
}) {
  const [replacement, setReplacement] = useState<ProductListResponse>();
  const [pages, setPages] = useState<ProductListResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(!initialList);
  const request = useRef<AbortController | null>(null);
  const firstPage = replacement ?? initialList;
  const lastPage = pages.at(-1) ?? firstPage;
  const products = [firstPage, ...pages].flatMap(displayProducts);
  const hasMore = lastPage?.has_more ?? false;
  const empty = !loading && !products.length;
  useEffect(() => () => request.current?.abort(), []);

  async function loadPage() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(false);
    try {
      const cursor = firstPage ? lastPage?.starting_after ?? products.at(-1)?.id : undefined;
      const page = await fetchProductPage(searchQuery, cursor, controller.signal);
      if (controller.signal.aborted) return;
      if (firstPage) setPages(previous => [...previous, page]);
      else setReplacement(page);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  return (
    <div className="relative mb-8 flex w-full min-w-0 flex-col items-start gap-6">
      <ShopSearch label="Search our prints" searchQuery={searchQuery} inputId={searchInputId} />
      <div role="status" className={error || empty ? 'w-full max-w-xl break-words rounded-2xl border bg-surface p-5' : searchQuery ? 'max-w-full break-words text-sm text-muted-foreground' : 'sr-only'}>
        {loading ? 'Loading pieces…' : error ? (
          <><p className="font-semibold">The shop needs a moment.</p><p className="mt-2 text-muted-foreground">We couldn’t load {firstPage ? 'more pieces' : 'the collection'}. Please try again.</p></>
        ) : empty && hasMore ? (
          'Load the next page to check for more prints.'
        ) : empty ? (
          <>
            <p className="font-semibold">{searchQuery ? `No prints match “${searchQuery}”.` : 'There are no prints in the shop right now.'}</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {searchQuery ? 'Try another search, or clear it to see all our prints.' : 'Check back for new prints, or explore our collections.'}
            </p>
            {!searchQuery && <Link href="/#collections" className="mt-4 inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">Explore collections</Link>}
          </>
        ) : `${products.length} ${products.length === 1 ? "print" : "prints"} shown${searchQuery ? ` for “${searchQuery}”` : ''}.`}
      </div>
      {!empty && <div aria-busy={loading} className="grid w-full grid-cols-1 gap-8 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
        {products.map(product => <ProductListThumbnail key={product.id} product={product} />)}
        {loading && Array.from({ length: 4 }, (_, index) => <ProductListThumbnailSkeleton key={`skeleton-${index}`} />)}
      </div>}
      {(error || hasMore) && <Button onClick={loadPage} disabled={loading}>{loading ? 'Loading…' : error ? 'Try again' : 'Load more'}</Button>}
    </div>
  );
}
