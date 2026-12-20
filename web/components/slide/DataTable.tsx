import { accent, clamp, ink, Label, progress, rule, soft, type StageProps } from "./Stage";

// The entire excerpt stays readable, even before the first emphasis cue.
// Follow the current record from its key to the corresponding value.
export function DataTable({ cards, beat, headers }: StageProps & { headers: string[] }) {
  const row = 244 / cards.length;
  return <g>
    <rect x={56} y={104} width={848} height={312} rx={16} fill="#f6f8fa"/>
    <path d="M72 104H888Q904 104 904 120V172H56V120Q56 104 72 104" fill={ink}/>
    {headers.map((h,i)=><Label key={i} x={i ? 554 : 94} y={112} w={i ? 310 : 410} h={52}
      bold size={22} color="white" align={i ? "right" : "left"}>{h}</Label>)}
    {cards.map((card,i)=>{
      const y = 172 + i*row;
      const p = progress(beat,i);
      const active = p * (1 - progress(beat,i+1));
      return <g key={i}>
        <rect x={56} y={y} width={848} height={row} fill={soft} opacity={active}/>
        <rect x={56} y={y+12} width={6} height={row-24} rx={3} fill={accent} opacity={active}/>
        {i>0 && <path d={`M56 ${y}h848`} stroke={rule}/>}
        <Label x={94} y={y+6} w={410} h={row-12} size={27} bold color={ink}>{card.title}</Label>
        <path d={`M520 ${y+row/2}h110`} pathLength={1} strokeDasharray="1" strokeDashoffset={1-p}
          stroke={accent} opacity={active} strokeWidth={3} strokeLinecap="round"/>
        <path d={`M619 ${y+row/2-10}l11 10-11 10`} fill="none" stroke={accent}
          opacity={active*clamp((p-.7)*4)} strokeWidth={3}/>
        <Label x={650} y={y+6} w={214} h={row-12} align="right" size={29} bold color={ink}>{card.body}</Label>
      </g>;
    })}
  </g>;
}
