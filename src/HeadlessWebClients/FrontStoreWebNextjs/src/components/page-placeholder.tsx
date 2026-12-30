/** Shown at once while a page of the shopper (cart, checkout, account) is rendered for them. */
export function PagePlaceholder() {
  return (
    <div className="container-page animate-pulse py-10" aria-hidden="true">
      <div className="h-10 w-56 rounded-xl bg-stone-100" />
      <div className="mt-8 h-24 rounded-2xl bg-stone-100" />
      <div className="mt-4 h-64 rounded-2xl bg-stone-100" />
    </div>
  );
}

/** The same for a part of a page, such as the account page beside its menu. */
export function BlockPlaceholder() {
  return <div className="h-80 animate-pulse rounded-xl bg-stone-100" aria-hidden="true" />;
}
