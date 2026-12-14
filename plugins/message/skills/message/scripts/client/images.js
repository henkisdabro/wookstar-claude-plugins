// Images and destinations. Only a destination with `images: true`
// (destinations.js) keeps a pasted image; for the rest the image is left out
// of what is copied: a paste is one clipboard item, and these apps take an
// image only when it is pasted alone (Slack and WhatsApp, checked by hand
// 20261214). So the preview offers a Copy image button per image, for a second paste.

// The reminder line for destination d, or "" when d carries the images or the
// draft has none. names: one per image (the page's data-images).
export function imageReminder(d, names) {
  if (d.images || !names.length) return "";
  const one = names.length === 1;
  return (one ? "1 image is" : names.length + " images are") + " not included for " + d.label +
    " - paste the text, then " + (one ? "Copy image and paste again." : "copy and paste each image.");
}

// The label of the Copy image button for image i of count.
export function imageButtonLabel(i, count) {
  return count === 1 ? "Copy image" : "Copy image " + (i + 1);
}

// Rich text without its images: a paragraph holding only an image goes whole.
export function stripImages(html) {
  return html.replace(/<p>\s*<img\b[^>]*>\s*<\/p>/g, "").replace(/<img\b[^>]*>/g, "");
}
