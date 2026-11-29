import Link from "next/link";

// Rendered inside the [lang] layout, so the header and language switch stay available.
export default function NotFound() {
  return (
    <div className="card items-start">
      <h1 className="h1">404</h1>
      <p className="sub !text-[15px]">Չի գտնվել · Не найдено · Not found</p>
      <Link href="/" className="btn btn-pri">
        Vernor
      </Link>
    </div>
  );
}
