/** One plain-words tag for where a business stands with CAC. */
export function CacStatusTag({
  registered,
  number,
  status,
}: {
  registered: boolean | null;
  number: string | null;
  status: string;
}) {
  if (registered === false) return <span className="admin-tag is-off">Not registered</span>;
  if (!number) return <span className="admin-tag is-bad">No CAC number</span>;
  if (status === "verified") return <span className="admin-tag is-ok">CAC confirmed</span>;
  if (status === "rejected") return <span className="admin-tag is-bad">CAC not found</span>;
  if (status === "issue") return <span className="admin-tag is-bad">CAC issue</span>;
  return <span className="admin-tag is-warn">CAC to confirm</span>;
}
