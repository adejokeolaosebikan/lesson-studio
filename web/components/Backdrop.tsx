// Decorative shapes behind the app, taken from the reference: big outline loops, solid dots and small sparkles.
export default function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden print:hidden">
      <svg className="absolute -left-40 top-10 h-[640px] w-[640px] opacity-70" viewBox="0 0 600 600" fill="none">
        <ellipse cx="300" cy="300" rx="190" ry="290" transform="rotate(35 300 300)" stroke="white" strokeWidth="2.5" />
      </svg>
      <svg className="absolute -right-52 bottom-10 h-[720px] w-[720px] opacity-60" viewBox="0 0 600 600" fill="none">
        <ellipse cx="300" cy="300" rx="200" ry="290" transform="rotate(-30 300 300)" stroke="white" strokeWidth="2.5" />
      </svg>
      <span className="absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-white" />
      <span className="absolute right-[7%] top-[12%] h-9 w-9 rounded-full bg-white" />
      <span className="absolute right-[4%] top-[58%] h-16 w-16 rounded-full bg-white" />
      <span className="absolute left-[6%] top-[70%] h-7 w-7 rounded-full border-2 border-white" />
      <span className="absolute right-[10%] bottom-[8%] h-5 w-5 rounded-full border-2 border-white" />
      <Sparkle className="left-[8%] top-[5%]" />
      <Sparkle className="right-[6%] top-[38%]" />
      <Sparkle className="right-[8%] bottom-[16%]" plus />
    </div>
  );
}

function Sparkle({ className, plus }: { className: string; plus?: boolean }) {
  return (
    <svg className={`absolute h-7 w-7 ${className}`} viewBox="0 0 28 28" stroke="white" strokeWidth="2.5" strokeLinecap="round">
      {plus ? (
        <>
          <path d="M14 4v20M4 14h20" />
        </>
      ) : (
        <>
          <path d="M6 6l5 5M22 6l-5 5M6 22l5-5M22 22l-5-5" />
        </>
      )}
    </svg>
  );
}
