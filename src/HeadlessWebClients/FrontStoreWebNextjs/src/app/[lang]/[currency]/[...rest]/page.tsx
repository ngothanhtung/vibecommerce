import { notFound } from "next/navigation";

export function generateStaticParams() {
  return [{ rest: ["not", "found"] }];
}

/** Any other address: the 404 page of the store, in the language of the address. */
export default function UnknownPage() {
  notFound();
}
