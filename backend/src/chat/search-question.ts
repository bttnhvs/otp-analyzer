// Prepares a question for the search. Only the search sees the result; the model gets the original question.

// Hungarian word stems and how the reports, written in English, say the same. Hungarian words change their
// endings ("marzsa", "marzsot"), so a stem is enough. A question can match several lines.
const HUNGARIAN_TERMS: [RegExp, string][] = [
  [/kamatmarzs/, 'net interest margin'],
  [/kamatbev/, 'net interest income'],
  [/kamatstop/, 'interest rate cap'],
  [/kamat/, 'interest'],
  [/céltartalék/, 'provision'],
  [/kockázati költség/, 'credit risk costs'],
  [/működési költség/, 'operating expenses'],
  [/(kiadás|költség)\/bevétel/, 'cost to income ratio'],
  [/adózott eredmény|nyereség|profitj/, 'profit after tax'],
  [/sajáttőke-arányos/, 'return on equity ROE'],
  [/saját részvény|részvény-?visszavásárlás/, 'treasury share buyback'],
  [/osztalék/, 'dividend'],
  [/extraprofit/, 'windfall tax'],
  [/bankadó|különadó/, 'banking tax'],
  [/minősítés/, 'credit rating'],
  [/tőkemegfelelés/, 'capital adequacy'],
  [/létszám|alkalmazott|dolgoz/, 'headcount employees'],
  [/fiók/, 'branches'],
  [/hitel/, 'loans'],
  [/betét/, 'deposits'],
  [/kötvény/, 'bonds'],
  [/díjbevétel|jutalék/, 'net fee and commission income'],
  [/kilátás|várakozás|előrejelz/, 'management expectations'],
  [/leány(bank|vállalat)/, 'subsidiary'],
  [/euró? ?(bevezet|zóna)|az euró/, 'euro adoption'],
  [/eladt|adták el|értékesít/, 'sale'],
  [/magyarország/, 'Hungary'],
  [/bulgár|bolgár/, 'Bulgaria'],
  [/szlovén/, 'Slovenia'],
  [/horvát/, 'Croatia'],
  [/szerb/, 'Serbia'],
  [/orosz/, 'Russia'],
  [/ukrán|ukraj/, 'Ukraine'],
  [/üzbég|üzbeg/, 'Uzbekistan'],
  [/román/, 'Romania'],
  [/albán/, 'Albania'],
  [/moldáv/, 'Moldova'],
  [/montenegró/, 'Montenegro'],
];

// "Mennyi a kamatmarzs?" → "Mennyi a kamatmarzs? (net interest margin, interest)"
export function addEnglishTerms(question: string): string {
  const text = question.toLowerCase();
  const terms = HUNGARIAN_TERMS.filter(([stem]) => stem.test(text)).map(
    ([, english]) => english,
  );
  return terms.length > 0 ? `${question} (${terms.join(', ')})` : question;
}

// For the search by words: a number such as "2026" or "4.62%" mostly leads to tables that happen to contain it,
// not to the text that explains it. Names with a digit ("CET1", "9M") stay.
export function withoutNumbers(text: string): string {
  return text.replace(/(?<![A-Za-z])\d[\d.,]*%?(?!\w)/g, ' ');
}

export interface Quarter {
  year: number;
  quarter: number;
}

const QUARTER_WORDS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  első: 1,
  második: 2,
  harmadik: 3,
  negyedik: 4,
};

// Each pattern names its groups, because the year stands first in some of them and last in others.
const QUARTER_PATTERNS = [
  /\b(?<quarter>[1-4]) ?q ?(?<year>20\d\d)\b/g, // 3Q 2026
  /\bq(?<quarter>[1-4]) ?(?<year>20\d\d)\b/g, // Q3 2026
  /\b(?<year>20\d\d)[. ]{0,2}q(?<quarter>[1-4])\b/g, // 2026 Q3
  /\b(?<quarter>first|second|third|fourth) quarter (?:of )?(?<year>20\d\d)\b/g,
  /\b(?<year>20\d\d)\.? (?<quarter>első|második|harmadik|negyedik) negyedév/g,
  /\b(?<year>20\d\d)\.? (?<quarter>[1-4])\. negyedév/g,
];

// The quarters a question names, each once.
export function findQuarters(question: string): Quarter[] {
  const text = question.toLowerCase();
  const found = new Map<string, Quarter>();
  for (const pattern of QUARTER_PATTERNS) {
    for (const { groups } of text.matchAll(pattern)) {
      const year = Number(groups!.year);
      const quarter = QUARTER_WORDS[groups!.quarter] ?? Number(groups!.quarter);
      found.set(`${year}-${quarter}`, { year, quarter });
    }
  }
  return [...found.values()];
}
