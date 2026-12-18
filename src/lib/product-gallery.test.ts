import { describe, expect, it } from 'vitest'
import { fileNameOf, type GalleryItem, mergeGallery } from './product-gallery'

const image = (url: string): GalleryItem => ({ kind: 'image', url, alt: null })

describe('mergeGallery', () => {
  it('leaves out brand photos the admin already added, whatever the query string or host', () => {
    // Goal: production's product_images already link most brand photos; the page must not show them twice.
    const ours = [
      image('https://cdn.shopify.com/s/files/1/0353/7879/0540/products/SP-1.jpg?v=1'),
      image('https://uppercutdeluxe.com/cdn/shop/files/UD-Product-Image-Tiles-SP-TexturedMullet.webp?v=9&width=720'),
    ]
    const brand: GalleryItem[] = [
      image('https://cdn.shopify.com/s/files/1/0353/7879/0540/products/SP-1.jpg?v=2'),
      image('https://cdn.shopify.com/s/files/1/0353/7879/0540/files/UD-Product-Image-Tiles-SP-TexturedMullet.webp?v=9'),
      { kind: 'video', url: 'https://cdn.shopify.com/videos/c/o/v/abc.mp4', posterUrl: 'https://cdn.shopify.com/abc.jpg', alt: null },
      image('https://cdn.shopify.com/s/files/1/0353/7879/0540/products/SP-5.jpg?v=2'),
    ]
    expect(mergeGallery(ours, brand).map((item) => fileNameOf(item.url))).toEqual([
      'sp-1.jpg',
      'ud-product-image-tiles-sp-texturedmullet.webp',
      'abc.mp4',
      'sp-5.jpg',
    ])
  })

  it('lets our packshot stand in for the brand\'s first photo, and shows the whole brand gallery when we have none', () => {
    const brand = [image('https://cdn.shopify.com/a/DP-F.jpg'), image('https://cdn.shopify.com/a/DP-S.jpg')]
    expect(mergeGallery([image('/products/deluxe-pomade.webp')], brand).map((item) => item.url)).toEqual([
      '/products/deluxe-pomade.webp',
      'https://cdn.shopify.com/a/DP-S.jpg',
    ])
    expect(mergeGallery([], brand)).toEqual(brand)
  })
})
