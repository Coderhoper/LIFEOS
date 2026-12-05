export const landingImagery = {
  forex: {
    src: `${import.meta.env.BASE_URL}illustrations/trading-journal.svg`,
    alt: 'Original ATLAS vector illustration of a trading journal with an illustrative chart and journal navigation.',
  },
  contributions: {
    src: `${import.meta.env.BASE_URL}illustrations/contribution-tracker.svg`,
    alt: 'Original ATLAS vector illustration of a contribution tracker, progress ring, and contribution history.',
  },
  netWorth: {
    src: `${import.meta.env.BASE_URL}illustrations/net-worth.svg`,
    alt: 'Original ATLAS vector illustration of asset and liability summaries with a clearly illustrative trend line.',
  },
} as const

export const landingImageCredits = [
  ...Object.entries(landingImagery).map(([slot, image]) => ({
    slot,
    ...image,
    source: image.src,
    license: 'Original artwork created for ATLAS; no third-party imagery or license is used.',
  })),
  {
    slot: 'heroBackground',
    src: 'https://images.unsplash.com/photo-1607499699372-7bb722dff7e2?auto=format&fit=crop&w=2400&q=85',
    alt: 'Dark navy blue abstract space and starfield background used behind the ATLAS landing hero.',
    source: 'https://unsplash.com/s/photos/blue-space',
    license: 'Unsplash License; free use subject to the Unsplash License terms.',
  },
]
