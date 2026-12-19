import { series, type Chart } from "@/lib/story";
import { accent, clamp, hues, ink, Label, progress, rule, soft, type StageProps } from "./Stage";

const polar = (angle: number, radius: number) => [radius*Math.sin(angle), -radius*Math.cos(angle)];

export function Charts({kind,cards,beat}: StageProps & {kind:Chart}) {
  const values = series(kind, cards)!;
  const n = cards.length;
  const sums = [0];
  for (const value of values) sums.push(sums.at(-1)! + value);

  if (kind === "share") return <>
    <circle cx="244" cy="268" r="124" fill="none" stroke={rule} strokeWidth="48"/>
    {cards.map((c,i) => {
      const p = progress(beat,i), height = 306/n, y = 268 + height*(i-(n-1)/2);
      const arc = values[i]*p;
      const [x1,y1] = polar(sums[i]*Math.PI/50,124);
      const [x2,y2] = polar((sums[i]+arc)*Math.PI/50,124);
      return <g key={i}>
        <path d={`M${244+x1} ${268+y1} A124 124 0 ${arc>50?1:0} 1 ${244+x2} ${268+y2}`}
          stroke={hues[i]} fill="none" strokeWidth="48"/>
        <g opacity={p} transform={`translate(${18*(1-p)},0)`}>
          <rect x="470" y={y-9} width="18" height="18" fill={hues[i]}/>
          <Label x={506} y={y-26} w={242} h={52} bold size={20}>{c.title}</Label>
          <Label x={750} y={y-23} w={143} h={46} bold size={24} align="right" color={hues[i]}>{c.body}</Label>
          {i<n-1 && <path d={`M470 ${y+height/2}h423`} stroke={rule}/>}
        </g>
      </g>;
    })}
    <Label x={164} y={236} w={160} h={64} bold size={36} color={ink} align="center">100%</Label>
  </>;

  const step = 844/n;
  if (kind === "gauge") return <>{cards.map((c,i) => {
    const p = progress(beat,i), r = Math.min(102, step*.4), x = 58+step*(i+.5);
    const fraction = values[i]*p/100, angle = Math.PI*(fraction-.5);
    const [dx,dy] = polar(angle,r);
    const d = `M${x-r} 288 a${r} ${r} 0 0 1 ${2*r} 0`;
    return <g key={i}>
      <path d={d} stroke={rule} strokeWidth="15" fill="none" strokeLinecap="round"/>
      <path d={d} stroke={hues[i]} pathLength="1" strokeDasharray={`${fraction} 1`} fill="none" strokeWidth="15"/>
      <g opacity={p}>
        <circle cx={x+dx} cy={288+dy} r="9" fill="white" stroke={hues[i]} strokeWidth="4"/>
        <Label x={x-r+9} y={n>3?248:239} w={2*r-18} h={n>3?44:58} size={n>3 ? 19 : 27} bold color={ink} align="center">{c.body}</Label>
        <Label x={x-step/2+7} y={314} w={step-14} h={80} size={20} bold align="center">{c.title}</Label>
      </g>
    </g>;
  })}</>;

  // Freeze the scale over the *full* sequence, including not-yet-revealed samples.
  const domain = kind === "waterfall" ? sums : values;
  const lo = Math.min(0, ...domain), hi = Math.max(0, ...domain);
  const scale = (x:number) => (x-lo)/((hi-lo)||1);
  if (kind === "bars") {
    const x = (value:number) => 302 + 417*scale(value);
    return <>
      <path d={`M${x(0)} 115V421`} stroke={ink} strokeWidth="2"/>
      {cards.map((c,i) => {
        const p = progress(beat,i), y = 115+306*(i+.5)/n;
        const end = x(values[i]*p);
        return <g key={i}>
          <rect x={302} y={y-17} width={417} height={34} rx={5} fill={soft}/>
          <rect x={Math.min(x(0),end)} y={y-17} width={Math.abs(end-x(0))} height={34}
            rx={4} fill={values[i]<0 ? hues[1] : accent}/>
          <g opacity={clamp(2*p)}>
            <Label x={57} y={y-27} w={226} h={54} bold size={20}>{c.title}</Label>
            <Label x={737} y={y-25} w={166} h={50} bold color={ink} size={22} align="right">{c.body}</Label>
          </g>
        </g>;
      })}
    </>;
  }
  const y = (value:number) => 324 - 194*scale(value);
  return <>
    {[130,178.5,227,275.5,324].map(v=><path key={v} d={`M58 ${v}h844`} stroke={rule} strokeDasharray="4 6"/>)}
    <path d={`M58 ${y(0)}h844`} stroke={ink} strokeOpacity=".55"/>
    {cards.map((c,i) => {
      const p = progress(beat,i), x = 58+step*(i+.5);
      const start = y(kind === "trend" ? values[Math.max(0,i-1)] : sums[i]);
      const end = y(kind === "trend" ? values[i] : sums[i+1]);
      const current = start + (end-start)*p;
      const px = i ? x-step*(1-p) : x;
      return <g key={i} opacity={clamp(p*3)}>
        {kind === "trend" ? <>
          {i>0 && <path d={`M${x-step} ${start}L${px} ${current}`} stroke={accent} strokeWidth="4"/>}
          {i>0 && <circle cx={x-step} cy={start} r="5.5" fill="white"/>}
          <path d={`M${px} ${current}V337`} stroke={rule} strokeDasharray="4 4"/>
          <circle cx={px} cy={current} r={i ? 8 : p*8} fill="white" stroke={accent} strokeWidth="5"/>
        </> : <>
          {i>0 && <path d={`M${x-step+44} ${start}h${step-88}`} stroke={ink} strokeDasharray="4 3"/>}
          <rect x={x-44} y={Math.min(start,current)} width="88" height={Math.max(1,Math.abs(current-start))}
            fill={values[i]<0 ? hues[1] : accent} rx="3"/>
        </>}
        <Label x={x-step/2+5} y={344} w={step-10} h={34} size={21} color={accent} bold align="center">{c.body}</Label>
        <Label x={x-step/2+5} y={378} w={step-10} h={50} bold align="center">{c.title}</Label>
      </g>;
    })}
  </>;
}
