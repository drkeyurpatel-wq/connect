import { describe, expect, it } from 'vitest';
import { isKnown, mask, unmask } from '../src/lib/ai-mask';

const LATER = 'Namaste Heena, this is Health1 Shilaj. Dr Neha Shah has time: 1) 26 Dec, 5:00 pm 2) 28 Dec, 9:30 am. Reply 1 or 2, or call 079 1234 5678.';

describe('what leaves the server for the language model', () => {
  it('holds no name, number, date or link', () => {
    const m = mask(`${LATER} See https://health1.example/p/abc or mail a.b@x.in`);
    for (const x of ['Heena', 'Shilaj', 'Neha', 'Shah', '26', '28', '5:00', '9:30', '079', '1234', 'example', 'x.in']) expect(m.text, x).not.toContain(x);
    expect(m.text).toContain('Reply'); expect(m.text).toContain('Dr [[');
  });
  it('hides a name also when it is written small or is a word of the list', () => {
    expect(mask('please call heena today').text).toBe('please call [[1]] today');
    expect(isKnown('hope')).toBe(true); expect(mask('Namaste Hope, all good', ['Hope Christian']).text).toBe('Namaste [[1]], all good');
  });
  it('hides names in Gujarati and Hindi letters', () => {
    expect(mask('મીનાબેન દેસાઈ નો રિપોર્ટ').text).not.toMatch(/મીના|દેસાઈ/); expect(mask('रमेश त्रिवेदी की रिपोर्ट').text).not.toMatch(/रमेश|त्रिवेदी/);
    expect(mask('મીનાબેન દેસાઈ નો રિપોર્ટ').text).toContain('રિપોર્ટ');
  });
  it('keeps everyday words with their endings in Gujarati and Hindi, but not a name with one', () => {
    expect(mask('કયા ઓપરેશન દર્દીઓને હજુ તારીખ મળી નથી').text).toBe('કયા ઓપરેશન દર્દીઓને હજુ તારીખ મળી નથી'); expect(mask('कौन से मरीज़ों की रिपोर्ट बाकी है').text).toBe('कौन से मरीज़ों की रिपोर्ट बाकी है');
    expect(mask('મીનાબેનને ફોન કરો').text).toBe('[[1]] ફોન કરો'); expect(mask('सुरेशभाई को फ़ोन करें').text).toBe('[[1]] को फ़ोन करें'); expect(mask('રમીલાના રિપોર્ટ').text).toBe('[[1]] રિપોર્ટ');
  });
  it('lets a small number through in a question, never a mobile number', () => {
    expect(mask('surgery patients quiet for 5 days', [], true).text).toBe('surgery patients quiet for 5 days');
    expect(mask('9825012345 tests', [], true).text).toBe('[[1]] tests'); expect(mask('H1-00001071 tests', [], true).text).not.toContain('1071');
  });
});

describe('what comes back', () => {
  it('gets the names and numbers in their places', () => {
    const m = mask(LATER); expect(unmask(m.text, m)).toBe(LATER);
    const x = mask('Heena, come on 26 Dec'); expect(unmask(`On ${x.text.match(/\[\[2\]\]/)![0]} Dec please come, ${x.text.match(/\[\[1\]\]/)![0]}`, x)).toBe('On 26 Dec please come, Heena');
  });
  it('is thrown away when a mark is lost, doubled or made up, or a number appears', () => {
    const m = mask('Heena, come on 26 Dec');
    expect(unmask('Come on [[2]] Dec', m)).toBeNull(); expect(unmask('[[1]], [[1]], come on [[2]] Dec', m)).toBeNull(); expect(unmask('[[1]], come on [[2]] Dec, [[3]]', m)).toBeNull();
    expect(unmask('[[1]], come on [[2]] Dec at 5', m)).toBeNull(); expect(unmask('[[1]], come on [[2]] Dec, ₹ less', m)).toBeNull(); expect(unmask('[[1]], [[2]] Dec www.x.in', m)).toBeNull();
    expect(unmask('[[1]], [[2]] Dec ૫ વાગ્યે', m)).toBeNull();
  });
});
