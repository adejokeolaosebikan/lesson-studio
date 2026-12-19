import type { Story } from "@/lib/story";
import { accent, Badge, clamp, hues, ink, Label, progress, rule, soft, Trace, type StageProps } from "./Stage";

export function Sequences({kind,cards,beat}: StageProps & {kind: Story}) {
  const n = cards.length, width = 848/n;
  if (kind === "timeline" || kind === "process") {
    const axis = kind === "timeline";
    return <>
      {axis && <path d="M56 221H904" stroke={rule} strokeWidth="3"/>}
      {cards.map((c,i) => {
        const p = progress(beat,i), x = 56+width*(i+.5);
        const y = axis ? 221 : 169;
        const start = i ? x-width+(axis?10:20) : 56;
        return <g key={i}>
          {(axis || i>0) && <Trace d={`M${start} ${y}H${x-(axis?0:30)}`} p={clamp(p*1.6)}/>}
          {!axis && i>0 && <Trace d={`M${x-39} 161l9 8-9 8`} p={clamp(p*3-1)}/>}
          {axis ? <g opacity={p}>
            <circle cx={x} cy={y} r={10*p} fill={accent} stroke="white" strokeWidth={3}/>
            <Label x={x-width/2+8} y={142} w={width-16} h={62} size={21} bold align="center" color={accent}>{c.title}</Label>
          </g> : <Badge x={x} y={y} i={i} p={p}/>}
          <g opacity={p} transform={`translate(0 ${(1-p)*18})`}>
            {!axis && <rect x={x-width/2+7} y="208" width={width-14} height="190" rx="14" fill={soft}/>}
            {!axis && c.title && <Label x={x-width/2+16} y={217} w={width-32} h={57} bold color={ink} align="center">{c.title}</Label>}
            <Label x={x-width/2+16} y={axis ? 244 : c.title ? 276 : 216} w={width-32}
              h={axis ? 152 : c.title ? 112 : 174} size={n>3 ? 16 : 19} align="center">{c.body}</Label>
          </g>
        </g>;
      })}
    </>;
  }
  const row = 309/n;
  return <>
    {kind === "cycle" && <circle cx="230" cy="266" r="124" stroke={rule} fill="none" strokeWidth="5"/>}
    {kind === "decision" && <path d="M155 198l68 68-68 68-68-68Z" stroke={accent} fill={soft} strokeWidth="3"/>}
    {kind === "decision" && <text x="155" y="281" fill={accent} fontSize="44" textAnchor="middle" fontWeight="700">?</text>}
    {cards.map((c,i) => {
      const p = progress(beat,i), y = 266+row*(i-(n-1)/2);
      const angle = 360/n, a = angle*i;
      const theta = a*Math.PI/180;
      const stack = kind === "stack", choice = kind === "decision";
      const layerGap = 202/(n-1);
      const depth = Math.min(36, layerGap-29);
      const sweep = (angle-22)*p;
      const left = choice ? 359 : 426;
      return <g key={i}>
        {kind === "cycle" && <>
          <g transform={`rotate(${a+10} 230 266)`} opacity={p}>
            <path d={`M230 142 A124 124 0 0 1 ${230+124*Math.sin(sweep*Math.PI/180)} ${266-124*Math.cos(sweep*Math.PI/180)}`}
              fill="none" stroke={hues[i]} strokeWidth={6}/>
            <path transform={`rotate(${sweep} 230 266)`} d="M218 132l12 10-12 10" fill="none" stroke={hues[i]} strokeWidth="5"/>
          </g>
          <Badge x={230+Math.sin(theta)*124} y={266-Math.cos(theta)*124} i={i} p={p}/>
        </>}
        {stack && <g transform={`translate(208 ${362-layerGap*i-22*(1-p)})`} opacity={p}>
          <path d={`M-143 0L0 ${depth} 143 0V11L0 ${depth+11} -143 11Z`} fill={hues[i]}/>
          <path d={`M-143 0L0 ${-depth} 143 0 0 ${depth}Z`} fill={hues[i]} stroke="white" strokeWidth={2}/>
          <text x="0" y="6" fill="white" fontSize="22" fontWeight="700" textAnchor="middle">{i+1}</text>
        </g>}
        {choice && <Trace d={`M223 266H266V${y}H339l-9 -7m9 7-9 7`} p={clamp(p*1.5)} color={hues[i]}/>}
        <g opacity={p} transform={`translate(${(1-p)*16},0)`}>
          <rect x={left} y={y-row/2+3} width={903-left} height={row-6} rx={11} fill={i%2 ? "#f4f6f9" : soft}/>
          {!choice && <text x={left+25} y={y+7} fill={hues[i]} fontWeight="700" fontSize={20}>{i+1}</text>}
          <Label x={left+(choice?15:54)} y={y-row/2+6} w={choice?180:134} h={row-12}
            size={17} color={ink} bold>{c.title}</Label>
          <Label x={left+205} y={y-row/2+6} w={682-left} h={row-12} size={17}>{c.body}</Label>
        </g>
      </g>;
    })}
  </>;
}
