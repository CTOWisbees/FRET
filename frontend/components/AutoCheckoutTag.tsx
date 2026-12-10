// Marks a checkout the system filled in at 11:59 PM because the person never clicked Check Out.
export default function AutoCheckoutTag() {
  return (
    <span
      title="No Check Out was recorded, so the shift was closed automatically at 11:59 PM."
      className="mt-1 flex w-fit items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 whitespace-nowrap font-sans text-[11px] font-bold uppercase tracking-wide text-amber-800 [[data-theme=dark]_&]:text-amber-300"
    >
      Auto checkout
    </span>
  );
}
