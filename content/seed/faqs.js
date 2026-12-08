/**
 * The FAQs the website showed before the backend existed, by place, in the order it showed them. `key` identifies
 * each one so the import can tell which are already in the database; never change a key once imported.
 */
export const faqs = {
  products: [
    { key: 'faqs/products/biogas-and-cbg', question: 'What is the difference between raw biogas and CBG?', answer: 'Raw biogas is the mixture produced during digestion. CBG is that gas after it has been upgraded and compressed.' },
    { key: 'faqs/products/digestate', question: 'What is digestate?', answer: 'Digestate is the material left after microorganisms have broken down part of the organic feedstock. The plant separates it into solid and liquid fractions for further processing.' },
    { key: 'faqs/products/two-fertilizers', question: 'Why are there two fertilizer products?', answer: 'Separation produces a solid fraction and a liquid fraction. They have different physical characteristics and follow different routes, so there are two product forms.' },
    { key: 'faqs/products/cbg-and-electric-vehicles', question: 'How does CBG relate to an electric vehicle?', answer: 'They are not the same product. An electric vehicle stores electricity in a battery. CBG is a methane-rich fuel made from organic waste. Under Indian rules, a CNG vehicle can be filled with CBG without modification.' },
    { key: 'faqs/products/slurry-and-manure', question: 'Is slurry the same as raw manure?', answer: 'No. Digestion changes the material. Treated slurry typically has lower odour and a lower pathogen and weed-seed load than untreated manure, though that depends on temperature and time in the digester. Nutrient levels also change with the feedstock.' },
    { key: 'faqs/products/buying-cbg', question: 'Can I buy compressed biogas?', answer: 'No. Compressed biogas is supplied only to pump stations. It is not sold from this page.' },
    { key: 'faqs/products/buying-fertilizers', question: 'Can I buy the fertilizers?', answer: 'Yes. Dry organic fertilizer and liquid organic fertilizer can be ordered from this page. Use the buy button on the product you want, and tell us the quantity and delivery location.' },
    { key: 'faqs/products/nutrient-content', question: 'Where are nutrient content and application rates?', answer: 'They will be shared once the finished product is tested. Call the team if you need to know what information to expect later.' },
  ],
  general: [],
};
