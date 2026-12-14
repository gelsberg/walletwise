import { csvCell, toCsv } from './csv';

describe('csv export', () => {
  it('neutralises formula injection in user text', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('keeps negative numbers as numbers', () => {
    expect(csvCell('-300.00')).toBe('-300.00');
  });

  it('quotes commas and newlines', () => {
    expect(csvCell('Food, groceries')).toBe('"Food, groceries"');
    expect(toCsv([['a', 'b'], [1, 2]])).toBe('﻿a,b\r\n1,2\r\n');
  });
});
