export const landingImagery = {
  forex: {
    src: `${import.meta.env.BASE_URL}illustrations/trading-journal.svg`,
    alt: 'Original LIFEOS vector illustration of a trading journal with an illustrative chart and journal navigation.',
  },
  contributions: {
    src: `${import.meta.env.BASE_URL}illustrations/contribution-tracker.svg`,
    alt: 'Original LIFEOS vector illustration of a contribution tracker, progress ring, and contribution history.',
  },
  netWorth: {
    src: `${import.meta.env.BASE_URL}illustrations/net-worth.svg`,
    alt: 'Original LIFEOS vector illustration of asset and liability summaries with a clearly illustrative trend line.',
  },
} as const

export const landingImageCredits = Object.entries(landingImagery).map(([slot, image]) => ({
  slot,
  ...image,
  source: image.src,
  license: 'Original artwork created for LIFEOS; no third-party imagery or license is used.',
}))
