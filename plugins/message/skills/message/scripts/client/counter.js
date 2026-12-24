// Live length counters for destinations with a limit. X uses the published
// twitter-text config v3 rules (references/destinations.md, "X"); everything
// else counts grapheme clusters, optionally weighing each URL as a fixed length.
import { GRAPHEMES, EMOJI_RE } from "./text-common.js";

// twitter-text config/v3.json: scale 100, defaultWeight 200, these ranges 100.
const X_RANGES = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
const X_URL_WEIGHT = 23;

// Where a link starts and ends, after twitter-text's extractUrl. The path and
// query hold Latin, Cyrillic, digits and ASCII signs only, so a link ends where
// Chinese or Japanese text follows without a space, and before closing
// punctuation or an unbalanced bracket.
const PATH_CHARS = "a-z\\u0400-\\u04ff\\u00c0-\\u024f0-9!*';:=+,.$/%#\\[\\]\\-\\u2013_~@|&";
const PARENS = `\\([${PATH_CHARS}]+\\)`;
const PATH = `/(?:(?:[${PATH_CHARS}]|${PARENS})*(?:[a-z\\u0400-\\u04ff\\u00c0-\\u024f0-9+\\-=_#/]|${PARENS}))?`;
const QUERY = "\\?[a-z0-9!?*'@();:&=+$/%#\\[\\]\\-_.,~|]*[a-z0-9\\-_&=#/]";
const TAIL = `(?::\\d+)?(?:${PATH})?(?:${QUERY})?`;
const WEB_LINK = `(?<![a-z0-9@$#])https?://(?:[\\p{L}\\p{N}_\\-]+\\.)+(?:[a-z]{2,}|\\p{L}{2,})${TAIL}`;
// X also links a bare domain with a real ending: every country code, and the
// common generic endings (the full list has over a thousand; a rare one counts
// as plain text). Not after "@", so an email address is not a link.
const TLDS = "com|net|org|info|biz|edu|gov|mil|int|app|dev|page|blog|shop|store|online|site|website|web|tech|cloud|digital|agency|" +
  "studio|design|media|news|live|life|world|today|xyz|club|team|work|works|group|global|email|support|help|guide|academy|events|" +
  "tools|systems|solutions|services|software|network|center|company|community|social|video|photos|art|music|games|fun|space|zone|" +
  "bio|pro|name|link|click|one|top|vip|travel|health|care|finance|money|bank|legal|law|jobs|careers|marketing|consulting|" +
  "zw|zm|za|yt|ye|ws|wf|vu|vn|vi|vg|ve|vc|va|uz|uy|us|um|uk|ug|ua|tz|tw|tv|tt|tr|tp|to|tn|tm|tl|tk|tj|th|tg|tf|td|tc|sz|sy|sx|sv|su|" +
  "st|ss|sr|so|sn|sm|sl|sk|sj|si|sh|sg|se|sd|sc|sb|sa|rw|ru|rs|ro|re|qa|py|pw|pt|ps|pr|pn|pm|pl|pk|ph|pg|pf|pe|pa|om|nz|nu|nr|np|no|" +
  "nl|ni|ng|nf|ne|nc|na|mz|my|mx|mw|mv|mu|mt|ms|mr|mq|mp|mo|mn|mm|ml|mk|mh|mg|mf|me|md|mc|ma|ly|lv|lu|lt|ls|lr|lk|li|lc|lb|la|kz|ky|" +
  "kw|kr|kp|kn|km|ki|kh|kg|ke|jp|jo|jm|je|it|is|ir|iq|io|in|im|il|ie|id|hu|ht|hr|hn|hm|hk|gy|gw|gu|gt|gs|gr|gq|gp|gn|gm|gl|gi|gh|gg|" +
  "gf|ge|gd|gb|ga|fr|fo|fm|fk|fj|fi|eu|et|es|er|eh|eg|ee|ec|dz|do|dm|dk|dj|de|cz|cy|cx|cw|cv|cu|cr|co|cn|cm|cl|ck|ci|ch|cg|cf|cd|cc|" +
  "ca|bz|by|bw|bv|bt|bs|br|bq|bo|bn|bm|bl|bj|bi|bh|bg|bf|be|bd|bb|ba|az|ax|aw|au|at|as|ar|aq|ao|an|am|al|ai|ag|af|ae|ad|ac";
const BARE_LINK = `(?<![a-z0-9@$#_./\\-])(?:[a-z0-9\\u00c0-\\u024f\\-]+\\.)+(?:${TLDS})(?![a-z0-9@+\\-])${TAIL}`;

const URL_RE = new RegExp(WEB_LINK, "giu");
const X_URL_RE = new RegExp(`${WEB_LINK}|${BARE_LINK}`, "giu");
// Cut text into its links and what stands between them, in order.
export const splitLinks = (text) => text.split(new RegExp(`(${X_URL_RE.source})`, "giu"));

// Mastodon counts @user@server as @user.
const REMOTE_MENTION_RE = /(?<![\w/])(@\w+)@[a-z0-9.-]+[a-z0-9]/gi;
const isEmoji = (g) => EMOJI_RE.test(g) || /^\p{Regional_Indicator}{2}$/u.test(g);

export function xWeightedLength(text) {
  const s = (text || "").normalize("NFC");
  let weight = 0;
  const rest = s.replace(X_URL_RE, () => { weight += X_URL_WEIGHT * 100; return ""; });
  for (const { segment } of GRAPHEMES.segment(rest)) {
    if (isEmoji(segment)) { weight += 200; continue; }
    for (const ch of segment) {
      const cp = ch.codePointAt(0);
      weight += X_RANGES.some(([a, b]) => cp >= a && cp <= b) ? 100 : 200;
    }
  }
  return weight / 100;
}

function graphemeLength(text, { urlWeight, shortMentions }) {
  let count = 0;
  let s = text || "";
  if (urlWeight) s = s.replace(URL_RE, () => { count += urlWeight; return ""; });
  if (shortMentions) s = s.replace(REMOTE_MENTION_RE, "$1");
  for (const _ of GRAPHEMES.segment(s)) count++;
  return count;
}

// rule: { kind: "x" | "graphemes", max, about?, urlWeight?, shortMentions?, note? }
export function countFor(rule, text) {
  const count = rule.kind === "x" ? xWeightedLength(text) : graphemeLength(text, rule);
  return { count, max: rule.max, over: count > rule.max, about: !!rule.about };
}
