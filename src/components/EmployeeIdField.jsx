export default function EmployeeIdField({ value }) {
  return (
    <dl className="min-w-0">
      <dt className="mb-1.5 text-sm font-semibold">Employee ID</dt>
      <dd className="min-h-11 select-all rounded-xl border border-line bg-soft/60 px-4 py-3 font-mono text-sm [overflow-wrap:anywhere]">{value}</dd>
    </dl>
  );
}
