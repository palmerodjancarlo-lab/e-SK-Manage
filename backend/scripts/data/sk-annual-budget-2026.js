// The SK's signed Annual Budget FY 2026 (Barangay Tawiran), as PPAs.
// Typed from the scanned pages of "Annual Budget.docx" the SK sent.
const GA = 'General Administration Program'
module.exports = {
  annual: { beginningBalance: 0, tenPercentShare: 419284.5, otherReceipts: 0 },
  ppas: [
    // General Administration — on the line of their account
    { title: 'Honoraria', area: GA, referenceCode: '5-01-02-050', budget: { personnelServices: 104821.13 }, expectedResults: 'SK Officials are motivated and committed in performing their duties', performanceIndicator: '100% attendance of SK Officials in meetings and activities' },
    { title: 'Travelling Expenses - Local', area: GA, referenceCode: '5-02-01-010', budget: { mooe: 5000 }, expectedResults: 'SK Officials are able to attend required seminars and trainings', performanceIndicator: 'Number of trainings, seminars and meetings attended within the year.' },
    { title: 'Training Expenses', area: GA, referenceCode: '5-02-02-010', budget: { mooe: 5000 }, expectedResults: 'SK Officials are equipped with improved knowledge and skills in leadership.', performanceIndicator: 'At least 90% attendance of SK Officials in scheduled trainings and seminars.' },
    { title: 'Office Supplies Expenses', area: GA, referenceCode: '5-02-03-010', budget: { mooe: 23000 }, expectedResults: 'Smooth and efficient operation of the SK Office', performanceIndicator: 'Availability of complete office supplies throughout the year.' },
    { title: 'Membership Dues and Contributions to Organizations', area: GA, referenceCode: 'Membership Dues and Contributions to Organizations', budget: { mooe: 5000 }, expectedResults: 'Active participation of SK Tawiran in the SK Federation', performanceIndicator: 'Timely payment of membership dues and contributions to the SK Federation' },
    { title: 'Donations', area: GA, referenceCode: 'Donations', budget: { mooe: 2000 } },
    { title: 'Purchase of 1 unit Air Conditioning Unit', area: GA, referenceCode: '1-07-05-020', budget: { capitalOutlay: 47200 }, expectedResults: 'Improved comfort and functionality of the SK office / youth center, leading to better delivery of youth programs, meetings, and services.', performanceIndicator: 'Air conditioning unit installed and operational within the project period.' },
    { title: 'Purchase of Baseball Equipment Set', area: GA, referenceCode: '1-07-05-080', budget: { capitalOutlay: 45100 }, expectedResults: 'Improved skills, teamwork, and physical fitness among youth through baseball activities and training', performanceIndicator: 'Participation in inter-barangay or municipal sports events' },
    // a. Equitable access to quality education
    { title: 'School Supplies for Indigent Elementary, High School, and College Students', area: 'Equitable Access to Quality Education', referenceCode: '5-02-03-990', budget: { mooe: 32000 }, expectedResults: 'Indigent elementary, high school, and college students receive the necessary school supplies to support their education', performanceIndicator: 'Number of students who received school supplies as scheduled' },
    // b. Sports development (health and anti-drug abuse)
    { title: 'Table Games Tournament', area: 'Sports Development (Health and Anti-Drug Abuse)', budget: { mooe: 9300 }, expectedResults: 'Promote camaraderie and sportsmanship among the youth', performanceIndicator: 'Number of participants who joined and completed the Tournament' },
    { title: 'Feeding Program (Elementary Students)', area: 'Sports Development (Health and Anti-Drug Abuse)', budget: { mooe: 6000 }, expectedResults: 'Improved nutritional status and overall health of participating children and youth', performanceIndicator: 'Number of students fed during the program' },
    { title: 'Adolescent Health Symposium', area: 'Sports Development (Health and Anti-Drug Abuse)', budget: { mooe: 4500 }, expectedResults: 'Adolescents gain knowledge on health, wellness and responsible behavior', performanceIndicator: 'Number of participants who attended and actively participated in the symposium.' },
    { title: 'Hygiene Kit Distribution', area: 'Sports Development (Health and Anti-Drug Abuse)', budget: { mooe: 9000 }, expectedResults: 'Beneficiaries receive hygiene kits to promote personal cleanliness and health', performanceIndicator: 'Number of beneficiaries who received the hygiene kits.' },
    { title: 'Anti Drug Symposium', area: 'Sports Development (Health and Anti-Drug Abuse)', budget: { mooe: 3000 }, expectedResults: 'Youth are informed about the dangers of illegal drugs and encouraged to take responsible choices', performanceIndicator: 'Number of participants who attended and actively participated in the symposium.' },
    // c. Youth employment and livelihood
    { title: 'Dishwashing and Fabric Conditioner Making and Distribution of Starter Kit', area: 'Youth Employment and Livelihood', budget: { mooe: 9500 }, expectedResults: 'Youth and beneficiaries gain livelihood skills and starter kits to start small businesses.', performanceIndicator: 'Number of participants trained and who received starter kits.' },
    { title: 'Project Tanim-Kita "Tanim = Plant, Kita = Earn"', area: 'Youth Employment and Livelihood', budget: { mooe: 9500 }, expectedResults: 'Youth and beneficiaries gain livelihood skills and earnings that can support their studies', performanceIndicator: 'Number of participants trained and earned.' },
    { title: 'SK Youth Coffee Livelihood and Entrepreneurship Development Program', area: 'Youth Employment and Livelihood', budget: { mooe: 26500 }, expectedResults: 'At least 90% of beneficiaries generate additional daily/weekly income from coffee selling.', performanceIndicator: 'Number of participants trained and earned.' },
    // d. Environmental protection
    { title: 'Purchase of Trash Bins', area: 'Environmental Protection', budget: { mooe: 9852.67 }, expectedResults: 'Barangay cleanliness and proper waste management are improved', performanceIndicator: 'Number of 120L trash bins delivered and placed in designated areas.' },
    { title: 'DRRM Symposium / First Aid Training', area: 'Environmental Protection', budget: { mooe: 9427.03 }, expectedResults: 'Participants gain knowledge and skills in disaster preparedness and first aid.', performanceIndicator: 'Number of participants who attended and completed the training' },
    // e. Climate change adaptation
    { title: 'Tree Planting', area: 'Climate Change Adaptation', budget: { mooe: 4300 }, expectedResults: 'Increased green spaces and environmental awareness in the community', performanceIndicator: 'Number of trees planted and survived after the activity' },
    // f. Capacity building
    { title: 'KK Assembly', area: 'Capacity Building', budget: { mooe: 4000 }, expectedResults: 'SK officials and youth sector are informed and engaged in SK programs and updates', performanceIndicator: 'Number of participants who attended the KK Assembly' },
    { title: 'Annual Palarong Lahi', area: 'Capacity Building', budget: { mooe: 19500 }, expectedResults: 'Promote sportsmanship, teamwork and physical fitness among the youth', performanceIndicator: 'Number of participants who joined and completed the games/event.' },
    { title: 'Linggo ng Kabataan Celebration (Team Building)', area: 'Capacity Building', budget: { mooe: 10000 }, expectedResults: 'Strengthened camaraderie and teamwork among the youth participants', performanceIndicator: 'Number of participants who actively joined the team building activities.' },
    { title: 'Film Making', area: 'Capacity Building', budget: { mooe: 9100 }, expectedResults: 'Youth are educated and express their ideas on empowerment through creative filmmaking', performanceIndicator: 'Number of films submitted' },
    // g. Gender sensitivity
    { title: 'Gender Equality: Poster Making Competition', area: 'Gender Sensitivity', budget: { mooe: 4200 }, expectedResults: 'Youth are made aware of gender equality and express their understanding through art.', performanceIndicator: '10 participants who joined the activity.' },
  ],
}
