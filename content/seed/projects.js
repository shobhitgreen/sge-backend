/**
 * The Projects the website showed before the backend existed, with their website slugs. `key` identifies each
 * Project and FAQ so the import can tell which are already in the database; never change a key once imported.
 * Image files are in `content/seed/projects/`.
 */
export const projects = [
  {
    key: 'projects/meerut',
    heroImage: { file: 'meerut-july-2.jpg', alt: 'Aerial view of circular tanks and green-roofed sheds at the Meerut plant under construction' },
    coverImage: { file: 'meerut-july-2.jpg', alt: 'Aerial view of circular tanks and green-roofed sheds at the Meerut plant under construction' },
    detailImages: [
      { file: 'meerut-july-2.jpg', alt: 'Aerial view of circular tanks and green-roofed sheds at the Meerut plant under construction', caption: 'Aerial view of the tanks and sheds' },
      { file: 'meerut-july-3.jpg', alt: 'Aerial view across the Meerut construction site, with tanks and a green shed', caption: 'The site from the air' },
      { file: 'meerut-july-4.jpg', alt: 'Wider aerial view of the Meerut plant under construction, beside fields', caption: 'The plant beside surrounding fields' },
      { file: 'meerut-platform.jpg', alt: 'The elevated platform around a concrete digester at the Meerut plant', caption: 'Digester platform during construction' },
      { file: 'linkedin-sls-bed.jpg', alt: 'Reinforcement being tied for the solid-liquid separation area at Meerut, with digester tanks behind', caption: 'Solid-liquid separation area' },
      { file: 'linkedin-psa-panel-room.jpg', alt: 'Finishing work inside the gas-upgrading building at the Meerut plant', caption: 'Inside the gas-upgrading building' },
      { file: 'meerut-aerial.webp', alt: 'Wide aerial view of the Meerut site and surrounding fields', caption: 'Meerut site and surrounding fields' },
      { file: 'meerut-digesters.webp', alt: 'Aerial view of circular tank structures under construction at Meerut', caption: 'Circular tank structures during construction' },
      { file: 'meerut-ground.webp', alt: 'Ground-level view beside the project sign at the Meerut site', caption: 'Ground-level view beside the project sign' },
    ],
    content: {
      title: 'Meerut',
      slug: 'meerut',
      status: 'Feeding in progress',
      region: 'Uttar Pradesh',
      location: 'Khasra No. 1, Village Rajpur Momin, Sardhana, Meerut district, Uttar Pradesh.',
      summary: 'Turns organic feedstock into compressed biogas, dry organic fertilizer and liquid organic fertilizer.',
      intro: 'The Meerut plant is at Khasra No. 1, Village Rajpur Momin, Sardhana, in Meerut district, Uttar Pradesh. It is now in its feeding process: organic feedstock is being fed into the digesters. The material goes through digestion, then splits. One route upgrades raw biogas into compressed fuel. The other recovers digestate for dry and liquid organic fertilizer.',
      keyFiguresTitle: 'Daily capacity',
      keyFigures: [
        { label: 'Compressed biogas', value: 10000, decimals: 0, unit: 'kg/day' },
        { label: 'Dry organic fertilizer', value: 40, decimals: 0, unit: 'tonnes/day' },
        { label: 'Liquid organic fertilizer', value: 67.5, decimals: 1, unit: 'kilolitres/day' },
      ],
      figureTables: [
        {
          title: 'What the plant takes in',
          text: 'The plant takes in four organic materials. They arrive with different moisture and physical characteristics, so each is prepared before digestion.',
          rows: [
            { label: 'Press mud', value: 150, decimals: 0, unit: 'tonnes/day' },
            { label: 'Poultry waste', value: 45, decimals: 0, unit: 'tonnes/day' },
            { label: 'Fruit and vegetable waste', value: 20, decimals: 0, unit: 'tonnes/day' },
            { label: 'Cow dung', value: 10, decimals: 0, unit: 'tonnes/day' },
          ],
          total: { label: 'Total feedstock', value: 225, decimals: 0, unit: 'tonnes/day' },
        },
        {
          title: 'From raw biogas to fuel',
          text: 'Digestion produces raw biogas. Upgrading and compression turn it into compressed biogas. The feedstock figure is the mass going in. Much of that mass is water and material that does not become fuel, so the finished gas weighs far less. What remains after digestion is separated into dry and liquid organic fertilizer.',
          rows: [
            { label: 'Raw biogas', value: 25000, decimals: 0, unit: 'cubic metres/day' },
            { label: 'Compressed biogas', value: 10000, decimals: 0, unit: 'kg/day' },
          ],
          total: null,
        },
      ],
      steps: [
        {
          title: 'Receiving and preparation',
          text: 'Organic feedstock is prepared so the incoming mix can be handled and fed into the plant.',
          noteTitle: 'Daily intake',
          noteText: 'The plant takes in 225 tonnes of organic feedstock a day: press mud, poultry waste, fruit and vegetable waste, and cow dung.',
        },
        {
          title: 'Anaerobic digestion',
          text: 'Microorganisms break down the material in a closed environment without oxygen. This produces raw biogas and leaves digestate.',
          noteTitle: 'Where the flow splits',
          noteText: 'Digestion produces a gas and a remaining material. Raw biogas goes to treatment. Digestate goes to fertilizer recovery.',
        },
        {
          title: 'Gas upgrading and compression',
          text: 'Raw biogas passes through a treatment stage. The upgraded gas is compressed to make compressed biogas, commonly called CBG.',
          noteTitle: 'Upgrading and compression',
          noteText: 'Upgrading raises the share of methane. Compression reduces the volume of the upgraded gas. The daily capacity is 10,000 kg of CBG.',
        },
        {
          title: 'Digestate recovery',
          text: 'The material remaining after digestion is separated into solid and liquid fractions for the two forms of organic fertilizer.',
          noteTitle: 'Two fertilizer forms',
          noteText: 'The solid fraction becomes dry organic fertilizer, 40 tonnes a day. The liquid fraction becomes liquid organic fertilizer, 67.5 kilolitres a day.',
        },
      ],
      galleryTitle: 'Construction photographs',
      galleryText: 'Photographs taken at the Meerut site while the plant was being built: aerial views of the tanks and sheds, the digester platform, reinforcement for the solid-liquid separation area, and finishing inside the gas-upgrading building.',
    },
    faqs: [
      { key: 'faqs/projects/meerut/where', question: 'Where is the project?', answer: 'The site is at Khasra No. 1, Village Rajpur Momin, Sardhana, Meerut district, Uttar Pradesh.' },
      { key: 'faqs/projects/meerut/stage', question: 'What stage is the plant at?', answer: 'The Meerut plant is in its feeding process: organic feedstock is being fed into the digesters. The figures on this page are daily capacities.' },
      { key: 'faqs/projects/meerut/feedstock-and-output', question: 'Why is 225 tonnes a day so much larger than 10,000 kg a day?', answer: 'They measure different things. 225 tonnes a day is the mass of organic feedstock going in. 10,000 kg a day is the mass of finished compressed biogas coming out. Water and other material in the feedstock do not all become fuel.' },
      { key: 'faqs/projects/meerut/fertilizer', question: 'How much fertilizer does the plant make?', answer: 'The daily capacity is 40 tonnes of dry organic fertilizer and 67.5 kilolitres of liquid organic fertilizer.' },
      { key: 'faqs/projects/meerut/materials', question: 'What materials does the plant use?', answer: 'Press mud from sugar processing, poultry waste, fruit and vegetable waste, and cow dung.' },
      { key: 'faqs/projects/meerut/ask', question: 'How do I ask about this project?', answer: 'Call the team and say you are asking about the Meerut project. If the question is about future supply or a future purchase, say which one.' },
    ],
  },
];
