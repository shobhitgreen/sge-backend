/**
 * The Products the website showed before the backend existed, in the order it showed them, with their website
 * slugs. `key` identifies each one so the import can tell which are already in the database; never change a key
 * once imported. `image` is a file in `content/seed/products/`. Prices are not published yet, so the fertilizers
 * start without Pack sizes.
 */
export const products = [
  {
    key: 'products/cbg',
    image: { file: 'cbg.jpg', alt: 'Green steel gas cylinders holding compressed biogas as fuel.' },
    content: {
      name: 'Compressed biogas',
      slug: 'cbg',
      description: [
        'Compressed biogas is the fuel each plant makes. It starts as raw biogas from a closed digester. That mixture contains methane and other components. Upgrading removes the unwanted parts. Compression prepares the upgraded gas for use as fuel.',
        'This fuel is supplied only to pump stations. It is not offered for purchase on this site.',
      ].join('\n\n'),
      benefits: [],
      kind: 'display-only',
      quotationLink: false,
      learnMore: { href: '/learn/ev-and-cbg', label: 'How this fuel compares with an electric vehicle' },
      packSizes: [],
    },
  },
  {
    key: 'products/dry-fertilizer',
    image: { file: 'dry-fertilizer.jpg', alt: 'A pile of dark crumbly dry organic fertilizer.' },
    content: {
      name: 'Dry organic fertilizer',
      slug: 'dry-fertilizer',
      description: [
        'The dry product comes from the solid fraction of digestate. After separation, the solid follows its own processing route. The finished form will depend on that process and on testing. It sits alongside the gas and the liquid product.',
        'If you farm, distribute agricultural inputs, or buy fertilizer in bulk, order the dry form and tell us the crop or market, the quantity, and where it should be delivered. Nutrient content and application rates will follow once the finished specification is tested.',
      ].join('\n\n'),
      benefits: [],
      kind: 'orderable',
      quotationLink: false,
      learnMore: { href: '/learn/slurry-myth-and-fact', label: 'Myths and facts about slurry fertilizer' },
      packSizes: [],
    },
  },
  {
    key: 'products/liquid-fertilizer',
    image: { file: 'liquid-fertilizer.jpg', alt: 'A jar of dark brown liquid organic fertilizer in front of a storage tank.' },
    content: {
      name: 'Liquid organic fertilizer',
      slug: 'liquid-fertilizer',
      description: 'The liquid product comes from the liquid fraction recovered after digestion. It is handled and processed differently from the solid. Order it if you need a liquid organic fertilizer, and tell us the quantity, the delivery location, and how you would use it.',
      benefits: [],
      kind: 'orderable',
      quotationLink: false,
      learnMore: { href: '/learn/slurry-myth-and-fact', label: 'Myths and facts about slurry fertilizer' },
      packSizes: [],
    },
  },
];
