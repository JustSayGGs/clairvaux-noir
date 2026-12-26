// What the app starts with: the starter command list, the starter messages,
// and one clearly labelled demo dog.
import { todayStr, addDays } from './ui.js';

export const DEFAULT_SETTINGS = {
  businessName: '',
  trainerName: 'Kadie',
  spots: [
    { id: 'spot1', name: 'Run 1' }, { id: 'spot2', name: 'Run 2' }, { id: 'spot3', name: 'Run 3' },
    { id: 'spot4', name: 'Run 4' }, { id: 'spot5', name: 'Crate 1' }, { id: 'spot6', name: 'Crate 2' },
  ],
  boardCols: 2,
  gradeNames: ['Not started', 'Rough', 'Getting there', 'Locked in'],
  programs: ['Marker words', 'Foundation', 'Heel work', 'Manners', 'Off-leash'],
  board: {},
  lastBackupAt: '',
  welcomed: false,
};

const STARTER_COMMANDS = [
  // her own marker system, from the marker words article on cncanine.com
  ['Yes', 'You got it, reward is coming', 'Marker words'],
  ['Good', 'Keep going', 'Marker words'],
  ['No', 'Not that, try something else', 'Marker words'],
  ['Sitz', 'Sit', 'Foundation'],
  ['Platz', 'Down', 'Foundation'],
  ['Steh', 'Stand', 'Foundation'],
  ['Bleib', 'Stay', 'Foundation'],
  ['Hier', 'Come', 'Foundation'],
  ['Frei', 'Release, free time', 'Foundation'],
  ['Fuss', 'Heel at my side', 'Heel work'],
  ['Aus', 'Let go, drop it', 'Manners'],
  ['Pfui', 'Leave it', 'Manners'],
  ['Bring', 'Fetch', 'Off-leash'],
  ['Voraus', 'Send ahead', 'Off-leash'],
  ['Gib Laut', 'Speak', 'Off-leash'],
];

export function starterCommands() {
  return STARTER_COMMANDS.map(([word, meaning, program], i) => ({
    id: `cmd-${word.toLowerCase().replace(/\s+/g, '-')}`,
    word, meaning, program, notes: '', steps: '', clipLink: '', refFileId: '', order: i,
  }));
}

export function starterTemplates() {
  const t = (id, name, kind, subject, body) => ({ id, name, kind, subject, body, starter: true });
  const list = [
    t('tpl-booked', 'Booking confirmed', 'text', "{dog}'s stay is booked",
      "Hi {owner}, {dog}'s stay is booked from {dropoff} to {pickup}. See you then! {business}"),
    t('tpl-daybefore', 'Day before drop-off', 'text', '{dog} comes in tomorrow',
      "Hi {owner}, just a reminder that {dog} comes in tomorrow at {dropoff_time}. Please bring {dog}'s food and any meds."),
    t('tpl-daily', 'Daily stay update', 'text', "{dog}'s day",
      '{dog} had a good day today. {update_note} Photo attached.'),
    t('tpl-pickup', 'Ready for pickup', 'text', '{dog} is ready for pickup',
      'Hi {owner}, {dog} is ready to go home any time after {pickup_time}.'),
    t('tpl-recap', 'Training recap', 'text', "{dog}'s training today",
      'Today {dog} worked on {commands}. {highlight} Homework is below.'),
    t('tpl-homework', 'Homework', 'text', "{dog}'s homework this week",
      'This week please practice {homework_commands} with {dog}, a few short sessions a day. {homework_note} My demo clips: {clip_links}'),
    t('tpl-progress', 'Progress card', 'text', "{dog}'s progress",
      "Here's where {dog} is right now: {grades}. Great work at home!"),
    t('tpl-vaccine', 'Vaccine reminder', 'email', "{dog}'s vaccine record",
      "Hi {owner}, my records show {dog}'s {vaccine} expires on {date}. Please send an updated record before the next stay."),
  ];
  return list.map((tpl, i) => ({ ...tpl, order: i }));
}

/** One demo owner and dog with a stay, a session, some grades and homework. Every record is tagged demo. */
export function demoRecords(commands) {
  const today = todayStr();
  const cmd = (w) => (commands.find((c) => c.word === w) || {}).id;
  const owner = {
    id: 'demo-owner', demo: true, name: 'Sam Sample', phone: '555 0100', email: 'sam@example.com',
    prefer: 'text', emergencyName: 'Pat Sample', emergencyPhone: '555 0101', notes: 'Demo owner. Not a real client.',
  };
  const dog = {
    id: 'demo-dog', demo: true, ownerId: owner.id, name: 'Bruno', breed: 'German Shepherd', color: 'Black and tan',
    sex: 'male', fixed: 'yes', birthDate: addDays(today, -800), ageNote: '', weight: '78 lb', microchip: '985 000 000 000 000',
    pickupPeople: 'Sam or Pat', vetClinic: 'Sample Vet Clinic', vetPhone: '555 0199',
    vaccines: [
      { name: 'Rabies', expires: addDays(today, 400) },
      { name: 'Distemper combo', expires: addDays(today, 200) },
      { name: 'Kennel cough', expires: addDays(today, 21) },
    ],
    allergies: 'Chicken', medicalNotes: 'Sensitive stomach, go slow on new treats.',
    meds: [{ id: 'demo-med', name: 'Joint chew', dose: '1 chew', times: ['08:00', '18:00'], withFood: 'with', start: '', end: '' }],
    food: { brand: 'Salmon kibble', amount: '2 cups', mealTimes: '7:30 AM and 5:30 PM', treats: 'Yes, no chicken', ownerBrought: 'Food bin, bed, long line' },
    behavior: {
      goodWithDogs: 'yes', goodWithPeople: 'yes', crateTrained: 'yes', triggers: 'Skateboards', escapeRisk: 'no',
      resourceGuarding: 'no', keepApartFrom: [], keepApartNote: '', quirks: 'Eats socks',
    },
    rules: { owner: 'No furniture. Leash at the gate.', mine: 'Sitz before the door opens.' },
    training: { program: 'Foundation', startDate: addDays(today, -21), goals: 'Calm heel past other dogs. Solid Platz with distance.' },
    preferredSpot: 'spot1', filmPermission: true, papers: [], photoId: '', photoThumb: '',
  };
  const stay = {
    id: 'demo-stay', demo: true, dogId: dog.id, inDate: addDays(today, -1), inTime: '09:00',
    outDate: addDays(today, 2), outTime: '16:00', spotId: 'spot1', status: 'onsite', notes: 'Board and train week.',
  };
  const session = {
    id: 'demo-session', demo: true, dogId: dog.id, date: today, time: '10:00', mins: 30, type: 'board-train',
    commandIds: [cmd('Fuss'), cmd('Platz')].filter(Boolean), notes: 'Heel work in the driveway.',
  };
  const grades = [];
  const g = (word, level, daysAgo) => {
    const commandId = cmd(word);
    if (commandId) grades.push({ id: `demo-grade-${word}-${daysAgo}`, demo: true, dogId: dog.id, commandId, level, date: addDays(today, -daysAgo), note: '', at: Date.now() - daysAgo * 86400000 });
  };
  g('Sitz', 2, 20); g('Sitz', 3, 9);
  g('Platz', 1, 20); g('Platz', 2, 6);
  g('Fuss', 1, 14); g('Fuss', 2, 2);
  g('Hier', 1, 9);
  g('Bleib', 1, 6);
  const homework = {
    id: 'demo-homework', demo: true, dogId: dog.id, date: addDays(today, -2),
    commandIds: [cmd('Fuss'), cmd('Bleib')].filter(Boolean), note: 'Five minutes, twice a day. Stop while it is going well.',
  };
  const daynote = { id: `${dog.id}|${today}`, demo: true, dogId: dog.id, date: today, text: 'Ate all of breakfast and played hard in the yard.' };
  return { owners: [owner], dogs: [dog], stays: [stay], sessions: [session], grades, homework: [homework], daynotes: [daynote] };
}
