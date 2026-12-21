import type { Lesson } from "@/lib/data";

// Print-like series for lessons without a poster. Use the lesson's stable theme
// and icon so covers stay recognizable as the lesson moves between stages.
const palettes = {
  blue: ["#273c94", "#95c3ff", "#d9e8ff"],
  ink: ["#462467", "#c6a5ff", "#ffdece"],
  mint: ["#095459", "#73e0ca", "#f1ffae"],
  sun: ["#893b28", "#ffa978", "#ffe6a2"],
};

export default function LessonArtwork({ lesson }: { lesson: Lesson }) {
  const [paper, mid, light] = palettes[lesson.theme];
  const wave = lesson.icon === "people" || lesson.icon === "chart";
  const stack = lesson.icon === "code" || lesson.icon === "book";
  return (
    <svg viewBox="0 0 360 144" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="lesson-art">
      <rect width="360" height="144" fill={paper} />
      {wave ? <>
        <circle cx="242" cy="48" r="29" fill={light} />
        {Array.from({length: 24}, (_, i) => (
          <path key={i} d={`M-8 ${64 + i * 5} Q80 ${-40 + i * 4} 172 ${55 + i * 4} T370 ${20 + i * 4} V200H-8Z`}
            stroke={i % 6 === 0 ? light : mid} strokeWidth={2.2} fill={paper}/>
        ))}
      </> : stack ? (
        <g transform="translate(189 37)">
          {Array.from({length: 8}, (_, i) => (
            <path key={i} d="M-124 0 0 -55 124 0 0 55Z" transform={`translate(0 ${84 - 12*i})`}
              stroke={mid} strokeWidth="2" fill={i === 7 ? mid : paper}/>
          ))}
          <path d="M-124 0 0 -55 0 0 0 55Z" fill={light} />
          <path d="m0 0 62 -27 62 27 -62 27Z" fill={paper} />
        </g>
      ) : (
        <g transform="rotate(-26 180 72)">
          {Array.from({length: 8}, (_, i) => (
            <circle key={i} cx={72+i*31} cy="72" r="71" stroke={light} strokeWidth="1.5"
              fill={i === 0 ? light : i < 4 ? mid : paper} />
          ))}
          <circle cx="289" cy="72" r="40" fill={mid} />
        </g>
      )}
    </svg>
  );
}
