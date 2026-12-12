import { extractVideoInfo, removeVideoUrls } from '../extractVideoInfo';
import { buildInfoUrl } from '../../services/threeSpeakVideoService';

describe('3speak.tv share links', () => {
  it.each([
    'https://3speak.tv/shorts?v=pairmike/abtfwi75',
    'https://www.3speak.tv/shorts?v=pairmike/abtfwi75',
    'http://3speak.tv/shorts?v=pairmike/abtfwi75',
    'https://3speak.tv/watch?v=pairmike/abtfwi75',
    'https://www.3speak.tv/watch?v=pairmike/abtfwi75',
    'https://3speak.tv/watch?=pairmike/abtfwi75',
  ])('plays %s and removes it from the text', url => {
    const body = `I just posted a DJ scratching video - ${url}`;
    const info = extractVideoInfo(body);
    expect(info).toEqual({
      type: '3speak',
      username: 'pairmike',
      videoId: 'abtfwi75',
      embedUrl: 'https://play.3speak.tv/watch?v=pairmike/abtfwi75',
      originalUrl: url,
    });
    expect(buildInfoUrl(info!.embedUrl)).toBe('https://play.3speak.tv/api/watch?v=pairmike/abtfwi75&info=true');
    expect(removeVideoUrls(body)).toBe('I just posted a DJ scratching video -');
  });

  it.each([
    'my [DJ clip](https://3speak.tv/shorts?v=pairmike/abtfwi75)',
    'my <a href="https://3speak.tv/shorts?v=pairmike/abtfwi75">DJ clip</a>',
    'see https://3speak.tv/shorts',
    'see https://3speak.tv/shorts?v=',
  ])('leaves %s alone', body => {
    expect(extractVideoInfo(body)).toBeNull();
    expect(removeVideoUrls(body)).toBe(body);
  });

  it('still plays a watch link behind a thumbnail, as 3Speak posts use', () => {
    const body = '[![](https://img.3speakcontent.com/t.png)](https://3speak.tv/watch?v=alice/clip)';
    expect(extractVideoInfo(body)?.embedUrl).toBe('https://play.3speak.tv/watch?v=alice/clip');
  });

  it('removes every link when a body has several', () => {
    expect(removeVideoUrls('a https://3speak.tv/shorts?v=x/1 b https://3speak.tv/watch?v=y/2 c')).toBe('a b c');
  });
});
