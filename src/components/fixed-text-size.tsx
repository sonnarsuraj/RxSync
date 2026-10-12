// Marker for printable documents (tax invoice, thermal receipt, credit notes,
// payment vouchers). globals.css pins the root font size back to 100% whenever
// this is on the page, so the user's dashboard text size never changes how a
// bill lays out on paper or in the shared PDF capture.
export function FixedTextSize() {
  return <span data-text-fixed="" hidden />;
}
