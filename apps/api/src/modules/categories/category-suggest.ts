/**
 * Category suggestions from an expense description. The user's own history wins (see
 * CategoriesService.suggest); this keyword list is the fallback for first-time descriptions.
 * India-first merchant names, plus generic words. Matching is by whole word, case-insensitive.
 */
const KEYWORDS: Record<string, string[]> = {
  dining: ['swiggy', 'zomato', 'restaurant', 'cafe', 'coffee', 'starbucks', 'dominos', 'pizza', 'burger', 'kfc', 'mcdonalds', 'dinner', 'lunch', 'eatout', 'biryani', 'chai'],
  food: ['grocery', 'groceries', 'bigbasket', 'blinkit', 'zepto', 'instamart', 'dmart', 'vegetables', 'veggies', 'fruits', 'milk', 'kirana', 'supermarket', 'reliance fresh', 'more supermarket'],
  transport: ['uber', 'ola', 'rapido', 'metro', 'bus', 'auto', 'cab', 'taxi', 'petrol', 'diesel', 'fuel', 'parking', 'toll', 'fastag'],
  housing: ['rent', 'hostel', 'pg', 'maintenance', 'society'],
  utilities: ['electricity', 'bescom', 'tneb', 'msedcl', 'water bill', 'gas', 'lpg', 'cylinder', 'power bill'],
  mobile_internet: ['jio', 'airtel', 'vodafone', 'vi', 'bsnl', 'recharge', 'broadband', 'wifi', 'internet', 'act fibernet'],
  subscriptions: ['netflix', 'prime', 'spotify', 'hotstar', 'youtube premium', 'sonyliv', 'zee5', 'subscription', 'icloud', 'google one', 'chatgpt'],
  shopping: ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'clothes', 'shoes', 'shirt', 'salon', 'haircut', 'cosmetics'],
  entertainment: ['movie', 'movies', 'pvr', 'inox', 'bookmyshow', 'concert', 'game', 'gaming', 'steam', 'playstation'],
  health: ['doctor', 'pharmacy', 'medicine', 'medicines', 'apollo', 'hospital', 'clinic', 'pharmeasy', '1mg', 'netmeds', 'lab test', 'insurance', 'dentist', 'gym'],
  education: ['course', 'udemy', 'coursera', 'books', 'book', 'tuition', 'college fees', 'exam fee', 'stationery'],
  travel: ['flight', 'indigo', 'irctc', 'train', 'hotel', 'makemytrip', 'goibibo', 'airbnb', 'oyo', 'trip'],
  gifts: ['gift', 'donation', 'charity', 'birthday'],
  emi: ['emi', 'loan'],
  family: ['parents', 'family', 'home transfer'],
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = Object.entries(KEYWORDS).flatMap(([slug, words]) => words.map((w) => ({ slug, word: w, re: new RegExp(`(^|[^a-z0-9])${escape(w)}([^a-z0-9]|$)`, 'i') })));

/** The system category slug whose keyword appears in the text, preferring longer (more specific) keywords. */
export function keywordCategory(text: string): { slug: string; word: string } | null {
  const hit = PATTERNS.filter((p) => p.re.test(text)).sort((a, b) => b.word.length - a.word.length)[0];
  return hit ? { slug: hit.slug, word: hit.word } : null;
}
