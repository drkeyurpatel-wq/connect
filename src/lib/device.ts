/** What a browser says about itself, in the words people use: "Chrome on an Android phone". Kept free of server code, so that it can be tested. */
export function deviceWords(agent: string | null | undefined): string {
  const a = (agent ?? '').trim(); if (!a) return '';
  if (!/^Mozilla\//.test(a)) return 'A program, not a browser';
  const browser = /Edg(A|iOS)?\//.test(a) ? 'Edge' : /OPR\/|Opera/.test(a) ? 'Opera' : /SamsungBrowser\//.test(a) ? 'Samsung Internet' : /(Chrome|CriOS)\//.test(a) ? 'Chrome' : /(Firefox|FxiOS)\//.test(a) ? 'Firefox' : /Safari\//.test(a) ? 'Safari' : 'A browser';
  const on = /SMART-TV|SmartTV|Smart TV|Tizen|Web0S|webOS\.TV|BRAVIA|AFT[A-Z]|Android TV|GoogleTV|HbbTV/i.test(a) ? 'a TV' : /iPhone/.test(a) ? 'an iPhone' : /iPad/.test(a) ? 'an iPad' : /Android/.test(a) ? (/Mobile/.test(a) ? 'an Android phone' : 'an Android tablet') : /Windows/.test(a) ? 'a Windows computer' : /CrOS/.test(a) ? 'a Chromebook' : /Macintosh/.test(a) ? 'a Mac' : /Linux|X11/.test(a) ? 'a Linux computer' : '';
  return on ? `${browser} on ${on}` : browser;
}
