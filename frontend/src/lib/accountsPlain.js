// lib/accountsPlain.js — the barangay chart of accounts in plain words, for officials without
// accounting training. The official account (and its PS / MOOE / CO class) is still what is saved
// and printed; these only help people pick the right one.
export const PLAIN_ACCOUNT = {
  // Pay for people (PS)
  Honoraria: 'Pay for referees, speakers or facilitators (honoraria)',
  'Other Bonuses and Allowances': 'Allowances for SK officials',
  // Used up in activities (MOOE)
  'Other Supplies and Materials Expenses': 'Supplies and materials (balls, seedlings, kits)',
  'Office Supplies Expenses': 'Office supplies (paper, pens, ink)',
  'Welfare Goods Expenses': 'Goods given to participants (school supplies, relief packs)',
  'Training Expenses': 'Training or seminar costs',
  'Travelling Expenses - Local': 'Travel within the province (fare, travel allowance)',
  'Transportation and Delivery Expenses': 'Delivery or hauling of goods',
  'Fuel, Oil and Lubricant Expenses': 'Fuel and oil',
  'Drugs and Medicines Expenses': 'Medicines',
  'Rent/Lease Expenses': 'Rent of a venue, sound system or equipment',
  'Advertising Expenses': 'Advertising and publicity',
  'Repairs and Maintenance': 'Repairs and maintenance',
  'Membership Dues and Contributions to Organizations': 'Membership dues',
  'Fidelity Bond Premiums': 'Fidelity bond (for the Treasurer)',
  Donations: 'Donations given by the SK',
  'Bank Charges': 'Bank charges',
  'Other Maintenance and Operating Expenses': 'Other day-to-day costs',
  // Equipment and property that lasts (CO)
  'Sports Equipment': 'Sports equipment that lasts (ring, net posts)',
  'Office Equipment': 'Office equipment',
  'Information and Communication Technology Equipment': 'Computers and printers',
  'Communication Equipment': 'Radios and phones',
  'Furniture and Fixtures': 'Furniture',
  'Disaster Response and Rescue Equipment': 'Disaster response and rescue equipment',
  Books: 'Books',
  'Other Machinery and Equipment': 'Other machines and equipment',
  'Other Land Improvements': 'Land improvements',
  Buildings: 'Buildings',
  'Other Structures': 'Other structures',
  'Construction in Progress - Buildings and Other Structures': 'Construction still in progress',
  'Other Property, Plant and Equipment': 'Other property',
};
export const plainAccount = (a) => (a ? PLAIN_ACCOUNT[a.title] || a.title : '');

// The groups, most used first, in words a non-accountant recognises
export const PLAIN_CLASS = {
  mooe: 'Used up in activities (MOOE)',
  co: 'Equipment and property that lasts (CO)',
  ps: 'Pay for people (PS)',
};
export const CLASS_PICK_ORDER = ['mooe', 'co', 'ps'];

// The expense's simple category follows what was bought
const CATEGORY_OF = {
  Honoraria: 'honorarium',
  'Other Bonuses and Allowances': 'honorarium',
  'Travelling Expenses - Local': 'transportation',
  'Transportation and Delivery Expenses': 'transportation',
  'Fuel, Oil and Lubricant Expenses': 'transportation',
  'Rent/Lease Expenses': 'venue',
  'Advertising Expenses': 'printing',
  'Office Supplies Expenses': 'supplies',
  'Other Supplies and Materials Expenses': 'supplies',
  'Welfare Goods Expenses': 'supplies',
  'Drugs and Medicines Expenses': 'supplies',
};
export const categoryForAccount = (a) => (!a ? '' : a.cls === 'co' ? 'equipment' : CATEGORY_OF[a.title] || 'other');
