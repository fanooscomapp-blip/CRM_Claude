// Prints the page with a title of our choosing for as long as the print dialog is open. The browser offers the page
// title as the PDF's file name, so a quote or a contract is saved under its own name and its client's.
export function printNamed(name) {
  const before = document.title;
  const clean = String(name || '').replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean) document.title = clean;
  const restore = () => { document.title = before; window.removeEventListener('afterprint', restore); };
  window.addEventListener('afterprint', restore);
  window.print();
  setTimeout(restore, 60000); // a browser that never reports the dialog closing still gets its title back
}
