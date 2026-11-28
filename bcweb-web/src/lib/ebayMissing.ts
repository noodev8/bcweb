// Why a style can't go on eBay yet — the words for utils/ebayCandidates.js's `missing` codes. ONE copy: the eBay screen's Not on eBay
// view (app/ebay/NotOnEbay.tsx) and the price cards' eBay line (components/EbayCardLine.tsx).
import type { EbayMissing } from '@/lib/api';

export const EBAY_MISSING: Record<EbayMissing, string> = {
  category: 'No eBay category for this gender / type yet',
  photos: 'No photos',
  description: 'No Shopify description',
  price: 'A size has no Amazon price and the style has no Shopify price',
  uk_size: 'A size in stock has no UK size',
  uk_size_dup: 'Two sizes in stock have the same UK size',
  barcode: 'A size in stock has no barcode',
  title: 'No title',
  title_long: 'Title is over eBay’s 80 characters',
};
