// The theme lint rule: a template stylesheet may not hard-code a color, a font or a duration.
// Those come from the theme's custom properties, so changing the show's look never means
// editing a template. Returns a list of problems, empty when the file is clean.

const NAMED_COLORS = [
  'aliceblue',
  'antiquewhite',
  'aqua',
  'aquamarine',
  'azure',
  'beige',
  'bisque',
  'black',
  'blanchedalmond',
  'blue',
  'blueviolet',
  'brown',
  'burlywood',
  'cadetblue',
  'chartreuse',
  'chocolate',
  'coral',
  'cornflowerblue',
  'cornsilk',
  'crimson',
  'cyan',
  'darkblue',
  'darkcyan',
  'darkgoldenrod',
  'darkgray',
  'darkgreen',
  'darkgrey',
  'darkkhaki',
  'darkmagenta',
  'darkolivegreen',
  'darkorange',
  'darkorchid',
  'darkred',
  'darksalmon',
  'darkseagreen',
  'darkslateblue',
  'darkslategray',
  'darkslategrey',
  'darkturquoise',
  'darkviolet',
  'deeppink',
  'deepskyblue',
  'dimgray',
  'dimgrey',
  'dodgerblue',
  'firebrick',
  'floralwhite',
  'forestgreen',
  'fuchsia',
  'gainsboro',
  'ghostwhite',
  'gold',
  'goldenrod',
  'gray',
  'green',
  'greenyellow',
  'grey',
  'honeydew',
  'hotpink',
  'indianred',
  'indigo',
  'ivory',
  'khaki',
  'lavender',
  'lavenderblush',
  'lawngreen',
  'lemonchiffon',
  'lightblue',
  'lightcoral',
  'lightcyan',
  'lightgoldenrodyellow',
  'lightgray',
  'lightgreen',
  'lightgrey',
  'lightpink',
  'lightsalmon',
  'lightseagreen',
  'lightskyblue',
  'lightslategray',
  'lightslategrey',
  'lightsteelblue',
  'lightyellow',
  'lime',
  'limegreen',
  'linen',
  'magenta',
  'maroon',
  'mediumaquamarine',
  'mediumblue',
  'mediumorchid',
  'mediumpurple',
  'mediumseagreen',
  'mediumslateblue',
  'mediumspringgreen',
  'mediumturquoise',
  'mediumvioletred',
  'midnightblue',
  'mintcream',
  'mistyrose',
  'moccasin',
  'navajowhite',
  'navy',
  'oldlace',
  'olive',
  'olivedrab',
  'orange',
  'orangered',
  'orchid',
  'palegoldenrod',
  'palegreen',
  'paleturquoise',
  'palevioletred',
  'papayawhip',
  'peachpuff',
  'peru',
  'pink',
  'plum',
  'powderblue',
  'purple',
  'rebeccapurple',
  'red',
  'rosybrown',
  'royalblue',
  'saddlebrown',
  'salmon',
  'sandybrown',
  'seagreen',
  'seashell',
  'sienna',
  'silver',
  'skyblue',
  'slateblue',
  'slategray',
  'slategrey',
  'snow',
  'springgreen',
  'steelblue',
  'tan',
  'teal',
  'thistle',
  'tomato',
  'turquoise',
  'violet',
  'wheat',
  'white',
  'whitesmoke',
  'yellow',
  'yellowgreen',
];
const NAMED = new RegExp(`(^|[\\s,(])(${NAMED_COLORS.join('|')})($|[\\s,;)])`, 'i');

const COLOR_FUNCTION = /\b(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;
const HEX = /#[0-9a-f]{3,8}\b/i;
const DURATION = /(^|[^\w.-])(\d*\.?\d+)(ms|s)\b/gi;

/** Removes comments and everything inside var(...), where a fallback value is allowed. */
function strip(css: string): string {
  let out = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // var(--x, fallback): the fallback is theme data too, but keep the check simple and strict.
  out = out.replace(/var\(\s*--[\w-]+\s*\)/g, 'VAR');
  return out;
}

export function lintTemplateCss(css: string, file = 'template.css'): string[] {
  const problems: string[] = [];
  const clean = strip(css);
  // Walk declarations. Selectors and at-rule preludes are not values.
  const declarations = [...clean.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=;|})/g)];
  for (const [, property = '', rawValue = ''] of declarations) {
    const value = rawValue.trim();
    const where = `${file}: ${property}: ${value}`;
    if (HEX.test(value) || COLOR_FUNCTION.test(value)) problems.push(`${where} (hard-coded color)`);
    else if (
      /color|background|border|outline|fill|stroke|shadow|gradient/i.test(property) &&
      NAMED.test(value)
    ) {
      problems.push(`${where} (hard-coded color name)`);
    }
    if (
      /^font(-family)?$/.test(property) &&
      !/^VAR$|^VAR\b/.test(value) &&
      !/^inherit$/.test(value)
    ) {
      problems.push(`${where} (font must come from a theme token)`);
    }
    // A custom property is a local variable, fine for sizes, but never a way to hide a duration.
    if (/transition|animation|delay|duration/i.test(property) || property.startsWith('--')) {
      for (const m of value.matchAll(DURATION)) {
        if (Number(m[2]) !== 0) problems.push(`${where} (hard-coded duration ${m[2]}${m[3]})`);
      }
    }
  }
  return problems;
}

/** Inline styles in template HTML are a way around the rule, so they are checked too. */
export function lintTemplateHtml(html: string, file = 'template.html'): string[] {
  return [...html.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)].flatMap(([, style = '']) =>
    lintTemplateCss(`x{${style}}`, file),
  );
}
