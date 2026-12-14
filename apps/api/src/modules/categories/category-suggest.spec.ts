import { keywordCategory } from './category-suggest';

describe('keywordCategory', () => {
  it.each([
    ['Swiggy order', 'dining'],
    ['Uber to office', 'transport'],
    ['Jio recharge', 'mobile_internet'],
    ['Netflix', 'subscriptions'],
    ['BigBasket weekly', 'food'],
    ['Apollo pharmacy', 'health'],
    ['IRCTC ticket to Chennai', 'travel'],
    ['Flat rent December', 'housing'],
  ])('suggests a category for "%s"', (text, slug) => {
    expect(keywordCategory(text)?.slug).toBe(slug);
  });

  it('matches whole words only', () => {
    expect(keywordCategory('Autumn jacket')?.slug).not.toBe('transport'); // "auto" inside "autumn"
    expect(keywordCategory('Prime video')?.slug).toBe('subscriptions');
  });

  it('returns null when nothing matches', () => {
    expect(keywordCategory('xyzzy')).toBeNull();
  });
});
