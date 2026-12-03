// @ts-check
// Verbal reasoning content for the aptitude tests (lib/aptitude-bank.js uses it).
//
// Passages are written for True / False / Cannot say questions, the standard
// format of verbal reasoning tests:
//   True       the statement follows from the passage alone
//   False      the passage contradicts the statement
//   Cannot say the passage does not give enough information
// Each statement was checked against its passage by hand; tests in
// tests/aptitude-bank.test.js check the content's shape and that every word
// list item has distinct options.
'use strict';

/** @type {Array<{ title: string, text: string, s: Array<[string, 'True' | 'False' | 'Cannot say', string]> }>} */
const PASSAGES = [
  { title: 'Working from home', text: 'From 1 April, employees may work from home for up to two days a week, provided their manager approves the schedule in advance. Customer-facing teams are excluded from the policy during the peak sales season, which runs from October to December. Employees working from home must be reachable on the company messenger between 10 am and 5 pm.',
    s: [
      ['Employees may work from home three days a week if their manager approves.', 'False', 'The limit is up to two days a week.'],
      ['Customer-facing teams can work from home in November.', 'False', 'They are excluded during the peak season, October to December.'],
      ['Most employees would rather work from home than in the office.', 'Cannot say', 'The passage says nothing about what employees prefer.'],
      ['A manager must approve a work-from-home schedule before it starts.', 'True', 'The schedule must be approved in advance.'],
      ['An employee working from home must be reachable on the messenger at 4 pm.', 'True', '4 pm falls within the 10 am to 5 pm window.'],
    ] },
  { title: 'Solar panels', text: 'Solar panels convert sunlight directly into electricity. Their output falls on cloudy days but does not stop entirely, because some light still passes through clouds. Panels also become less efficient as they get hotter, so a cool sunny day can produce more electricity than a hot one. Most panels are guaranteed to keep at least 80 percent of their original output for 25 years.',
    s: [
      ['Solar panels produce no electricity on cloudy days.', 'False', 'Output falls but does not stop entirely.'],
      ['Heat reduces the efficiency of solar panels.', 'True', 'Panels become less efficient as they get hotter.'],
      ['Solar power is the cheapest source of electricity.', 'Cannot say', 'The passage does not discuss cost.'],
      ['Most panels are guaranteed to keep at least 80 percent of their output for 25 years.', 'True', 'This is stated in the last sentence.'],
    ] },
  { title: 'Travel expenses', text: 'Travel expenses must be submitted within 30 days of the trip, with original receipts attached. Claims above ₹10,000 need approval from a department head as well as the employee\'s manager. Meals are reimbursed up to ₹1,500 per day, and alcohol is never reimbursed. Claims submitted late are paid only if the finance director agrees.',
    s: [
      ['A claim of ₹12,000 needs approval from two people.', 'True', 'Above ₹10,000, both the department head and the manager approve it.'],
      ['Alcohol is reimbursed when it is part of a client dinner.', 'False', 'Alcohol is never reimbursed.'],
      ['A claim submitted 40 days after the trip can never be paid.', 'False', 'Late claims can be paid if the finance director agrees.'],
      ['Most travel claims are for less than ₹10,000.', 'Cannot say', 'The passage gives no figures on typical claims.'],
      ['Meals costing ₹2,000 in one day are reimbursed in full.', 'False', 'Meals are reimbursed only up to ₹1,500 a day.'],
    ] },
  { title: 'The waggle dance', text: 'Honeybees tell each other where to find food through a movement known as the waggle dance. The angle of the dance shows the direction of the food in relation to the sun, and the length of the waggle shows the distance. Bees that watch the dance can then fly directly to the source. Not all bee species perform this dance.',
    s: [
      ['The waggle dance tells other bees how far away the food is.', 'True', 'The length of the waggle shows the distance.'],
      ['Every species of bee uses the waggle dance.', 'False', 'Not all bee species perform it.'],
      ['Honeybees can see colours that humans cannot.', 'Cannot say', 'The passage does not mention eyesight.'],
      ['The dance shows direction in relation to the position of the sun.', 'True', 'The angle shows direction in relation to the sun.'],
    ] },
  { title: 'Customer support', text: 'The support team aims to reply to every customer email within four working hours. Urgent issues, such as a payment that has failed twice, are passed to a senior agent immediately. Last quarter the team met its four-hour target on 92 percent of emails. A new chat service will be launched next month to reduce the number of emails.',
    s: [
      ['Last quarter, every email was answered within four working hours.', 'False', 'The target was met on 92 percent of emails, not all.'],
      ['A payment that has failed twice is treated as urgent.', 'True', 'It is given as an example of an urgent issue.'],
      ['The chat service will halve the number of emails.', 'Cannot say', 'It aims to reduce emails; by how much is not stated.'],
      ['Senior agents deal with urgent issues.', 'True', 'Urgent issues are passed to a senior agent.'],
    ] },
  { title: 'Data backups', text: 'The IT team backs up all shared drives every night at 11 pm. Backups are kept for 90 days and then deleted automatically. Files saved only on a laptop\'s desktop are not included in the backup. Employees can restore a deleted shared file themselves for up to 30 days; after that, they must ask the IT team.',
    s: [
      ['A file saved only on a laptop desktop is backed up every night.', 'False', 'Files saved only on a laptop desktop are not backed up.'],
      ['A shared file deleted 45 days ago can still be restored by the IT team.', 'True', 'Backups are kept for 90 days; after 30 days, employees ask IT.'],
      ['The backups are stored in the cloud.', 'Cannot say', 'The passage does not say where backups are stored.'],
      ['Employees can restore any deleted shared file themselves.', 'False', 'Only for up to 30 days.'],
    ] },
  { title: 'Electric cars', text: 'Electric cars have fewer moving parts than petrol cars, so they usually need less maintenance. However, their batteries lose some capacity over time, and replacing a battery can be expensive. The range of an electric car also drops in very cold weather. Charging at home overnight is the cheapest way to keep an electric car running.',
    s: [
      ['Electric cars always cost less to own than petrol cars.', 'Cannot say', 'Running and battery costs are mentioned, but not total ownership cost.'],
      ['Very cold weather can reduce how far an electric car can travel.', 'True', 'The range drops in very cold weather.'],
      ['An electric car battery keeps its full capacity for the life of the car.', 'False', 'Batteries lose some capacity over time.'],
      ['Electric cars usually need more maintenance than petrol cars.', 'False', 'They usually need less, having fewer moving parts.'],
    ] },
  { title: 'Hiring analysts', text: 'Candidates for the analyst role complete an online aptitude test before any interview. Those who score in the top 30 percent are invited to a panel interview. The panel includes a manager from the hiring team and a member of HR. Successful candidates receive an offer within one week of their interview.',
    s: [
      ['Every candidate who takes the test is interviewed.', 'False', 'Only those in the top 30 percent are interviewed.'],
      ['A member of HR sits on the interview panel.', 'True', 'The panel includes a member of HR.'],
      ['The aptitude test lasts one hour.', 'Cannot say', 'The length of the test is not given.'],
      ['Some candidates are interviewed without taking the aptitude test.', 'False', 'The test comes before any interview.'],
    ] },
  { title: 'Rainforests', text: 'Tropical rainforests cover about six percent of the Earth\'s land surface but are home to more than half of its plant and animal species. Many medicines have been developed from rainforest plants. Large areas of rainforest are cleared every year for farming and logging, which threatens species that live nowhere else.',
    s: [
      ['Rainforests cover more than half of the Earth\'s land surface.', 'False', 'They cover about six percent; more than half of species live there.'],
      ['Some species live only in rainforests.', 'True', 'Clearing threatens species that live nowhere else.'],
      ['Most medicines come from rainforest plants.', 'Cannot say', 'Many medicines do, but the passage does not say most.'],
      ['Farming is one reason rainforests are cleared.', 'True', 'Areas are cleared for farming and logging.'],
    ] },
  { title: 'Meeting rooms', text: 'Meeting rooms can be booked for a maximum of two hours at a time. Bookings for the large boardroom must be made at least one day in advance. If a room is not occupied within 15 minutes of the booking\'s start time, the booking is cancelled automatically and the room becomes free for others.',
    s: [
      ['A meeting room can be booked for three hours in a single booking.', 'False', 'The maximum is two hours at a time.'],
      ['The boardroom can be booked an hour before a meeting.', 'False', 'It must be booked at least one day in advance.'],
      ['The office has five meeting rooms.', 'Cannot say', 'The number of rooms is not given.'],
      ['A booking is cancelled if nobody uses the room within 15 minutes of the start.', 'True', 'Unoccupied bookings are cancelled after 15 minutes.'],
    ] },
  { title: 'Sleep', text: 'Adults generally need between seven and nine hours of sleep a night. Regularly sleeping less than this is linked to poorer concentration and a weaker immune system. Light from screens in the hour before bed can delay sleep, because it reduces the body\'s production of melatonin, a hormone that helps regulate sleep.',
    s: [
      ['Screen light before bed can delay sleep.', 'True', 'This is stated directly.'],
      ['Melatonin is a hormone that helps regulate sleep.', 'True', 'The passage describes it this way.'],
      ['Children need more sleep than adults.', 'Cannot say', 'The passage only discusses adults.'],
      ['Adults need at least ten hours of sleep a night.', 'False', 'Adults generally need seven to nine hours.'],
    ] },
  { title: 'The coffee trade', text: 'Coffee was first grown on the Arabian Peninsula in the fifteenth century. By the sixteenth century it was known in Persia, Egypt and Turkey, where coffee houses became popular places for conversation and music. European travellers brought back stories of the drink, and the first coffee houses in England opened in the seventeenth century.',
    s: [
      ['England\'s first coffee houses opened in the sixteenth century.', 'False', 'They opened in the seventeenth century.'],
      ['Coffee houses in Egypt were places for conversation and music.', 'True', 'Coffee houses in Persia, Egypt and Turkey were.'],
      ['Coffee houses in Turkey served food as well as coffee.', 'Cannot say', 'Food is not mentioned.'],
      ['Coffee was grown on the Arabian Peninsula before England\'s first coffee houses opened.', 'True', 'It was grown there in the fifteenth century; English coffee houses opened in the seventeenth.'],
    ] },
];

/** Words with a synonym, an antonym and three unrelated words. @type {Array<[string, string, string, string[]]>} */
const WORDS = [
  ['Abundant', 'Plentiful', 'Scarce', ['Fragile', 'Swift', 'Hollow']],
  ['Brief', 'Short', 'Lengthy', ['Loud', 'Bright', 'Rigid']],
  ['Candid', 'Frank', 'Evasive', ['Timid', 'Ancient', 'Costly']],
  ['Diligent', 'Hardworking', 'Lazy', ['Curious', 'Noisy', 'Brittle']],
  ['Expand', 'Enlarge', 'Shrink', ['Polish', 'Borrow', 'Delay']],
  ['Feasible', 'Achievable', 'Impossible', ['Generous', 'Hidden', 'Rapid']],
  ['Hostile', 'Unfriendly', 'Welcoming', ['Narrow', 'Sudden', 'Fragrant']],
  ['Lucid', 'Clear', 'Confusing', ['Heavy', 'Gentle', 'Remote']],
  ['Meticulous', 'Careful', 'Careless', ['Angry', 'Famous', 'Shallow']],
  ['Obsolete', 'Outdated', 'Modern', ['Visible', 'Fierce', 'Tender']],
  ['Prudent', 'Wise', 'Reckless', ['Bitter', 'Hollow', 'Eager']],
  ['Reluctant', 'Unwilling', 'Eager', ['Silent', 'Fertile', 'Narrow']],
  ['Tranquil', 'Calm', 'Agitated', ['Wealthy', 'Rigid', 'Hungry']],
  ['Vague', 'Unclear', 'Precise', ['Heavy', 'Cheerful', 'Fertile']],
  ['Concise', 'Brief', 'Wordy', ['Honest', 'Distant', 'Gentle']],
  ['Hinder', 'Obstruct', 'Assist', ['Polish', 'Gather', 'Inform']],
  ['Genuine', 'Authentic', 'Fake', ['Proud', 'Rapid', 'Gentle']],
  ['Mandatory', 'Compulsory', 'Optional', ['Temporary', 'Generous', 'Visible']],
  ['Frugal', 'Thrifty', 'Wasteful', ['Cheerful', 'Ancient', 'Shallow']],
  ['Robust', 'Sturdy', 'Fragile', ['Quiet', 'Recent', 'Polite']],
  ['Accurate', 'Correct', 'Wrong', ['Distant', 'Gentle', 'Hollow']],
  ['Commence', 'Begin', 'Finish', ['Borrow', 'Polish', 'Gather']],
];

/** A : B :: C : ? with the answer, three wrong words and the relationship. @type {Array<[string, string, string, string, string[], string]>} */
const ANALOGIES = [
  ['Doctor', 'Hospital', 'Teacher', 'School', ['Book', 'Student', 'Lesson'], 'a doctor works in a hospital, as a teacher works in a school'],
  ['Pen', 'Write', 'Knife', 'Cut', ['Kitchen', 'Sharp', 'Fork'], 'a pen is used to write, as a knife is used to cut'],
  ['Hot', 'Cold', 'Tall', 'Short', ['Height', 'Long', 'Wide'], 'the words are opposites'],
  ['Puppy', 'Dog', 'Kitten', 'Cat', ['Milk', 'Mouse', 'Paw'], 'a puppy grows into a dog, as a kitten grows into a cat'],
  ['Petal', 'Flower', 'Page', 'Book', ['Ink', 'Library', 'Letter'], 'a petal is part of a flower, as a page is part of a book'],
  ['Thermometer', 'Temperature', 'Scale', 'Weight', ['Kitchen', 'Heavy', 'Height'], 'a thermometer measures temperature, as a scale measures weight'],
  ['Carpenter', 'Wood', 'Tailor', 'Cloth', ['Needle', 'Shop', 'Suit'], 'a carpenter works with wood, as a tailor works with cloth'],
  ['Lion', 'Roar', 'Snake', 'Hiss', ['Bite', 'Venom', 'Crawl'], 'a lion roars, as a snake hisses'],
  ['Earth', 'Planet', 'Sun', 'Star', ['Moon', 'Light', 'Galaxy'], 'Earth is a planet, as the Sun is a star'],
  ['Chapter', 'Novel', 'Scene', 'Play', ['Actor', 'Stage', 'Ticket'], 'a chapter is part of a novel, as a scene is part of a play'],
  ['Seed', 'Tree', 'Egg', 'Bird', ['Nest', 'Shell', 'Feather'], 'a seed grows into a tree, as an egg hatches into a bird'],
  ['Hungry', 'Eat', 'Tired', 'Sleep', ['Bed', 'Work', 'Night'], 'when hungry you eat, when tired you sleep'],
  ['Author', 'Book', 'Architect', 'Building', ['Pencil', 'City', 'Engineer'], 'an author creates a book, as an architect designs a building'],
  ['Pilot', 'Aeroplane', 'Captain', 'Ship', ['Sea', 'Crew', 'Anchor'], 'a pilot commands an aeroplane, as a captain commands a ship'],
];

/** Four words, the one that does not belong, and why. @type {Array<[string[], string, string]>} */
const ODD_WORDS = [
  [['Apple', 'Mango', 'Carrot', 'Banana'], 'Carrot', 'the others are fruits; a carrot is a vegetable'],
  [['Copper', 'Iron', 'Silver', 'Wood'], 'Wood', 'the others are metals'],
  [['Monday', 'Friday', 'April', 'Sunday'], 'April', 'the others are days of the week; April is a month'],
  [['Violin', 'Guitar', 'Flute', 'Cello'], 'Flute', 'the others are string instruments; a flute is a wind instrument'],
  [['Mercury', 'Venus', 'Moon', 'Mars'], 'Moon', 'the others are planets; the Moon is a satellite'],
  [['Square', 'Triangle', 'Circle', 'Rectangle'], 'Circle', 'the others have straight sides and corners'],
  [['Eagle', 'Sparrow', 'Bat', 'Parrot'], 'Bat', 'the others are birds; a bat is a mammal'],
  [['Inch', 'Metre', 'Kilogram', 'Mile'], 'Kilogram', 'the others measure length; a kilogram measures weight'],
  [['Python', 'Java', 'Excel', 'Ruby'], 'Excel', 'the others are programming languages; Excel is a spreadsheet'],
  [['Whale', 'Dolphin', 'Shark', 'Seal'], 'Shark', 'the others are mammals; a shark is a fish'],
  [['Rose', 'Tulip', 'Oak', 'Lily'], 'Oak', 'the others are flowers; an oak is a tree'],
  [['Delhi', 'Paris', 'Tokyo', 'Italy'], 'Italy', 'the others are cities; Italy is a country'],
  [['Happy', 'Joyful', 'Cheerful', 'Angry'], 'Angry', 'the others mean pleased'],
  [['Hammer', 'Screwdriver', 'Wrench', 'Notebook'], 'Notebook', 'the others are tools'],
];

module.exports = { PASSAGES, WORDS, ANALOGIES, ODD_WORDS };
