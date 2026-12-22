import type { Story } from "@/lib/story";
import { accent, clamp, hues, ink, Label, progress, rule, soft, Trace, type StageProps } from "./Stage";

export function Reading({kind,cards,beat}: StageProps & {kind: Story}) {
  const n = cards.length, row = 310/n;
  if (kind === "compare" || kind === "recall") {
    const quiz = kind === "recall";
    return <>{cards.map((c,i) => {
      const p = progress(beat,i);
      const x = quiz ? 56 : 56+i*439, y = quiz ? 110+i*166 : 134;
      const w = quiz ? 848 : 409, h = quiz ? 146 : 265;
      return <g key={i} opacity={p} transform={quiz
        ? `translate(0 ${(1-p)*18})`
        : `translate(${(i?1:-1)*36*(1-p)} 0)`}>
        <rect x={x} y={y} width={w} height={h} rx={18} fill={i ? soft : "#f2f5f8"}/>
        <Label x={x+25} y={y+15} w={w-50} h={quiz?36:69} size={quiz?18:24} bold color={i?accent:hues[1]}>{c.title}</Label>
        <Trace d={`M${x+25} ${y+(quiz?54:92)}h${w-50}`} p={p} width={2} color={i?accent:hues[1]}/>
        <Label x={x+25} y={y+(quiz?60:100)} w={w-50} h={quiz?76:149} size={quiz?23:20}>{c.body}</Label>
      </g>;
    })}</>;
  }
  if (kind === "terminal") return <>
    <rect x="56" y="108" width="848" height="320" rx="16" fill="#162032"/>
    {["#fa867c","#f1ca68","#74dfb8"].map((fill,i)=><circle key={i} cx={81+19*i} cy={130} r={5} fill={fill}/>)}
    <path d="M56 150H904" stroke="#43506a"/>
    {cards.map((c,i)=>{
      const p = progress(beat,i), h=270/n, y=154+i*h;
      return <g key={i} opacity={clamp(p*4)}>
        <Label x={77} y={y} w={173} h={h-2} color="#9cddd0" size={16} bold>{c.title}</Label>
        <foreignObject x="267" y={y} width="615" height={h-2}>
          <div data-fit="" dir="ltr" style={{height:"100%",display:"flex",alignItems:"center",
            whiteSpace:"pre",font:"19px ui-monospace, monospace",color:"white"}}>
            <span style={{position:"relative",flexShrink:0}}>
              <span style={{display:"block",clipPath:`inset(0 ${100*(1-p)}% 0 0)`}}>{c.body}</span>
              {p>0 && p<1 && <span style={{position:"absolute",left:`${p*100}%`,top:0,
                height:"100%",width:3,background:"#9cddd0"}}/>}
            </span>
          </div>
        </foreignObject>
      </g>;
    })}
  </>;
  return <>{cards.map((c,i) => {
    const p = progress(beat,i), y=266+row*(i-(n-1)/2), h=row-12;
    const side = i%2;
    switch (kind) {
      case "dialogue": {
        const x = side ? 223 : 65;
        const fill = side ? soft : "#ebf3f5";
        return <g key={i} opacity={p} transform={`translate(${(1-p)*(side?24:-24)} 0)`}>
          <rect x={x} y={y-h/2} width="672" height={h} rx="18" fill={fill}/>
          <path d={side ? `M879 ${y}l29 18h-29Z` : `M81 ${y}l-29 18h29Z`} fill={fill}/>
          <Label x={x+18} y={y-h/2+3} w={135} h={h-6} color={side?accent:hues[1]} bold>{c.title}</Label>
          <Label x={x+161} y={y-h/2+3} w={490} h={h-6}>{c.body}</Label>
        </g>;
      }
      case "checklist": return <g key={i} opacity={clamp(4*p)}>
        <rect x={72} y={y-17} width="34" height="34" rx="10" stroke={hues[1]} strokeWidth={2} fill="#edf7f6"/>
        <Trace d={`M80 ${y}l6 6 13 -14`} p={clamp((p-.25)*1.5)} width={4} color={hues[1]}/>
        {c.title && <Label x={132} y={y-h/2} w={200} h={h} bold color={ink}>{c.title}</Label>}
        <Label x={c.title?350:132} y={y-h/2} w={c.title?537:755} h={h}>{c.body}</Label>
        <Trace d={`M72 ${y+h/2+4}H889`} color={rule} p={p} width={1}/>
      </g>;
      case "equation": return <g key={i} opacity={p}>
        {i>0 && <Trace d={`M215 ${y-row+19}V${y-21}l-6 -6m6 6 6 -6`} p={p}/>}
        <Label x={58} y={y-h/2} w={142} h={h} size={16} bold align="right" color={accent}>{c.title}</Label>
        <circle cx="215" cy={y} r={5*p} fill={accent}/>
        <g transform={`translate(0 ${(p-1)*18})`}>
          {i===n-1 && <rect x="241" y={y-h/2} width={650*p} height={h} rx="10" fill={soft}/>}
          <Label x={258} y={y-h/2} w={620} h={h} mono color={ink} size={24}>{c.body}</Label>
        </g>
      </g>;
      default: {
        const active = p-progress(beat,i+1);
        return <g key={i}>
          <rect x="56" y={y-h/2} width={848*p} height={h} fill={soft} opacity={active} rx="8"/>
          <path d={`M63 ${y-h/2+6}v${h-12}`} stroke={accent} strokeWidth={4} opacity={active}/>
          <g opacity={p}>
            <Label x={81} y={y-h/2} w={188} h={h} size={17} bold color={accent}>{c.title}</Label>
            <Label x={280} y={y-h/2} w={607} h={h} size={20} color={ink}>{c.body}</Label>
          </g>
        </g>;
      }
    }
  })}</>;
}
