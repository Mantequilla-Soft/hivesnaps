import { insertDictation } from '../insertDictation';

describe('insertDictation', () => {
  it.each([
    ['an empty box', '', 0, 'Hello Hive.', 'Hello Hive.', 11],
    ['the end, adding a space', 'Hi', 2, 'there', 'Hi there', 8],
    ['the end of a line, without one', 'Hi\n', 3, 'there', 'Hi\nthere', 8],
    ['the middle of a sentence', 'I love snaps', 7, 'all', 'I love all snaps', 10],
    ['the start', 'snaps', 0, 'I love', 'I love snaps', 6],
    ['before punctuation', 'Hi!', 2, 'there', 'Hi there!', 8],
    ['a cursor past the end', 'Hi', 99, 'there', 'Hi there', 8],
  ])('inserts at %s', (_name, text, cursor, spoken, expected, expectedCursor) => {
    expect(insertDictation(text, cursor, spoken)).toEqual({ text: expected, cursor: expectedCursor, leftOut: '' });
  });

  it('keeps the whole words that fit and returns the rest', () => {
    expect(insertDictation('', 0, 'one two three', 13).leftOut).toBe('');
    expect(insertDictation('', 0, 'one two three', 12)).toEqual({ text: 'one two', cursor: 7, leftOut: 'three' });
    expect(insertDictation('', 0, 'one two three', 7)).toEqual({ text: 'one two', cursor: 7, leftOut: 'three' });
    expect(insertDictation('ab cd', 2, 'one two', 9)).toEqual({ text: 'ab one cd', cursor: 6, leftOut: 'two' });
  });

  it('leaves the text alone when nothing fits', () => {
    expect(insertDictation('full', 4, 'hello', 4)).toEqual({ text: 'full', cursor: 4, leftOut: 'hello' });
    expect(insertDictation('full', 4, 'hello', 7)).toEqual({ text: 'full', cursor: 4, leftOut: 'hello' });
    expect(insertDictation('Hi', 1, '  ')).toEqual({ text: 'Hi', cursor: 1, leftOut: '' });
  });
});
