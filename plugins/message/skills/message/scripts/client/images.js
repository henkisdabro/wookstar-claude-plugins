// Images and destinations. Only a destination with `images: true`
// (destinations.js) keeps a pasted image; for the rest the image is left out
// of what is copied and the preview says to attach it by hand.

// The reminder line for destination d, or "" when d carries the images or the
// draft has none. names: one per image (the page's data-images).
export function imageReminder(d, names) {
  if (d.images || !names.length) return "";
  const one = names.length === 1;
  return (one ? "1 image is" : names.length + " images are") + " not included for " + d.label +
    " - attach " + (one ? "it" : "them") + " by hand: " + names.join(", ");
}

// Rich text without its images: a paragraph holding only an image goes whole.
export function stripImages(html) {
  return html.replace(/<p>\s*<img\b[^>]*>\s*<\/p>/g, "").replace(/<img\b[^>]*>/g, "");
}
