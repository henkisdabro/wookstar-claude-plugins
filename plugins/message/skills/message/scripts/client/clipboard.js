// The mail-app rich text goes on the clipboard as a Word desktop document.
// Outlook on the web pastes in "merge format" by default, which keeps bold,
// italic and underline but drops strikethrough - unless the paste comes from
// Word desktop, which its editor (roosterjs) recognises by the Word namespace
// or ProgId=Word.Document and then pastes with the source formatting kept.
// Tested 20261201: a fragment <s> lost its strike, the same <s> in this wrapper
// kept it, and macOS Mail ignores the markers. The Word path also doubles the
// gap around lists and loosens line spacing in Outlook on the web, so only a
// draft with a strikethrough is wrapped.
export function mailAppHtml(html) {
  return /<s>/.test(html) ? wordDocument(html) : html;
}

function wordDocument(html) {
  return '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">' +
    '<head><meta charset="utf-8"><meta name=ProgId content=Word.Document><meta name=Generator content="Microsoft Word 15"></head>' +
    '<body><!--StartFragment-->' + html + '<!--EndFragment--></body></html>';
}
